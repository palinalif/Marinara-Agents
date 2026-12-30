import assert from "node:assert/strict";
import { resolveCallAvatarPresence } from "../packages/conversation-calls/src/engine/packages/client/src/lib/call-avatar-presence.ts";

assert.equal(resolveCallAvatarPresence(false, true, "ready", true), "video");
assert.equal(resolveCallAvatarPresence(true, false, "ready", true), "video");
assert.equal(resolveCallAvatarPresence(true, true, "loading", true), "loading");
assert.equal(resolveCallAvatarPresence(true, true, "ready", true), "avatar");
assert.equal(resolveCallAvatarPresence(true, true, "unavailable", true), "video");
assert.equal(resolveCallAvatarPresence(true, true, "unavailable", false), "still");
assert.equal(resolveCallAvatarPresence(false, true, "loading", false), "still");
console.log("Call avatar opt-in, loading, older host and error fallbacks passed.");
