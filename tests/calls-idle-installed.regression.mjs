import assert from "node:assert/strict";
import { createRequire, syncBuiltinESMExports } from "node:module";
import os from "node:os";
import { join, resolve, dirname } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { mkdirSync, readFileSync, writeFileSync, copyFileSync } from "node:fs";
// Run with a built Engine: MARINARA_ENGINE_ROOT=/path/to/Engine node --import /path/to/Engine/packages/server/node_modules/tsx/dist/loader.mjs tests/calls-idle-installed.regression.mjs
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
assert.ok(process.env.MARINARA_ENGINE_ROOT, "Set MARINARA_ENGINE_ROOT to a built Engine checkout");
const engine = resolve(process.env.MARINARA_ENGINE_ROOT);
const load = (path) => import(pathToFileURL(resolve(engine, path)).href);
const { makeTempStore } = await load("scripts/regressions/fixtures/temp-store.ts");
// A network-denied sandbox cannot enumerate interfaces. The fixture uses only inject and a mocked text model.
try {
  os.networkInterfaces();
} catch {
  os.networkInterfaces = () => ({});
  syncBuiltinESMExports();
}
const store = makeTempStore("idle-calls-installed");
process.env.NODE_ENV = "test";
process.env.LOG_LEVEL = "silent";
const packageDir = join(root, "packages/conversation-calls");
const manifest = JSON.parse(readFileSync(join(packageDir, "manifest.json"), "utf8"));
const packageRoot = join(store.dir, "capability-packages");
const dest = join(packageRoot, "versions", manifest.id, manifest.version);
mkdirSync(dest, { recursive: true });
copyFileSync(join(packageDir, "manifest.json"), join(dest, "manifest.json"));
for (const f of manifest.files) copyFileSync(join(packageDir, f.path), join(dest, f.path));
writeFileSync(
  join(packageRoot, "installed.json"),
  JSON.stringify({
    schemaVersion: 1,
    packages: [
      {
        id: manifest.id,
        version: manifest.version,
        manifest,
        installedAt: new Date().toISOString(),
        status: "active",
        error: null,
        readiness: "pending",
        readinessError: null,
        legacy: false,
      },
    ],
  }),
);
const req = createRequire(join(engine, "packages/server/package.json"));
const Fastify = req("fastify");
const { getDB } = await load("packages/server/src/db/connection.js");
const { capabilityModuleRuntime } = await load(
  "packages/server/src/services/capability-packages/capability-module-runtime.service.js",
);
const { acceptAnyBodyOnWebRoutes } = await load(
  "packages/server/src/services/capability-packages/capability-route-registration.service.js",
);
const { errorHandler } = await load("packages/server/src/middleware/error-handler.js");
const { createChatsStorage } = await load("packages/server/src/services/storage/chats.storage.js");
const { createCharactersStorage } = await load("packages/server/src/services/storage/characters.storage.js");
const { createConnectionsStorage } = await load("packages/server/src/services/storage/connections.storage.js");
const { createAppSettingsStorage } = await load("packages/server/src/services/storage/app-settings.storage.js");
const { characterDataSchema } = await load("packages/shared/dist/index.js");
const { OpenAIProvider } = await load("packages/server/src/services/llm/providers/openai.provider.js");
const original = OpenAIProvider.prototype.chatComplete;
const originalNow = Date.now;
const originalRandom = Math.random;
let offset = 0;
let mode = "nudge",
  calls = 0;
