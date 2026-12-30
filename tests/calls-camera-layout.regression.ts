import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  shouldFocusCallLayout,
  callTileRole,
  normalizeCallAvatarFraming,
  CALL_CAMERA_STYLES,
} from "../packages/conversation-calls/src/engine/packages/client/src/lib/call-camera-layout.ts";
const user = { kind: "user" as const, id: "me" };
const rina = { kind: "character" as const, id: "rina" };
const lilya = { kind: "character" as const, id: "lilya" };
assert.equal(shouldFocusCallLayout(true, [user, rina], [user, rina]), true);
assert.equal(shouldFocusCallLayout(false, [user, rina], [user, rina]), false);
assert.equal(shouldFocusCallLayout(true, [user, rina], [user]), false);
assert.equal(shouldFocusCallLayout(true, [user, rina, lilya], [user, rina]), false);
assert.equal(shouldFocusCallLayout(true, [user, rina, lilya], [user, rina, lilya]), false);
assert.equal(callTileRole(true, user.kind), "self");
assert.equal(callTileRole(true, rina.kind), "focus");
assert.equal(callTileRole(false, rina.kind), "grid");
assert.equal(normalizeCallAvatarFraming(undefined), "close");
assert.equal(normalizeCallAvatarFraming("full"), "full");
assert.match(CALL_CAMERA_STYLES, /prefers-reduced-motion: reduce/u);
assert.match(CALL_CAMERA_STYLES, /data-avatar-kind="iki"/u);
assert.match(CALL_CAMERA_STYLES, /data-marinara-call-framing="close"/u);
assert.match(CALL_CAMERA_STYLES, /call-camera-subject-drift/u);
assert.match(CALL_CAMERA_STYLES, /call-camera-background-drift/u);
// The focused avatar has an enlarged actual layout box, not merely a CSS scale applied after drawing.
const highResolution =
  /\[data-marinara-call-tile-role="focus"\]\[data-marinara-call-framing="close"\] \[data-avatar-kind="iki"\][\s\S]*?\{([^}]+)\}/u.exec(
    CALL_CAMERA_STYLES,
  )?.[1];
assert.ok(highResolution, "mobile focus has a dedicated backing-resolution rule");
assert.match(highResolution, /width: 280%/u);
assert.match(highResolution, /height: 280%/u);
assert.match(highResolution, /transform: none/u);
assert.match(highResolution, /inset: -9% auto auto -90% !important/u);
const root = readFileSync(
  new URL(
    "../packages/conversation-calls/src/engine/packages/client/src/components/chat/ConversationCallSurface.tsx",
    import.meta.url,
  ),
  "utf8",
);
assert.match(root, /<style>\{CALL_CAMERA_STYLES\}<\/style>/u);
assert.match(root, /data-marinara-call-tile-role=\{layoutRole\}/u);
console.log("One-to-one mobile layout, group/desktop fallback, framing and motion settings passed.");
