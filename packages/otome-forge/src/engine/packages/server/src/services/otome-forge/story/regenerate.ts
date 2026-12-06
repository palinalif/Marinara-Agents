// Replace an open main chapter without changing its world, cast or arc.
// Plan first; only then record a durable replacement intent. The state marker makes
// finishing that intent after a restart idempotent, even if the state write landed.
import type {
  Beat,
  Chapter,
  RunState,
  StateUndo,
} from "../../../../../client/src/features/otome-forge/shared/api-types.js";
import { OtomeForgeError, type RouteDeps } from "../http.js";
import { beatId, chapterId, mainChapterNumber, runDocTarget, stateId } from "../ids.js";
import { readRun, normalizeState } from "../schemas/state.js";
import { normalizeBeat, normalizeChapter } from "../schemas/story.js";
import { redoUndo, revertUndo, rewriteBlock, stateUndo } from "./rewrite-undo.js";
import { readBeat } from "./canon.js";
import type { ChapterDeps } from "./chapters.js";

type Deps = ChapterDeps & Pick<RouteDeps, "art">;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const blocked = (message: string) => new OtomeForgeError(409, message, "chapter-regenerate-blocked");
const changed = () => new OtomeForgeError(409, "The story changed while replanning. Try again.", "conflict");
export const regenerationId = (runId: string) => `${runId}:chapter-regeneration`;

export interface Regeneration {
  chapter: Chapter;
  original: RunState;
  state: RunState;
}

/** Take back the recorded effects of every played scene, newest first. No guesswork for old or irreversible saves. */
export function rewindChapter(state: RunState, chapter: Chapter, beats: Array<Beat | null>): RunState {
  const progress = state.chapters[chapter.key];
  if (progress?.completed || (progress?.beatsRead ?? 0) >= chapter.nodes.length) {
    throw blocked("A finished chapter cannot be regenerated.");
  }
  const applied = new Set<string>();
  const undo: StateUndo[] = [];
  for (let i = 0; i < chapter.nodes.length; i += 1) {
    const beat = beats[i];
    const read = i < (progress?.beatsRead ?? 0);
    if (!beat) {
      if (read) throw blocked("A played scene is missing.");
      continue;
    }
    const reason = rewriteBlock(beat);
    if (reason || (read && !beat.undo?.some((entry) => entry.kind === "finish"))) {
      throw blocked("This chapter has choices or scenes that cannot safely be taken back.");
    }
    for (const entry of beat.undo ?? []) {
      if (entry.kind === "pick" && entry.choice) applied.add(`${i}/${entry.choice}`);
      for (const choice of entry.covers ?? []) applied.add(`${i}/${choice}`);
      undo.push(entry);
    }
  }
  if (progress?.applied.some((choice) => !applied.has(choice))) throw blocked("A choice's undo record is missing.");
  // Do not mint spendable currency by repeatedly reading, spending, then regenerating.
  const earned = undo.reduce((sum, entry) => {
    const before = entry.before.wallet as RunState["wallet"] | undefined;
    const after = entry.after.wallet as RunState["wallet"] | undefined;
    return sum + (after && before ? after.starlight - before.starlight : 0);
  }, 0);
  if (state.wallet.starlight < earned) throw blocked("Not enough Starlight remains to return this chapter's rewards.");
  const rewound = [...undo].reverse().reduce(revertUndo, state);
  const prefix = `${chapter.key}/`;
  return {
    ...rewound,
    chapters: { ...rewound.chapters, [chapter.key]: { beatsRead: 0, completed: null, applied: [] } },
    favorites: rewound.favorites.filter((item) => !item.ref.startsWith(prefix)),
    album: { ...rewound.album, cgs: rewound.album.cgs.filter((item) => !item.key.startsWith(prefix)) },
  };
}

export async function prepareRegeneration(
  deps: Deps,
  runId: string,
  key: string,
  revision: string,
): Promise<Regeneration> {
  // A retry of an interrupted commit finishes it first; its old revision is now stale.
  await resumeRegeneration(deps, runId);
  const run = await readRun(deps.store, runId);
  const chapter = await deps.store.readDoc(chapterId(runId, key), normalizeChapter);
  if (!run || !chapter) throw new OtomeForgeError(404, "No such chapter.", "not-found");
  if (chapter.plannedAt !== revision) throw changed();
  if (
    run.state.ended ||
    run.world.forge.phase !== "ready" ||
    chapter.kind !== "main" ||
    chapter.ending ||
    chapter.arc == null ||
    mainChapterNumber(key) !== chapter.number
  ) {
    throw blocked("Only an unfinished main chapter with an arc can be regenerated.");
  }
  const others = (await deps.store.listRun("chapter", runId))
    .map((record) => normalizeChapter(record.data))
    .filter((entry): entry is Chapter => !!entry && entry.key !== key);
  // A separate story planned or completed after this chapter began may depend on its choices.
  // ponytail: refuse interleaved chapters rather than try to undo dependencies across many stories.
  if (
    others.some(
      (entry) =>
        (entry.kind === "main" && (entry.number ?? 0) > (chapter.number ?? 0)) ||
        entry.plannedAt > chapter.plannedAt ||
        (entry.kind !== "prologue" &&
          (!run.state.chapters[entry.key]?.completed || run.state.chapters[entry.key]!.completed! > chapter.plannedAt)),
    )
  ) {
    throw blocked("Another chapter depends on this one or is still open.");
  }
  const beats = await Promise.all(chapter.nodes.map((_, i) => readBeat(deps.store, runId, key, i)));
  // Guard against a stored stance, eased-off beat, or old choice that lacks a safe undo.
  return { chapter, original: run.state, state: rewindChapter(run.state, chapter, beats) };
}