OpenAIProvider.prototype.chatComplete = async function (messages) {
  calls++;
  const text = messages.map((m) => m.content).join("\n");
  if (mode === "nudge") {
    assert.match(text, /Only Rina may speak/);
  }
  if (mode === "banter") {
    assert.match(text, /Only Rina and Lilya may speak/);
    assert.match(text, /character-to-character banter/);
  }
  const turn = (speakerName, content, mode = "voice") => ({ speakerName, mode, tone: null, content });
  const turns =
    mode === "nudge"
      ? [
          turn("Lilya", "Wrong speaker"),
          turn("Rina", "[end_call]", "command"),
          turn("Rina", "Still there?"),
          turn("Rina", "Excess"),
        ]
      : mode === "banter"
        ? [
            turn("Rina", "Lilya, what are you working on?"),
            turn("Lilya", "A new mech!"),
            turn("Rina", "Of course you are."),
            turn("Lilya", "It is nearly done."),
            turn("Rina", "Excess"),
          ]
        : [];
  return {
    content: JSON.stringify({ turns }),
    finishReason: "stop",
    usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
  };
};
const app = Fastify();
const db = await getDB();
app.decorate("db", db);
app.setErrorHandler(errorHandler);
acceptAnyBodyOnWebRoutes(app);
try {
  const activated = await capabilityModuleRuntime.activatePackage(app, "conversation-calls");
  assert.equal(activated.readiness, "ready", JSON.stringify(activated));
  const chars = createCharactersStorage(db),
    chats = createChatsStorage(db),
    conns = createConnectionsStorage(db);
  const rina = await chars.create(characterDataSchema.parse({ name: "Rina", extensions: { talkativeness: 0.8 } }));
  const lilya = await chars.create(characterDataSchema.parse({ name: "Lilya", extensions: { talkativeness: 0.2 } }));
  const conn = await conns.create({
    name: "Fixture",
    provider: "custom",
    model: "fixture",
    baseUrl: "http://127.0.0.1:1/v1",
    apiKey: "fixture",
  });
  const chat = await chats.create({
    name: "Idle group",
    mode: "conversation",
    characterIds: [rina.id, lilya.id],
    connectionId: conn.id,
  });
  await chats.patchMetadata(chat.id, {
    conversationCallsEnabled: true,
    conversationCallIdleNudgeSeconds: 30,
    conversationCallIdleBanterEnabled: true,
    conversationCallIdleBanterSeconds: 30,
    characterCommands: false,
  });
  await createAppSettingsStorage(db).set("tts", JSON.stringify({ callAudioEnabled: true, enabled: false }));
  const start = await app.inject({
    method: "POST",
    url: "/api/conversation-calls/start",
    payload: { chatId: chat.id, mode: "audio" },
  });
  assert.equal(start.statusCode, 200, start.body);
  const call = start.json();
  assert.equal(call.status, "active");
  Date.now = () => originalNow() + offset;
  Math.random = () => 0;
  const idle = (idleKind, quietMs = 30000, activeCharacterIds = [rina.id, lilya.id], accept = "application/json") =>
    app.inject({
      method: "POST",
      url: `/api/conversation-calls/${call.id}/idle`,
      headers: { accept },
      payload: { idleKind, quietMs, activeCharacterIds },
    });
  const early = await idle("nudge");
  assert.equal(early.statusCode, 200, early.body);
  assert.equal(early.json().turns.length, 0);
  assert.equal(calls, 0);
  offset = 31000;
  const nudge = await idle("nudge");
  assert.equal(nudge.statusCode, 200, nudge.body);
  assert.deepEqual(
    nudge.json().turns.map((t) => [t.characterId, t.content]),
    [[rina.id, "Still there?"]],
  );
  assert.equal(calls, 1);
  const duplicate = await idle("nudge");
  assert.equal(duplicate.json().turns.length, 0);
  assert.equal(calls, 1);
  const cooldown = await idle("banter");
  assert.equal(cooldown.json().turns.length, 0);
  assert.equal(calls, 1);
  offset = 62000;
  const onlyOne = await idle("banter", 60000, [rina.id]);
  assert.equal(onlyOne.json().turns.length, 0);
  assert.equal(calls, 1);
  mode = "banter";
  const banter = await idle("banter", 60000, undefined, "text/event-stream");
  assert.equal(banter.statusCode, 200, banter.body);
  const events = banter.body
    .split("\n")
    .filter((l) => l.startsWith("data: "))
    .map((l) => JSON.parse(l.slice(6)));
  assert.deepEqual(
    events.map((e) => e.type),
    ["done"],
  );
  assert.deepEqual(
    events[0].response.turns.map((t) => t.characterId),
    [rina.id, lilya.id, rina.id, lilya.id],
  );
  assert.equal(calls, 2);
  offset = 100000;
  const repeated = await idle("banter", 90000);
  assert.equal(repeated.json().turns.length, 0);
  assert.equal(calls, 2);
  mode = "empty";
  const typed = await app.inject({
    method: "POST",
    url: `/api/conversation-calls/${call.id}/messages`,
    payload: { content: "brb", inputMode: "typed" },
  });
  assert.equal(typed.statusCode, 200, typed.body);
  assert.deepEqual(typed.json().turns, [], "empty JSON must remain quiet");
  assert.equal(calls, 3);
  offset = 150000;
  const after = await idle("nudge", 40000);
  assert.equal(after.statusCode, 200, after.body);
  assert.deepEqual(after.json().turns, []);
  assert.equal(calls, 4);
  console.log(
    "Installed Calls package: real routes enforced timers, weighted speaker, commands rejected, cooldown, bounded alternating banter, empty reply, epoch reset and buffered SSE with stub model.",
  );
} finally {
  Date.now = originalNow;
  Math.random = originalRandom;
  OpenAIProvider.prototype.chatComplete = original;
  await capabilityModuleRuntime.stop();
  await app.close();
  await store.remove();
}
