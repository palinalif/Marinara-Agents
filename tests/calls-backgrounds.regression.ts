import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  buildCallBackgroundAssets,
  parseCallBackgroundSelection,
  resolveCallBackground,
  buildCharacterBackgroundPrompt,
  prepareCallBackgroundDraw,
} from "../packages/conversation-calls/src/engine/packages/client/src/lib/call-background.ts";

const assets = buildCallBackgroundAssets(
  "chat-a",
  [
    { id: "user:room.png", filename: "room.png", url: "/api/backgrounds/file/room.png" },
    { id: "user:bad", filename: "bad.png", url: "https://not-local.example/img.png" },
    { id: "game:forest", filename: "forest.webp", url: "/api/game-assets/file/forest/forest.webp" },
    { id: "user:traversal", filename: "bad", url: "/api/backgrounds/file/%2e%2e" },
  ],
  [
    { id: "picture", url: "/api/gallery/file/chat-a/picture.webp", prompt: "A study" },
    { id: "different-chat", url: "/api/gallery/file/chat-b/secret.webp", prompt: "No" },
  ],
  [
    { id: "video", url: "/api/gallery/scene-videos/file/chat-a/scene.mp4", prompt: "A rainy room" },
    { id: "traversal", url: "/api/gallery/scene-videos/file/chat-a/%2Fsecret.mp4" },
  ],
);
assert.deepEqual(
  assets.map(({ kind, id }) => ({ kind, id })),
  [
    { kind: "image", id: "user:room.png" },
    { kind: "image", id: "game:forest" },
    { kind: "gallery-image", id: "picture" },
    { kind: "video", id: "video" },
  ],
);
assert.equal(resolveCallBackground(null, assets), null);
assert.equal(
  resolveCallBackground({ kind: "video", id: "video" }, assets)?.url,
  "/api/gallery/scene-videos/file/chat-a/scene.mp4",
);
assert.equal(resolveCallBackground({ kind: "image", id: "deleted" }, assets), null);
assert.equal(resolveCallBackground({ kind: "video", id: "picture" }, assets), null);
assert.deepEqual(parseCallBackgroundSelection({ kind: "image", id: "user:room.png", url: "https://evil.example" }), {
  kind: "image",
  id: "user:room.png",
});
assert.equal(parseCallBackgroundSelection({ kind: "bogus", id: "video" }), null);
assert.equal(parseCallBackgroundSelection({ kind: "video", id: "" }), null);
const prompt = buildCharacterBackgroundPrompt([
  {
    data: JSON.stringify({
      name: "Rina",
      scenario: "Lives in a modern apartment.",
      description: "Works at a concert venue.",
      appearance: "Pink hair.",
    }),
  },
]);
assert.match(prompt, /modern apartment/);
assert.match(prompt, /concert venue/);
assert.doesNotMatch(prompt, /Pink hair/);
assert.match(prompt, /no people/i);
assert.match(prompt, /context only/i);
assert.match(prompt, /comma-separated visual tags/i);
assert.match(prompt, /never reproduce the card text/i);
assert.equal(buildCharacterBackgroundPrompt([]), null);
const prepared = prepareCallBackgroundDraw({
  items: [{ prompt: "scenery, cozy study", negativePrompt: "bad quality, 1girl, blur" }],
});
assert.equal(prepared.prompt, "scenery, cozy study");
assert.equal(prepared.promptOverride, "scenery, cozy study");
assert.match(prepared.negativePromptOverride, /^bad quality, 1girl, blur,/u);
assert.equal(prepared.negativePromptOverride.split(",").filter((tag) => tag.trim() === "1girl").length, 1);
for (const tag of ["1boy", "person", "people", "human", "face", "portrait", "text", "watermark"]) {
  assert.ok(
    prepared.negativePromptOverride
      .split(",")
      .map((part) => part.trim())
      .includes(tag),
  );
}
assert.throws(() => prepareCallBackgroundDraw({ items: [] }), /no scenery prompt/i);
assert.throws(() => prepareCallBackgroundDraw({ items: [{ prompt: " " }] }), /no scenery prompt/i);
assert.match(prepareCallBackgroundDraw({ items: [{ prompt: "forest" }] }).negativePromptOverride, /1girl/u);
console.log("Calls background media selection, scope validation, prompt and mandatory undesired content passed.");

// The Engine's gallery `background` kind is Maps-only (Roleplay/Game). The call button must use the
// Conversation-compatible `picture` kind, select a wide shape and never select cast or persona references.
const settingsSource = readFileSync(
  new URL(
    "../packages/conversation-calls/src/engine/packages/client/src/components/chat/CallBackground.tsx",
    import.meta.url,
  ),
  "utf8",
);
assert.match(
  settingsSource,
  /kind: "picture",[\s\S]*?shape: "wide",[\s\S]*?characterIds: \[\],[\s\S]*?includePersona: false[\s\S]*?writePrompt: true, previewOnly: true/u,
);
