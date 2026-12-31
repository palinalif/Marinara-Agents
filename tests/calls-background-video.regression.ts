import assert from "node:assert/strict";
import {
  buildCallBackgroundAssets,
  callBackgroundVideoSource,
  resolveGeneratedCallBackgroundVideo,
} from "../packages/conversation-calls/src/engine/packages/client/src/lib/call-background.ts";
const assets = buildCallBackgroundAssets(
  "chat",
  [
    { id: "user:room.png", url: "/api/backgrounds/file/room.png" },
    { id: "game:hall", url: "/api/game-assets/file/hall.png" },
  ],
  [{ id: "picture", url: "/api/gallery/file/chat/room.png" }],
  [{ id: "video", url: "/api/gallery/scene-videos/file/chat/clip.mp4" }],
);
assert.deepEqual(callBackgroundVideoSource(assets[0]!), { kind: "image", id: "user:room.png" });
assert.deepEqual(callBackgroundVideoSource(assets[1]!), { kind: "image", id: "game:hall" });
assert.deepEqual(callBackgroundVideoSource(assets[2]!), { kind: "gallery-image", id: "picture" });
assert.equal(callBackgroundVideoSource(assets[3]!), null);
assert.equal(callBackgroundVideoSource(null), null);
const row = { id: "generated", chatId: "chat", url: "/api/gallery/scene-videos/file/chat/generated.mp4" };
assert.deepEqual(resolveGeneratedCallBackgroundVideo("chat", row), { kind: "video", id: "generated" });
assert.equal(resolveGeneratedCallBackgroundVideo("chat", { ...row, chatId: "other" }), null);
assert.equal(
  resolveGeneratedCallBackgroundVideo("chat", { ...row, url: "/api/gallery/scene-videos/file/other/generated.mp4" }),
  null,
);
assert.equal(resolveGeneratedCallBackgroundVideo("chat", { ...row, url: "https://evil.example/generated.mp4" }), null);
assert.equal(resolveGeneratedCallBackgroundVideo("chat", null), null);
console.log("Call background animation selects only the requested local still and a same-chat generated video.");
