// Reproducible first-meeting prompt, captured at the fake provider instead of relying on newly generated setup.
// No network, real saves or personal character cards are involved.
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import test from "node:test";
import {
  runDocTarget,
  unitId,
  worldId,
} from "../packages/otome-forge/src/engine/packages/server/src/services/otome-forge/ids.ts";
import { normalizeUnit } from "../packages/otome-forge/src/engine/packages/server/src/services/otome-forge/schemas/unit.ts";
import { normalizeWorld } from "../packages/otome-forge/src/engine/packages/server/src/services/otome-forge/schemas/world.ts";
import { KAI, MIR, beatReply, json, planReply, storyWorld } from "./fixtures/otome-forge-story.ts";

const premise =
  "Ines has been hired to evaluate the harbour keepers’ navigation equipment, not to audit their paperwork.";
const guide = "On her first day at the harbour, Ines meets Kai for the first time. He asks what she is working on.";
const kaiPersonality = "Enthusiastic, playful and informal; makes terrible puns when nervous.";
const kaiExample = "{{char}}: Oh, brilliant! A little light reading, get it?";
const mireilleExample = "{{char}}: I would prefer to discuss the ledger over supper.";

async function captureOpening() {
  const plan = planReply();
  plan.nodes[0] = { ...plan.nodes[0], guide };
  const reply = json(
    beatReply({
      segments: [
        { speaker: "", text: "The quay is dark.", place: "The Lamp Room" },
        { speaker: "Kai", text: "Hi! I'm Kai." },
        { speaker: "Ines", text: "I'm Ines. It's my first day." },
      ],
    }),
  );
  const t = await storyWorld({
    runKey: "r-lab-aaaaaa",
    replies: [json(plan), ...Array.from({ length: 10 }, () => reply)],
    characters: [
      {
        id: "lab-kai",
        data: JSON.stringify({ data: { name: "Kai", personality: kaiPersonality, mes_example: kaiExample } }),
      },
      { id: "lab-mireille", data: JSON.stringify({ name: "Mireille", mes_example: mireilleExample }) },
    ],
  });
  for (const [li, cardId] of [
    [KAI, "lab-kai"],
    [MIR, "lab-mireille"],
  ] as const) {
    await t.store.mutateDoc(runDocTarget("unit", unitId(t.runId, li)), normalizeUnit, (unit) => ({
      ...unit,
      source: "card",
      cardId,
    }));
  }
  await t.store.mutateDoc(runDocTarget("world", worldId(t.runId)), normalizeWorld, (world) => ({
    ...world,
    premise,
    openingSituation: "Ines starts her first day as a temporary harbour clerk. She has never met the keepers.",
  }));
  const planned = await t.call("POST", "/runs/:run/chapters/next", { lead: KAI });
  assert.equal(planned.status, 200, JSON.stringify(planned.body));
  const served = await t.call("POST", "/runs/:run/chapters/:key/beats/:i", {}, { key: "main-1", i: "0" });
  assert.equal(served.status, 200, JSON.stringify(served.body));
  await t.settle();
  const call = t.calls.find(({ messages }) => messages.at(-1)?.content.includes("Narrate node 1 of"));
  assert.ok(call, "the first scene must reach the narration provider");
  const planner = t.calls.find(({ messages }) =>
    messages.some(({ content }) => content.includes("Plan main chapter 1:")),
  );
  assert.ok(planner, "the chapter plan must reach the planning provider");
  return { messages: call.messages, planner: planner.messages };
}

test("first-meeting lab: capture the real opening prompt with the same setup on every run", async () => {
  const { messages, planner } = await captureOpening();
  const prompt = messages.map(({ content }) => content).join("\n\n");
  assert.ok(prompt.includes(guide));
  assert.equal(prompt.split(premise).length - 1, 1, "the original premise reaches the narrator exactly once");
  const planPrompt = planner.map(({ content }) => content).join("\n\n");
  assert.equal(planPrompt.split(premise).length - 1, 1, "the planner sees the same premise once");
  assert.match(planPrompt, /Establish the protagonist's role and immediate objective/);
  assert.match(prompt, /Explain unfamiliar roles, terms and tasks/);
  assert.match(prompt, /Played events and choices determine what has actually happened/);
  assert.match(prompt, /Introduce characters when they first meet/);
  assert.match(prompt, /Ground familiarity in their established history/);
  assert.doesNotMatch(prompt, /I-Have-Good-Theory-Of-Mind|Never use these overused phrases or patterns:/);
  assert.match(prompt, /She has never met the keepers/);
  assert.doesNotMatch(prompt, /MYSTERY-TRUTH|HIDDEN-TRUTH/);
  assert.ok(prompt.includes(kaiPersonality), "the linked character personality must reach the first scene");
  assert.ok(prompt.includes(kaiExample), "the authored example dialogue must reach the first scene");
  assert.ok(!prompt.includes(mireilleExample), "an absent character's example must not leak into the scene");
  const path = process.env.OTOME_NARRATIVE_CAPTURE;
  if (path) {
    // An explicit output path; do not silently overwrite an earlier A/B capture.
    await writeFile(path, JSON.stringify(messages, null, 2) + "\n", { flag: "wx" });
  }
});
