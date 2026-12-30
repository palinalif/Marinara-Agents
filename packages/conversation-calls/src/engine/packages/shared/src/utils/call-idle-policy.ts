/** Calls-owned policy shared by its settings and server. No change to the Engine's shared schemas is required. */
export type CallIdleKind = "nudge" | "banter";
export type CallIdleSettings = { nudgeEnabled: boolean; nudgeMs: number; banterEnabled: boolean; banterMs: number };
export type CallIdleState = { nudge: boolean; banter: boolean; lastAttemptAt: number | null };
export const CALL_IDLE_COOLDOWN_MS = 30_000;
export const CALL_IDLE_MIN_SECONDS = 30;
export const CALL_IDLE_MAX_SECONDS = 30 * 60;
export const CALL_IDLE_DELAY_OPTIONS = [30, 60, 90, 120, 150, 180, 300, 600, 900, 1800].map((seconds) => ({
  value: String(seconds),
  label:
    seconds < 60
      ? `${seconds} seconds`
      : seconds % 60
        ? `${seconds / 60} minutes`
        : `${seconds / 60} minute${seconds === 60 ? "" : "s"}`,
}));
function delay(value: unknown, defaultSeconds: number): number {
  return (
    Math.round(
      Math.max(
        CALL_IDLE_MIN_SECONDS,
        Math.min(CALL_IDLE_MAX_SECONDS, typeof value === "number" && Number.isFinite(value) ? value : defaultSeconds),
      ),
    ) * 1000
  );
}
export function readCallIdleSettings(metadata: unknown): CallIdleSettings {
  const record =
    metadata && typeof metadata === "object" && !Array.isArray(metadata) ? (metadata as Record<string, unknown>) : {};
  return {
    nudgeEnabled: record.conversationCallIdleNudgeEnabled !== false,
    nudgeMs: delay(record.conversationCallIdleNudgeSeconds, 150),
    banterEnabled: record.conversationCallIdleBanterEnabled === true,
    banterMs: delay(record.conversationCallIdleBanterSeconds, 90),
  };
}
export function initialCallIdleState(): CallIdleState {
  return { nudge: false, banter: false, lastAttemptAt: null };
}
export function isCallIdleKindDue(
  kind: CallIdleKind,
  settings: CallIdleSettings,
  state: CallIdleState,
  quietMs: number,
  now: number,
  count: number,
): boolean {
  if (count < 1 || !Number.isFinite(quietMs) || !Number.isFinite(now) || state[kind]) return false;
  if (state.lastAttemptAt !== null && now - state.lastAttemptAt < CALL_IDLE_COOLDOWN_MS) return false;
  return kind === "nudge"
    ? settings.nudgeEnabled && quietMs >= settings.nudgeMs
    : count >= 2 && settings.banterEnabled && quietMs >= settings.banterMs;
}
export function nextCallIdleKind(
  settings: CallIdleSettings,
  state: CallIdleState,
  quietMs: number,
  now: number,
  count: number,
): CallIdleKind | null {
  const due: CallIdleKind[] = (["nudge", "banter"] as const).filter((kind) =>
    isCallIdleKindDue(kind, settings, state, quietMs, now, count),
  );
  return (
    due.sort(
      (a, b) =>
        (a === "nudge" ? settings.nudgeMs : settings.banterMs) - (b === "nudge" ? settings.nudgeMs : settings.banterMs),
    )[0] ?? null
  );
}
export function markCallIdleAttempt(state: CallIdleState, kind: CallIdleKind, now: number): CallIdleState {
  return { ...state, [kind]: true, lastAttemptAt: now };
}
export function callTalkativeness(cardValue: unknown, scheduleValue: unknown): number {
  const value =
    typeof scheduleValue === "number" && Number.isFinite(scheduleValue)
      ? scheduleValue / 100
      : typeof cardValue === "number" && Number.isFinite(cardValue)
        ? cardValue
        : 0.5;
  return Math.max(0, Math.min(1, value));
}
export type IdleSpeaker = { id: string; name: string; weight: number };
function pickWeighted<T extends IdleSpeaker>(candidates: readonly T[], random: () => number): T | null {
  const eligible = candidates.filter((c) => Number.isFinite(c.weight) && c.weight > 0);
  const total = eligible.reduce((sum, c) => sum + c.weight, 0);
  if (!total) return null;
  const draw = random();
  let remaining = Math.max(0, Math.min(1 - Number.EPSILON, Number.isFinite(draw) ? draw : 0.5)) * total;
  for (const c of eligible) {
    remaining -= c.weight;
    if (remaining < 0) return c;
  }
  return eligible.at(-1) ?? null;
}
export function chooseCallIdleSpeakers<T extends IdleSpeaker>(
  kind: CallIdleKind,
  candidates: readonly T[],
  random: () => number = Math.random,
): T[] {
  const unique = Array.from(new Map(candidates.map((c) => [c.id, c])).values());
  if (kind === "nudge" && unique.length === 1) return unique;
  const first = pickWeighted(unique, random);
  if (!first) return [];
  if (kind === "nudge") return [first];
  const second = pickWeighted(
    unique.filter((c) => c.id !== first.id),
    random,
  );
  return second ? [first, second] : [];
}
export function constrainCallIdleTurns<T extends { characterId?: string | null; mode: string; content: string }>(
  kind: CallIdleKind,
  speakers: readonly IdleSpeaker[],
  turns: readonly T[],
): T[] {
  if (speakers.length !== (kind === "nudge" ? 1 : 2)) return [];
  const result: T[] = [];
  const max = kind === "nudge" ? 1 : 4;
  for (const turn of turns) {
    if (result.length >= max) break;
    if ((turn.mode !== "voice" && turn.mode !== "text") || !turn.content.trim()) continue;
    if (turn.characterId !== speakers[result.length % speakers.length]?.id) continue;
    result.push(turn);
  }
  return kind === "banter" && result.length < 2 ? [] : result;
}
