import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveCallAvatarPresence } from "../packages/conversation-calls/src/engine/packages/client/src/lib/call-avatar-presence.ts";

assert.equal(resolveCallAvatarPresence(false, true, "ready", true), "video");
assert.equal(resolveCallAvatarPresence(true, false, "ready", true), "video");
assert.equal(resolveCallAvatarPresence(true, true, "loading", true), "loading");
assert.equal(resolveCallAvatarPresence(true, true, "ready", true), "avatar");
assert.equal(resolveCallAvatarPresence(true, true, "unavailable", true), "video");
assert.equal(resolveCallAvatarPresence(true, true, "unavailable", false), "still");
assert.equal(resolveCallAvatarPresence(false, true, "loading", false), "still");
console.log("Call avatar opt-in, loading, older host and error fallbacks passed.");

// Visual presence belongs alongside the video controls, but remains available when mic input is off.
const settings = readFileSync(new URL("../scripts/build-feature-packages.mjs", import.meta.url), "utf8");
const avatar = settings.indexOf('label="Animated avatar presence"');
const clips = settings.indexOf("Character video presence uses clips from Character sprites.");
const audioOff = settings.indexOf("Turn on the call audio pipeline here to use local mic transcription");
assert.ok(clips >= 0 && audioOff > clips && avatar > audioOff);
