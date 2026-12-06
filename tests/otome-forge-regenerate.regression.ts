// Regeneration is a new P5 call, not scene Rewrite. It keeps the world, bibles and arc; failures keep the old plan.
import assert from "node:assert/strict";
import test from "node:test";
import { KAI, beatReply, json, planReply, storyWorld } from "./fixtures/otome-forge-story.ts";
import {
  beatId,
  chapterId,
  runDocTarget,
  stateId,
  unitId,
  worldId,
} from "../packages/otome-forge/src/engine/packages/server/src/services/otome-forge/ids.ts";
import { normalizeState } from "../packages/otome-forge/src/engine/packages/server/src/services/otome-forge/schemas/state.ts";
import {
  normalizeBeat,
  normalizeChapter,
} from "../packages/otome-forge/src/engine/packages/server/src/services/otome-forge/schemas/story.ts";
import {
  regenerationId,
  resumeRegeneration,
} from "../packages/otome-forge/src/engine/packages/server/src/services/otome-forge/story/regenerate.ts";

const base = "/runs/:run/chapters/:key";
const path = base + "/regenerate";
const node = { key: "main-1", i: "0" };
const chapter = { key: "main-1" };
const choices = beatReply({
  choices: [
    {
      kind: "small",
      at: 1,
      options: [
        {
          text: "Tell him",
          selection: { kind: "dialogue", text: "I trust you." },
          segments: [{ speaker: "Kai", text: "Good." }],
          effects: [{ li: KAI, trust: 1, disclose: "She trusts him." }],
        },
        {
          text: "Say nothing",
          selection: { kind: "action", text: "You stay quiet." },
          segments: [{ speaker: "", text: "You wait." }],
          effects: [{ li: KAI, tension: 1 }],
        },
      ],
    },
  ],
});

async function ready(runKey: string, fail = false) {
  let plans = 0;
  const t = await storyWorld({
    runKey,
    replies: Array.from({ length: 20 }, () => (messages) => {
      const prompt = messages.map((m) => m.content).join("\n");
      if (prompt.includes("chapter planner")) {
        plans++;
        if (plans >= 2 && fail) return "not a chapter plan";
        return json(planReply({ title: plans === 1 ? "Old chapter" : "New chapter" }));
      }
      return json(
        plans === 1
          ? choices
          : beatReply({
              segments: [
                { speaker: "", text: "A new opening." },
                { speaker: "Kai", text: "Hello.", expression: "cold" },
              ],
            }),
      );
    }),
  });
  const plan = await t.call("POST", "/runs/:run/chapters/next", { lead: KAI });
  assert.equal(plan.status, 200, JSON.stringify(plan.body));
  const before = await t.state();
  const revision = (await t.call("GET", "/runs/:run/story")).body.open[0].regenerate;
  assert.equal(typeof revision, "string");
  const served = await t.call("POST", base + "/beats/:i", {}, node);
  assert.equal(served.status, 200, JSON.stringify(served.body));
  assert.equal(
    (await t.call("POST", base + "/beats/:i/choose", { choice: "choice-1", option: "option-1" }, node)).status,
    200,
  );
  assert.equal((await t.call("POST", base + "/beats/:i/read", { segment: 99 }, node)).status, 200);
  await t.settle();
  assert.equal((await t.state()).chapters["main-1"]!.beatsRead, 1);
  assert.ok((await t.state()).wallet.starlight > before.wallet.starlight);
  return { ...t, before, revision, replan: () => t.call("POST", path, { revision }, chapter), plans: () => plans };
}

test("regeneration rolls back choices, rewards and progress; writes a new plan with the same lead and keeps the world and arc", async () => {
  const t = await ready("r-regen-aaaaaa");
  const world = t.fake.rows.get(worldId(t.runId));
  const unit = t.fake.rows.get(unitId(t.runId, KAI));
  const arcs = await t.store.listRun("arc", t.runId);
  assert.ok(await t.store.readDoc(beatId(t.runId, "main-1", 1), normalizeBeat), "lookahead exists");
  const result = await t.replan();
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.chapter.title, "New chapter");
  assert.equal(result.body.chapter.lead, KAI);
  assert.equal(t.plans(), 2, "one new plan, not new bibles or another arc");
  const state = await t.state();
  assert.equal(state.wallet.starlight, t.before.wallet.starlight);
  assert.deepEqual(state.lis, t.before.lis);
  assert.equal(state.chapters["main-1"]!.beatsRead, 0);
  assert.deepEqual(state.chapters["main-1"]!.applied, []);
  assert.equal(await t.store.readDoc(beatId(t.runId, "main-1", 0), normalizeBeat), null);
  assert.equal(await t.store.readDoc(beatId(t.runId, "main-1", 1), normalizeBeat), null);
  assert.deepEqual(t.fake.rows.get(worldId(t.runId)), world);
  assert.deepEqual(t.fake.rows.get(unitId(t.runId, KAI)), unit);
  assert.deepEqual(await t.store.listRun("arc", t.runId), arcs);
  assert.equal(await t.store.readDoc(regenerationId(t.runId), (data) => data), null);
  assert.equal((await t.replan()).status, 409, "stale double submit cannot replace the new plan");
  const newBeat = await t.call("POST", base + "/beats/:i", {}, node);
  assert.equal(newBeat.status, 200, JSON.stringify(newBeat.body));
  assert.equal(newBeat.body.beat.segments[0].text, "A new opening.");
  await t.settle();
});

