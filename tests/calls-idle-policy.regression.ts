import assert from "node:assert/strict";
import {
  readCallIdleSettings,
  initialCallIdleState,
  nextCallIdleKind,
  markCallIdleAttempt,
  callTalkativeness,
  chooseCallIdleSpeakers,
  constrainCallIdleTurns,
  CALL_IDLE_COOLDOWN_MS,
} from "../packages/conversation-calls/src/engine/packages/shared/src/utils/call-idle-policy.ts";

const defaults = readCallIdleSettings({});
assert.deepEqual(defaults, { nudgeEnabled: true, nudgeMs: 150_000, banterEnabled: false, banterMs: 90_000 });
const settings = readCallIdleSettings({
  conversationCallIdleNudgeEnabled: true,
  conversationCallIdleNudgeSeconds: 150,
  conversationCallIdleBanterEnabled: true,
  conversationCallIdleBanterSeconds: 90,
});
assert.equal(
  readCallIdleSettings({ conversationCallIdleNudgeSeconds: 1, conversationCallIdleBanterSeconds: Infinity }).nudgeMs,
  30_000,
);
assert.equal(
  readCallIdleSettings({ conversationCallIdleNudgeSeconds: 1, conversationCallIdleBanterSeconds: Infinity }).banterMs,
  90_000,
);
let state = initialCallIdleState();
assert.equal(nextCallIdleKind(settings, state, 89_999, 89_999, 2), null);
assert.equal(nextCallIdleKind(settings, state, 90_000, 90_000, 1), null);
assert.equal(nextCallIdleKind(settings, state, 90_000, 90_000, 2), "banter");
state = markCallIdleAttempt(state, "banter", 90_000);
assert.equal(nextCallIdleKind(settings, state, 150_000, 90_000 + CALL_IDLE_COOLDOWN_MS - 1, 2), null);
assert.equal(nextCallIdleKind(settings, state, 150_000, 150_000, 2), "nudge");
state = markCallIdleAttempt(state, "nudge", 150_000);
assert.equal(nextCallIdleKind(settings, state, 300_000, 300_000, 2), null);
assert.equal(nextCallIdleKind(settings, initialCallIdleState(), 150_000, 150_000, 0), null);
assert.equal(
  nextCallIdleKind(
    readCallIdleSettings({ conversationCallIdleNudgeEnabled: false }),
    initialCallIdleState(),
    300_000,
    300_000,
    2,
  ),
  null,
);
assert.equal(nextCallIdleKind(defaults, initialCallIdleState(), 150_000, 150_000, 1), "nudge");
const rina = { id: "rina", name: "Rina", weight: 0.8 },
  lilya = { id: "lilya", name: "Lilya", weight: 0.2 },
  quiet = { id: "quiet", name: "Quiet", weight: 0 };
assert.equal(callTalkativeness(0.2, 80), 0.8);
assert.equal(callTalkativeness(0.2, undefined), 0.2);
assert.equal(callTalkativeness(undefined, undefined), 0.5);
assert.deepEqual(
  chooseCallIdleSpeakers("nudge", [rina, lilya, quiet], () => 0.79),
  [rina],
);
assert.deepEqual(
  chooseCallIdleSpeakers("nudge", [rina, lilya, quiet], () => 0.81),
  [lilya],
);
assert.deepEqual(
  chooseCallIdleSpeakers("nudge", [quiet], () => 0.5),
  [quiet],
);
assert.deepEqual(
  chooseCallIdleSpeakers("banter", [rina, lilya, quiet], () => 0.99),
  [lilya, rina],
);
assert.deepEqual(
  chooseCallIdleSpeakers("banter", [rina, quiet], () => 0),
  [],
);
assert.deepEqual(
  chooseCallIdleSpeakers("nudge", [quiet, { ...quiet, id: "quiet2" }], () => 0),
  [],
);
const t = (characterId: string, mode = "voice", content = "hi") => ({ characterId, mode, content });
assert.deepEqual(
  constrainCallIdleTurns("nudge", [rina], [t("lilya"), t("rina", "command"), t("rina"), t("rina", "text")]),
  [t("rina")],
);
assert.deepEqual(
  constrainCallIdleTurns(
    "banter",
    [rina, lilya],
    [t("rina"), t("rina"), t("quiet"), t("lilya"), t("rina"), t("lilya"), t("rina")],
  ),
  [t("rina"), t("lilya"), t("rina"), t("lilya")],
);
assert.deepEqual(constrainCallIdleTurns("banter", [rina, lilya], [t("rina")]), []);
assert.deepEqual(constrainCallIdleTurns("nudge", [rina], []), []);
console.log(
  "Idle policy: configurable timers, one attempt each, weighted selection, two-speaker bounded banter and no commands passed.",
);