interface Intent {
  chapter: Chapter;
  from: string;
  count: number;
  undo: StateUndo;
}

function intentOf(data: unknown): Intent | null {
  if (!data || typeof data !== "object") return null;
  const value = data as Partial<Intent>;
  const chapter = normalizeChapter(value.chapter);
  if (
    !chapter ||
    chapter.kind !== "main" ||
    typeof value.from !== "string" ||
    !Number.isInteger(value.count) ||
    value.count! < 1 ||
    value.count! > 20 ||
    !value.undo ||
    !value.undo.before ||
    !value.undo.after
  ) {
    throw new Error("Invalid Otome chapter replacement intent");
  }
  return { chapter, from: value.from, count: value.count!, undo: value.undo };
}

export async function commitRegeneration(
  deps: Deps,
  runId: string,
  replacement: Regeneration,
  chapter: Chapter,
): Promise<Chapter> {
  const current = await deps.store.readDoc(stateId(runId), normalizeState);
  const saved = await deps.store.readDoc(chapterId(runId, chapter.key), normalizeChapter);
  if (!current || !same(current, replacement.original) || saved?.plannedAt !== replacement.chapter.plannedAt) {
    throw changed();
  }
  // Once the intent is durable, finish it even if the caller disconnects. No model call happens on recovery.
  const next = {
    ...replacement.state,
    chapters: {
      ...replacement.state.chapters,
      [chapter.key]: {
        beatsRead: 0,
        completed: null,
        applied: [],
        regeneratedAt: chapter.plannedAt,
      },
    },
  };
  const undo = stateUndo("finish", current, next);
  if (!undo) throw new Error("Chapter replacement has no state marker");
  const intent: Intent = {
    chapter,
    from: replacement.chapter.plannedAt,
    count: replacement.chapter.nodes.length,
    undo,
  };
  await deps.store.mutateDoc(runDocTarget("chapter-regeneration", regenerationId(runId)), intentOf, (previous) => {
    if (previous) throw changed();
    return intent;
  });
  await resumeRegeneration(deps, runId);
  return chapter;
}

/** Idempotently finish a saved intent before serving the run again. */
export async function resumeRegeneration(deps: Pick<Deps, "store" | "art" | "runtime">, runId: string): Promise<void> {
  const id = regenerationId(runId);
  const intent = await deps.store.readDoc(id, intentOf);
  if (!intent) return;
  const { chapter, from, count, undo } = intent;
  const target = runDocTarget("chapter", chapterId(runId, chapter.key));
  const old = await deps.store.readDoc(target.id, normalizeChapter);
  if (!old || (old.plannedAt !== from && old.plannedAt !== chapter.plannedAt)) throw changed();
  // The intent blocks other requests; foreground generation is drained before preparation. Replaying a removal is safe.
  const removed: Beat[] = [];
  for (let i = 0; i < count; i += 1) {
    const beat = await deps.store.takeDoc(beatId(runId, chapter.key, i), normalizeBeat);
    if (beat) removed.push(beat);
  }
  if (old.plannedAt !== chapter.plannedAt) {
    await deps.store.updateDoc(target, normalizeChapter, (value) => {
      if (value?.plannedAt !== from) throw changed();
      return chapter;
    });
  }
  const state = await deps.store.updateDoc(runDocTarget("state", stateId(runId)), normalizeState, (state) => {
    if (state.chapters[chapter.key]?.regeneratedAt === chapter.plannedAt) return state;
    return redoUndo(state, undo);
  });
  if (state?.chapters[chapter.key]?.regeneratedAt !== chapter.plannedAt) throw changed();
  await deps.store.removeDoc(id);
  // The same cleanup as a scene rewrite. Shared locations and user-owned assets stay.
  for (const beat of removed) {
    try {
      if (beat.cg?.art) await deps.art?.releaseBeatArt(runId, beat);
    } catch (error) {
      deps.runtime.logger.warn("[otome-forge] Could not release a regenerated scene's art: %s", String(error));
    }
  }
}