test("a failed new plan does not remove the old plan, state or beats", async () => {
  const t = await ready("r-regen-bbbbbb", true);
  const before = await t.state();
  const docs = await t.store.listRun("beat", t.runId);
  const result = await t.replan();
  assert.notEqual(result.status, 200);
  assert.deepEqual(await t.state(), before);
  assert.deepEqual(await t.store.listRun("beat", t.runId), docs);
  assert.equal((await t.store.readDoc(chapterId(t.runId, "main-1"), normalizeChapter))!.title, "Old chapter");
  assert.equal(await t.store.readDoc(regenerationId(t.runId), (data) => data), null);
});

test("a finished chapter, a missing undo record, and spent rewards are refused before a model call", async () => {
  for (const [suffix, mutate] of [
    [
      "cccccc",
      async (t: Awaited<ReturnType<typeof ready>>) => {
        await t.store.updateDoc(runDocTarget("state", stateId(t.runId)), normalizeState, (state) => ({
          ...state,
          chapters: {
            ...state.chapters,
            "main-1": { ...state.chapters["main-1"]!, completed: new Date().toISOString() },
          },
        }));
      },
    ],
    [
      "dddddd",
      async (t: Awaited<ReturnType<typeof ready>>) => {
        await t.store.updateDoc(runDocTarget("beat", beatId(t.runId, "main-1", 0)), normalizeBeat, (beat) =>
          beat ? { ...beat, undo: [] } : beat,
        );
      },
    ],
    [
      "eeeeee",
      async (t: Awaited<ReturnType<typeof ready>>) => {
        await t.store.updateDoc(runDocTarget("state", stateId(t.runId)), normalizeState, (state) => ({
          ...state,
          wallet: { starlight: 0 },
        }));
      },
    ],
  ] as const) {
    const t = await ready("r-regen-" + suffix);
    await mutate(t);
    const before = await t.state();
    assert.equal((await t.replan()).status, 409, suffix);
    assert.equal(t.plans(), 1);
    assert.deepEqual(await t.state(), before);
  }
});

test("a replacement interrupted after its state save is recovered exactly once", async () => {
  const t = await ready("r-regen-ffffff");
  const remove = t.fake.documents.remove;
  t.fake.documents.remove = async (pkg, id, revision) => {
    if (id === regenerationId(t.runId)) throw new Error("simulated restart at commit");
    return remove(pkg, id, revision);
  };
  const result = await t.replan();
  assert.equal(result.status, 500);
  const after = await t.state();
  assert.equal(after.wallet.starlight, t.before.wallet.starlight);
  assert.ok(await t.store.readDoc(regenerationId(t.runId), (data) => data));
  t.fake.documents.remove = remove;
  await resumeRegeneration(t.deps, t.runId);
  await resumeRegeneration(t.deps, t.runId);
  assert.deepEqual(await t.state(), after);
  assert.equal(await t.store.readDoc(regenerationId(t.runId), (data) => data), null);
});

test("regeneration cannot overlap another request for the run; cancellation remains available", async () => {
  const t = await ready("r-regen-gggggg");
  const { handle } = t.deps;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const pending = handle(async () => {
    await gate;
    return { ok: true };
  })(
    { params: { run: "r-regen-gggggg" } },
    {
      status: () => {
        throw new Error("unexpected error");
      },
      send: () => {
        throw new Error("unexpected error");
      },
    },
  );
  assert.equal((await t.replan()).status, 409);
  assert.equal(t.plans(), 1);
  assert.equal((await t.call("POST", "/runs/:run/cancel")).status, 200);
  release();
  await pending;
  assert.equal((await t.replan()).status, 200);
});
