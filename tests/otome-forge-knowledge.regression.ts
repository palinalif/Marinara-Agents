// Otome Hearth (#1955): what the protagonist knows, an existing world's canon, minor characters and time to rest.
// - Every prompt that writes story or a love interest's words, and the bible, says the protagonist knows only what the
//   story has shown them (never a card or a bible), and that an existing world's canon holds.
// - The world plan (P2) names an existing world as it is; the Surprise me premise stays original.
// - The chapter planner (P5) gives minor characters parts and lets a node go without any love interest; P5, P10 and P11
//   let time pass, with rest or sleep. A route or repair chapter keeps its love interest in every node.
// - 0.8.7: the world the player chose holds. Only the arc and chapter planners read the premise (the maintainer's), for
//   its genre, era and technology alone; the world plan keeps them; every other prompt sends what staging sent.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import type {
  ChapterNode,
  Unit,
} from "../packages/otome-forge/src/engine/packages/client/src/features/otome-forge/shared/api-types.ts";
import {
  PLACE_FRAMING,
  appearanceLine,
  arcPlanMessages,
  bannerPlanMessages,
  beatMessages,
  betweenYou,
  bibleMessages,
  chapterPlanMessages,
  chatReplyMessages,
  closerMessages,
  confrontationMessages,
  datePlanMessages,
  noteMessages,
  noticedMessages,
  premiseMessages,
  prestigePlanMessages,
  repairPlanMessages,
  routePlanMessages,
  stageGoal,
  storyPlanMessages,
  worldPlanMessages,
} from "../packages/otome-forge/src/engine/packages/server/src/services/otome-forge/prompts.ts";
import { normalizePlayer } from "../packages/otome-forge/src/engine/packages/server/src/services/otome-forge/schemas/player.ts";
import {
  defaultLiState,
  normalizeState,
} from "../packages/otome-forge/src/engine/packages/server/src/services/otome-forge/schemas/state.ts";
import { normalizeUnit } from "../packages/otome-forge/src/engine/packages/server/src/services/otome-forge/schemas/unit.ts";
import { normalizeWorld } from "../packages/otome-forge/src/engine/packages/server/src/services/otome-forge/schemas/world.ts";
import { CAST, HE, KAI, MIR, SHE, at, bible } from "./fixtures/otome-forge-story.ts";
import { levelFloor } from "../packages/otome-forge/src/engine/packages/client/src/features/otome-forge/shared/economy.ts";

const text = (messages: Array<{ content: string }>) => messages.map((message) => message.content).join("\n");

const KNOWS = "The protagonist knows only what the story has shown them and what their own persona would know.";
const CARD = "A card or bible is for writing a character, never what the protagonist knows:";
const UNTIL = "Until then the protagonist does not understand them, and nobody talks to the protagonist as if they do.";
const CANON = "When the story is set in an existing world from a game, book, film or show, keep to its canon:";
const OTHERS =
  "- The world has other people, important ones too: give named characters (friends, family, rivals, superiors, officials, locals) real parts";
/** The planners introduce major characters, canon ones in an existing world, as future love interests or antagonists. */
const MAJOR =
  "Introduce major characters with depth, so they can become love interests or antagonists later; in an existing world, its canon characters tied to the love interests.";
const ALONE = "a node may be theirs alone or with others (cast [])";
const TIME =
  "- Time passes as in a life: the protagonist is human, resting, sleeping, washing and seeing to the small needs of a day or night in passing.";

function inputs() {
  const world = normalizeWorld({
    title: "The Lantern Court",
    premise: "In Teyvat, the lanterns of Liyue Harbor go dark one by one.",
    setting: "Liyue Harbor in Teyvat, where the Qixing rule and the lanterns must never go out.",
    mystery: { question: "Who puts out the lanterns?", truth: "The harbour master.", pieces: {} },
    connections: { narration: "conn-text" },
  });
  const units: Unit[] = CAST.map((li) => ({
    ...normalizeUnit({}),
    id: li.id,
    name: li.name,
    pronouns: HE,
    bible: bible({ look: { identityLine: "tall man", outfitLine: "keeper's coat", presentation: "man" } }),
  }));
  const player = { ...normalizePlayer({}), name: "Ines", pronouns: SHE };
  const state = normalizeState({ lis: Object.fromEntries(CAST.map((li) => [li.id, defaultLiState()])) });
  return { world, units, player, state };
}

test("every prompt that writes story or a love interest's words knows only what the story has shown the protagonist", () => {
  const input = inputs();
  const { world, units, player, state } = input;
  const kai = units.find((unit) => unit.id === KAI)!;
  const node = { i: 0, kind: "beat" as const, guide: "Kai speaks of the harbour's old wards.", cast: [KAI] };
  const prompts: Record<string, string> = {
    scene: text(
      beatMessages({
        ...input,
        chapter: { kind: "main", number: 2, title: "Rain", lead: KAI, foil: MIR, nodes: [node] },
        node,
        storySoFar: [],
        memory: "",
      }),
    ),
    chapterPlan: text(chapterPlanMessages({ ...input, number: 2, lead: KAI, memory: "" })),
    note: text(
      noteMessages({
        world,
        player,
        unit: kai,
        liState: state.lis[KAI]!,
        today: { weekday: "Wednesday", hour: 9, special: [] },
        recalled: "",
        offscreen: "",
        recent: [],
        curt: false,
      }),
    ),
    chat: text(
      chatReplyMessages({
        world,
        player,
        unit: kai,
        liState: state.lis[KAI]!,
        tail: [{ id: "m-1", who: "player", text: "Are you awake?", at }],
        memories: [],
        story: "",
        offscreen: "",
      }),
    ),
    banner: text(bannerPlanMessages({ kind: "memories", ...input, featured: kai, earlierTitles: [], memory: "" })),
    bible: text(bibleMessages({ world, player, member: { unit: kai }, others: [] })),
  };
  for (const [kind, prompt] of Object.entries(prompts)) {
    for (const rule of [KNOWS, CARD, UNTIL, CANON]) assert.ok(prompt.includes(rule), `${kind}: ${rule}`);
  }
});

test("a love interest may be genuinely evil, a story may have real villains, and a moral code may be none (#2054)", () => {
  const input = inputs();
  const { world, units, player } = input;
  const kai = units.find((unit) => unit.id === KAI)!;
  const node = { i: 0, kind: "beat" as const, guide: "Kai speaks of the harbour's old wards.", cast: [KAI] };
  const EVIL =
    "- A love interest may be genuinely evil if their source and the story's Darkness support it; do not invent darkness or a redemption arc for an otherwise kind character.";
  const bibleText = text(bibleMessages({ world, player, member: { unit: kai }, others: [] }));
  const prompts: Record<string, string> = {
    bible: bibleText,
    scene: text(
      beatMessages({
        ...input,
        chapter: { kind: "main", number: 2, title: "Rain", lead: KAI, foil: MIR, nodes: [node] },
        node,
        storySoFar: [],
        memory: "",
      }),
    ),
    chapterPlan: text(chapterPlanMessages({ ...input, number: 2, lead: KAI, memory: "" })),
  };
  assert.ok(bibleText.includes(EVIL));
  for (const kind of ["scene", "chapterPlan"]) {
    assert.match(
      prompts[kind]!,
      /A love interest may be genuinely evil, as dark as the story's Darkness allows; affection alone does not change their nature/u,
    );
  }
  const plan = text(worldPlanMessages({ world, player, cast: units.map((unit) => ({ unit })) }));
  assert.ok(!/nobody is simply a villain/u.test(plan), "the world plan may have real villains");
  assert.ok(
    bibleText.includes(
      "- moralCode: the code they live by, true to who they are: firm for a good person, far looser for a bad one, or none at all. redLines: what that code forbids them, if anything ([] when nothing does).",
    ),
  );
  assert.ok(!/from their own integrity/u.test(bibleText));
  // The shared rule the bible also receives must not ask for red lines a love interest without a code does not have.
  assert.ok(bibleText.includes("the love interest keeps whatever red lines they have."));
  assert.ok(!bibleText.includes("the love interest keeps their red lines"));
  // The mask may hide a monster, and the bible keeps the card's darkness as dark as the story's Darkness allows. The
  // scene card shows darkness at every stage, so it holds what they are, never a secret's events (CodeRabbit on #2055).
  assert.ok(
    bibleText.includes("mask.presents: the face they show, which may hide something kinder or something worse;"),
  );
  assert.ok(
    bibleText.includes(
      "darkness.kinds: the kinds of darkness in them, as dark as the card or archetype makes them within this story's Darkness, never softened: what they are (cruelty, a hunger for control), never a secret's events, which belong in secrets.",
    ),
  );
  // Love alone does not make a monster good, but they may grow into a better partner as affection grows.
  const LOVE =
    "Falling for the protagonist does not make a monster good or secretly kind at once; as affection grows and they come to know the protagonist, they may become a better partner to them, in their own way.";
  assert.ok(bibleText.includes(LOVE));
  for (const kind of ["scene", "chapterPlan"])
    assert.match(prompts[kind]!, /affection alone does not change their nature/u);
  // Every planner reads the monster as a monster, not a human inside one.
  assert.ok(prompts.chapterPlan!.includes("each is a human, even if a monster,"));
  for (const prompt of Object.values(prompts)) assert.ok(!prompt.includes("even if inside a monster"));
});

test("the world plan names an existing world as it is; the Surprise me premise stays original", () => {
  const { world, units, player } = inputs();
  const plan = text(worldPlanMessages({ world, player, cast: units.map((unit) => ({ unit })) }));
  assert.match(
    plan,
    /- setting: [^\n]*When the premise or a love interest's card sets the story in an existing world from a game, book, film or show \(such as Teyvat from Genshin Impact\), the setting is that world, named as it is, with its canon intact; only this story's situation is new\./,
  );
  assert.match(
    plan,
    /- In an existing world, the mystery, the pieces and the web fit its canon: [^\n]*never contradict it\./,
  );
  // 0.38.2 (the maintainer's ask): the truth a story is built on makes sense once told, in its field, not a new rule.
  assert.match(
    plan,
    /mystery\.truth: the full hidden answer, 2 to 4 sentences, in plain cause and effect that makes sense once told\./,
  );
  // The premise writer keeps real people out, and no longer bans existing media (the maintainer's, 2026-11-08).
  const premise = text(premiseMessages("English"));
  assert.match(premise, /- No real people\./);
  assert.ok(!/existing books, films, games/.test(premise), "existing media is no longer banned");
  assert.ok(!premise.includes(CANON));
});

test("P5 gives other characters, major ones too, real parts and nodes without a love interest; P5, P10 and P11 let the protagonist rest", () => {
  const input = inputs();
  const arc = { ...input, li: KAI, memory: "" };
  const chapter = text(chapterPlanMessages({ ...input, number: 2, lead: KAI, memory: "" }));
  const route = text(routePlanMessages({ ...arc, stage: 2 }));
  const repair = text(
    repairPlanMessages({ ...arc, grievance: { id: "g1", text: "The lamp was left dark.", by: "li" } }),
  );
  assert.ok(chapter.includes(OTHERS) && chapter.includes(ALONE), "a main chapter");
  assert.ok(chapter.includes(MAJOR), "a main chapter introduces major characters");
  for (const [kind, prompt] of Object.entries({ chapter, route, repair })) {
    assert.ok(prompt.includes(TIME), `${kind} lets time pass`);
    assert.match(prompt, /give a node, or part of one, to rest: settling down, sleep, waking up\./, kind);
  }
  // A route or repair chapter is that love interest's own: they stay in every node.
  for (const [kind, prompt] of Object.entries({ route, repair })) {
    assert.ok(!prompt.includes(ALONE), `${kind} never plans a node without its love interest`);
    assert.match(prompt, /Kai is in every node/, kind);
  }
});

test("every scene writer asks the protagonist to sit with what matters to them, in thought", () => {
  const input = inputs();
  const THOUGHTS =
    /The protagonist may think freely\. They are a person, not a camera: when something that matters to them happens \(a first kiss, sex, a quarrel, a secret learned\)[^\n]*with their persona's doubts, insecurities and hopes showing through\./;
  const node = { i: 0, kind: "beat" as const, guide: "The morning after.", cast: [KAI] };
  const fight = { i: 0, kind: "confrontation" as const, guide: "It comes out.", cast: [KAI] };
  const close = { ...fight, kind: "closer" as const };
  const chapter = (nodes: Array<typeof node | typeof fight | typeof close>) =>
    ({ kind: "main", number: 2, title: "Rain", lead: KAI, foil: MIR, nodes }) as const;
  const prompts = {
    scene: beatMessages({ ...input, chapter: chapter([node]), node, storySoFar: [], memory: "" }),
    confrontation: confrontationMessages({
      ...input,
      chapter: chapter([fight]),
      node: fight,
      storySoFar: [],
      memory: "",
      li: KAI,
    }),
    closer: closerMessages({ ...input, chapter: chapter([close]), node: close, storySoFar: [], memory: "", li: KAI }),
  };
  // In each writer's own instructions, after the story context they share (#2066).
  for (const [kind, messages] of Object.entries(prompts)) assert.match(messages[1]!.content, THOUGHTS, kind);
});

test("a slow burn through stage 4, a confession when earned in stage 5, and in stage 6 if not yet (#1960, 0.7.5)", () => {
  const kai = { name: "Kai" };
  const at = (stage: number) => betweenYou(kai, { ...defaultLiState(), stage });
  const SLOW = /Slow burn: Kai does not confess what they feel for the protagonist, and neither does the protagonist/;
  // Desire is not feeling: the burn holds back the words, never what the content contract allows.
  const DESIRE = /Desire is not feeling: they may still act on desire, out of lust or to get what they want/;
  // It holds back love, not attraction (2026-11-10): flirting and wanting them out loud are open, a kiss waits for stage 5.
  const ATTRACTION =
    /holds back love, not attraction: Kai may flirt, tease, and say outright that they find the protagonist attractive/;
  const KISS_LATER = /A kiss given out of feeling waits for stage 5\./;
  const MAY =
    /The slow burn may break: Kai may kiss the protagonist, and when a scene has earned it, Kai may confess what they feel/;
  for (const stage of [1, 2, 3, 4]) {
    assert.match(at(stage), SLOW, `stage ${stage}`);
    assert.match(at(stage), ATTRACTION, `stage ${stage}`);
    assert.match(at(stage), KISS_LATER, `stage ${stage}`);
    assert.match(at(stage), DESIRE, `stage ${stage}`);
    assert.doesNotMatch(at(stage), MAY);
  }
  assert.match(at(5), MAY);
  assert.doesNotMatch(at(5), SLOW);
  assert.doesNotMatch(at(5), KISS_LATER);
  // The affection level the player sees reaches the prompt, read from the points as the client shows it.
  assert.match(at(1), /Affection level 1 of 20: how drawn Kai is to the protagonist\./);
  assert.match(
    betweenYou(kai, { ...defaultLiState(), points: levelFloor(9) }),
    /Affection level 9 of 20: how drawn Kai is to the protagonist\. The higher it is, the more it shows/,
  );
  assert.match(betweenYou(kai, { ...defaultLiState(), points: 1_000_000 }), /Affection level 10 of 20/);
  // Stage 6: if not said yet, it must be; Ease off can end the finale before the words, so it never claims they were.
  assert.match(
    at(6),
    /If the story has not yet shown Kai saying what they feel, Kai says it in words at the first moment/,
  );
  assert.doesNotMatch(at(6), SLOW);
  assert.doesNotMatch(at(6), /has been said/);
  assert.match(
    stageGoal(6, "Kai"),
    /Kai chooses the protagonist and, if they never have, says in words what they feel/,
  );
  // Every prompt about a love interest carries it beside their card: a scene, the planner, a Home note.
  const input = inputs();
  const node = { i: 0, kind: "beat" as const, guide: "Late in the lamp room.", cast: [KAI] };
  const chapter = { kind: "main" as const, number: 2, title: "Rain", lead: KAI, foil: MIR, nodes: [node] };
  const scene = beatMessages({ ...input, chapter, node, storySoFar: [], memory: "" });
  assert.match(text(scene), SLOW);
  assert.match(text(chapterPlanMessages({ ...input, number: 2, lead: KAI, memory: "" })), SLOW);
});

test("the story describes a love interest from their current Image appearance and the look the scene dresses them in (#1965, #2509)", () => {
  const input = inputs();
  const kai = input.units.find((unit) => unit.id === KAI)!;
  // The bible's look says one mask; the player fixed it in Image appearance. A Wardrobe look is worn.
  kai.bible = { ...kai.bible!, look: { ...kai.bible!.look, identityLine: "OLD-MASK: a plain white mask" } };
  kai.identityLine = "NEW-MASK: a crow-beaked half mask over the eyes, cyan hair";
  kai.outfits = [
    { id: "his-wardrobe-0-a1", name: "Harbour Night", outfitLine: "WORN: navy greatcoat", url: "/x.png", at },
  ];
  kai.wornOutfit = "his-wardrobe-0-a1";
  const node = { i: 0, kind: "beat" as const, guide: "Kai turns to face you.", cast: [KAI] };
  const chapter = { kind: "main" as const, number: 2, title: "Rain", lead: KAI, foil: MIR, nodes: [node] };
  // The scene writer is handed him dressed in the scene's look (S/story/scene-looks.ts dressed), here the worn one.
  const scene = text(beatMessages({ ...input, chapter, node, storySoFar: [], memory: "" }));
  const plan = text(chapterPlanMessages({ ...input, number: 2, lead: KAI, memory: "" }));
  for (const [kind, prompt] of Object.entries({ scene, plan })) {
    assert.match(
      prompt,
      /How Kai looks now \(English image tags; describe them from this[^)]*\): NEW-MASK: a crow-beaked/,
      kind,
    );
    assert.doesNotMatch(prompt, /OLD-MASK/, `${kind}: the bible's old look never reaches the story`);
  }
  assert.match(scene, /NEW-MASK[^\n]*; wearing WORN: navy greatcoat\./);
  // #2509: the planners see his everyday look, his own route's (bibleBlock) and another's (othersBlock) alike; what he
  // wears at home never reaches them.
  const others = text(routePlanMessages({ ...input, li: MIR, memory: "", stage: 2 }));
  for (const [kind, prompt] of Object.entries({ plan, others })) {
    assert.match(prompt, new RegExp(`NEW-MASK[^\\n]*; wearing ${kai.bible!.look.outfitLine}\\.`), kind);
    assert.doesNotMatch(prompt, /WORN/, kind);
  }
  // With no edit, the bible's look is used, in their everyday clothes.
  const plain = { ...kai, identityLine: "", outfitLine: "", wornOutfit: undefined };
  assert.equal(
    appearanceLine(plain),
    `How Kai looks now (English image tags; describe them from this, in the story's language, whenever their looks come up): OLD-MASK: a plain white mask; wearing ${plain.bible!.look.outfitLine}.`,
  );
});

test("a scene knows what the protagonist wears in it, as it does a love interest, without their appearance twice (#2509)", () => {
  const input = inputs();
  // The persona's Appearance rides in its story fields; the image identity line is that same text.
  const appearance = "PERSONA-LOOK: short black hair, freckles";
  input.player = {
    ...input.player,
    about: `A lantern-keeper's apprentice.\nAppearance: ${appearance}`,
    look: { identityLine: appearance, outfitLine: "EVERYDAY: grey apprentice smock" },
    outfits: [{ id: "my-wardrobe-0-a1", name: "Festival Night", outfitLine: "WORN: red qipao", url: "/x.png", at }],
    wornOutfit: "my-wardrobe-0-a1",
  };
  const node = { i: 0, kind: "beat" as const, guide: "Kai turns to face you.", cast: [KAI] };
  const chapter = { kind: "main" as const, number: 2, title: "Rain", lead: KAI, foil: MIR, nodes: [node] };
  const prompts = () => ({
    scene: text(beatMessages({ ...input, chapter, node, storySoFar: [], memory: "" })),
    plan: text(chapterPlanMessages({ ...input, number: 2, lead: KAI, memory: "" })),
  });
  const count = (prompt: string, part: string) => prompt.split(part).length - 1;
  // The scene writer is handed her dressed in the scene's look; it goes after the cached story context, which a scene
  // that changes her look must not change, so the plan (sharing that context) has none.
  let { scene, plan } = prompts();
  assert.match(
    scene,
    /\nWHAT THEY WEAR\nHow Ines looks now \(English image tags; describe them from this[^)]*\): wearing WORN: red qipao\.\n/,
  );
  assert.doesNotMatch(scene, /EVERYDAY/, "the look she wears replaces the everyday outfit");
  assert.doesNotMatch(plan, /How Ines looks now|WORN|EVERYDAY/, "the plan never gets her look");
  for (const [kind, prompt] of Object.entries({ scene, plan })) {
    assert.equal(count(prompt, appearance), 1, `${kind}: the persona's appearance is sent once`);
  }
  const cached = (prompt: ReturnType<typeof beatMessages>) => prompt[0]!.content;
  assert.equal(
    cached(beatMessages({ ...input, chapter, node, storySoFar: [], memory: "" })),
    cached(
      beatMessages({
        ...input,
        player: { ...input.player, wornOutfit: undefined },
        chapter,
        node,
        storySoFar: [],
        memory: "",
      }),
    ),
    "her look never changes the cached story context",
  );
  // In their base look, the everyday outfit.
  input.player = { ...input.player, wornOutfit: undefined };
  ({ scene, plan } = prompts());
  assert.match(scene, /\nHow Ines looks now \([^)]*\): wearing EVERYDAY: grey apprentice smock\.\n/);
  assert.equal(count(scene, appearance), 1, "the persona's appearance is sent once");
  // P19 is about the look itself: it is named once, as THE LOOK.
  input.player = { ...input.player, wornOutfit: "my-wardrobe-0-a1" };
  const kai = input.units.find((unit) => unit.id === KAI)!;
  const look = { name: "Festival Night", outfitLine: "WORN: red qipao" };
  const noticed = text(noticedMessages({ ...input, unit: kai, look }));
  assert.equal(count(noticed, "WORN: red qipao"), 1, "P19 names the look once");
  assert.doesNotMatch(noticed, /How Ines looks now/);
});

// What every prompt but the planners and the world plan sent on staging (e01922d19), for build() below with the premise:
// sha256 of the messages as JSON. A change to one of them is a change to a prompt the world limits keep as it was; a
// release that changes one on purpose (0.8.7 moves the date plan's WHAT THEY WEAR into protagonistBlock) retakes it.
// 0.18.1: the canon writing rule now names an existing world's characters, so these prompts' bytes moved.
// 2026-11-10: betweenYou's slow burn holds back love, not attraction, and carries the affection level, so every prompt
// with a love interest's card moved (the bible, which has none, did not).
// 2026-11-11: a chapter's last scene hands an open decision to the player, and no scene assumes a choice never made.
// 0.23.0: betweenYou's affection line reads "of 20" (the bond ranks), so every prompt with a love interest's card moved
// again; the bible has no card and kept its bytes.
// 0.33.3: the writing rules add the maintainer's lines on narration, spoken dialogue and echoing, so every prompt
// that carries them moved.
// 0.36.3: the writing rules no longer ask for what the protagonist feels in their body, so every prompt that carries
// them moved.
// 0.36.4 (#2384): the writing rules drop the dialogue rule (fragments, dodged questions), and scenes, Confrontations
// and Closers ask for spoken lines in its place, so every prompt that carries them moved.
// 0.36.9: the writing rules ask not to fall into patterns, so every prompt that carries them moved.
// 0.38.2: the writing rules, the spoken-line rule and the pacing line are reworded for plainer speech, narration and
// plot, so every prompt that carries them moved.
// 0.38.3 (#2425): P12's composure line gives each stance its situation, and its disclosure field loses its example.
// 2026-11-23: the story context names the central mystery, and the affection line asks for tension, then smaller
// intimate scenes past level 10, so every prompt with a love interest's card moved (the bible, which has none, did not).
// 2026-11-23 (dialogue): spoken lines run like real conversation, narration goes in whole sentences in order, the
// protagonist may be silly or wrong, faces contradict words only now and then, and the built-in sentence patterns are
// banned in narration only, so every prompt with them moved.
// 2026-11-27 (#2513): whole sentences are narration's alone, speech is said on the spot, two stiff patterns are banned
// everywhere and flourishes of speech join the tells, so every prompt with the writing rules or the spoken-line rule moved.
// 2026-11-28 (#2521): the writing rules' voice line is the maintainer's paragraph on distinct, natural voices, and the
// spoken-line rule loses the clause it covers, so every prompt with the writing rules or the spoken-line rule moved. The bible's voice
// field also asks for small tics and samples said on the spot.
// 2026-11-29 (0.49.4): the voice line is back to how people's lives make them speak, with a sentence on clever people,
// and the spoken-line rule gets its clause back, so the same prompts moved again.
// 0.50.0: the scene writers write no cg brief (a key image's prompt is written from the scene): the cg line and shape
// lose it and the language line asks for "tags in English" only, so the scenes, the confrontation and the closer moved.
// 2026-12-02 (0.54.2, #2577): the bible asks for no sample lines (its shape and its voice field lose them), so the
// bible moved, and the date plan's full bible lost its empty `samples`, so the date plan moved; nothing else did.
// 2026-12-05 (0.58.3, #2629): the writing rules say an open grievance shows in how its holder treats the other, the
// scenes' choice effects ask for options that can hurt a love interest, and the confrontation's walkout and the
// closer's shut say the hurt lasts until it is mended, so every prompt here moved.
// Narrative lab: iteration 2 adds the original premise to main scene context; other prompt families remain unchanged.
const STAGING_OTHERS: Record<string, string> = {
  scene: "b6e1db1eb0daaba7",
  callScene: "6a18afbe3536b981",
  confrontation: "98d4dcb630d8126e",
  closer: "676112ffee0c2bd9",
  // Iteration 4: the bible receives the premise and preserves canon without requiring trauma or deceit.
  bible: "d3e48621503e63d8",
  // #2156: P17's one exception to "no meeting the story must keep", his invitation to clear the air.
  // 0.20.2: P17 is cached: the same words, its user part split before the thread now, so both digests moved.
  // 2026-11-14 (0.29.0): P17's HARD RULES gained the no-echo line and the plain-texting line, so both moved again.
  // 0.36.8 (#2394): P17's HARD RULES gained the chat-habits line (capitals, emoji and so on), so both moved again.
  // 0.39.0 (#2424): P17 gained the hurt field (beside "messages"), its no-story-effect line names the hurt, and its one
  // exception names his date invitations too, so both moved again.
  // 2026-11-27 (#2504): P17 in his own thread gained the [note: …] line (and [selfie: …] with scene art), so both moved
  // again.
  chat: "125556d02f592b99",
  daily: "d64877b8644d5999",
  // 2026-11-30 (0.52.0): P16 lost its rule against mentioning the protagonist being away, its only change.
  note: "43cb7a76f9b97c23",
  // Retaken 2026-11-05 when the outfit and world fixes shipped together in 0.8.7: the date plan lost its WHAT THEY
  // WEAR block (now in protagonistBlock), its only change from staging; it still never reads the premise (above).
  datePlan: "44159154e3f2cfa0",
};

test("the main story reads the premise as setup; other planners keep their world-only premise", () => {
  // Keep the earlier world-drift regression and the narrow boundary for side stories, while grounding the main story
  // in the player's original premise. An intended event is not canon until played.
  const base = inputs();
  const PREMISE =
    "PREMISE-MARK: a glass tower in a modern city, where a night-shift analyst finds a file that should not exist.";
  const SETTING = "SETTING-MARK: a modern city of glass towers, late trains and phones that never sleep.";
  // The side-story planners still read the premise for the world alone.
  const MAIN = `The player's original premise: ${PREMISE}\nThe premise is the primary authority for the story’s roles, goals and intended situation; generated setting and plans serve it. Played events and choices determine what has actually happened; future events and private facts remain subject to the scene's plan and characters' knowledge.`;
  const LINE = `The player's premise, read only for its genre, era and technology, which the story keeps: ${PREMISE}`;
  const EXTRA = `The player's premise, read only for its genre, era and technology, which an extra story keeps unless its kind is au (an au imagines another world on purpose): ${PREMISE}`;
  const build = (premise: string) => {
    const world = { ...base.world, premise, setting: SETTING };
    const input = { ...base, world };
    const { units, player, state } = input;
    const kai = units.find((unit) => unit.id === KAI)!;
    const scene = (node: ChapterNode) =>
      beatMessages({
        ...input,
        chapter: { kind: "main", number: 2, title: "Rain", lead: KAI, foil: MIR, nodes: [node] },
        node,
        storySoFar: [],
        memory: "",
      });
    const node = (kind: ChapterNode["kind"]) =>
      ({ i: 0, kind, guide: "Kai waits by the window.", cast: [KAI], cg: true }) as ChapterNode;
    const climax = (kind: "confrontation" | "closer") => ({
      ...input,
      chapter: { kind: "main" as const, number: 2, title: "Rain", lead: KAI, foil: MIR, nodes: [node(kind)] },
      node: node(kind),
      storySoFar: [],
      memory: "",
      li: KAI,
    });
    const chat = (first: boolean) =>
      chatReplyMessages({
        world,
        player,
        unit: kai,
        liState: state.lis[KAI]!,
        tail: first ? [] : [{ id: "m-1", who: "player", text: "Are you awake?", at }],
        memories: [],
        story: "",
        first,
      });
    const arc = { ...input, li: KAI, memory: "" };
    return {
      planners: {
        arcPlan: arcPlanMessages({ ...input, memory: "", previous: [], chapters: [], number: 1, from: 1 }),
        chapterPlan: chapterPlanMessages({ ...input, number: 2, lead: KAI, memory: "" }),
        routePlan: routePlanMessages({ ...arc, stage: 2 }),
        repairPlan: repairPlanMessages({ ...arc, grievance: { id: "g1", text: "The lamp was left dark.", by: "li" } }),
        characterStoryPlan: storyPlanMessages({
          ...input,
          unit: kai,
          item: { title: "Rain", premise: "A quiet night." },
          memory: "",
        }),
        extraStoryPlan: prestigePlanMessages({ ...input, unit: kai, n: 1, earlier: [], memory: "" }),
      },
      others: {
        scene: scene(node("beat")),
        callScene: scene({ ...node("moment"), moment: "call" }),
        confrontation: confrontationMessages(climax("confrontation")),
        closer: closerMessages(climax("closer")),
        bible: bibleMessages({ world, player, member: { unit: kai }, others: [] }),
        chat: chat(false),
        daily: chat(true),
        note: noteMessages({
          world,
          player,
          unit: kai,
          liState: state.lis[KAI]!,
          today: { weekday: "Wednesday", hour: 9, special: [] },
          recalled: "",
          offscreen: "",
          recent: [],
          curt: false,
        }),
        datePlan: datePlanMessages({ ...input, unit: kai, place: "observatory", makeItRight: null, memory: "" }),
      },
      worldPlan: worldPlanMessages({ world, player, cast: units.map((unit) => ({ unit })) }),
    };
  };
  const withPremise = build(PREMISE);
  const without = build("");

  // Every planner gets the premise once; main chapters use the broader grounding, other story types retain their original scope.
  for (const [kind, messages] of Object.entries(withPremise.planners)) {
    const prompt = text(messages);
    const line = kind === "arcPlan" || kind === "chapterPlan" ? MAIN : kind === "extraStoryPlan" ? EXTRA : LINE;
    assert.equal(prompt.split(line).length - 1, 1, `${kind} reads the premise once`);
    assert.equal(prompt.split(PREMISE).length - 1, 1, `${kind}: in that line alone`);
    assert.ok(prompt.includes(SETTING), `${kind} keeps the setting`);
    const bare = text(without.planners[kind as keyof typeof withPremise.planners]);
    // P10 and P11 open their own part with the line; the main story puts it in WORLD.
    const own = kind === "routePlan" || kind === "repairPlan";
    const added = `${line}\n`;
    assert.equal(prompt.replace(added, ""), bare, `${kind}: only the line is new`);
    if (own) assert.ok(messages.at(-1)!.content.startsWith(added), `${kind}: its own part opens with it`);
    else assert.ok(prompt.includes(`WORLD\n${SETTING}\n${line}\n`), `${kind}: after the setting`);
  }
  // The extra story still offers its au, and P21 and the extra story plan a call as P5, P10 and P11 do.
  assert.ok(text(withPremise.planners.extraStoryPlan).includes("- au: a mini alternate universe they imagine"));
  for (const kind of ["characterStoryPlan", "extraStoryPlan"] as const) {
    const prompt = text(withPremise.planners[kind]);
    assert.ok(prompt.includes("call (a call from afar, only voices)"), kind);
    assert.ok(!prompt.includes("a phone call"), kind);
  }
  // P5's story context is the scenes' cached prefix, including the original premise.
  const [context] = withPremise.planners.chapterPlan;
  assert.equal(context!.content, withPremise.others.scene[0]!.content, "P5 and the scene share the story context");
  assert.ok(context!.content.includes(MAIN), "the shared story context carries the original premise");
  assert.deepEqual(
    build(PREMISE).planners.chapterPlan,
    withPremise.planners.chapterPlan,
    "the same bytes on every call",
  );

  // The main scene, call, confrontation and closer share the premise. Other prompt families remain unchanged.
  for (const [kind, messages] of Object.entries(withPremise.others)) {
    const bare = without.others[kind as keyof typeof withPremise.others];
    if (["scene", "callScene", "confrontation", "closer"].includes(kind)) {
      assert.equal(text(messages).split(PREMISE).length - 1, 1, `${kind} reads the premise once`);
      assert.ok(messages[0]!.content.includes(MAIN), `${kind}: shared context`);
      assert.equal(text(messages).replace(`${MAIN}\n`, ""), text(bare), `${kind}: only the premise changes`);
    } else if (kind === "bible") {
      const added = `Original premise: ${PREMISE}\n`;
      assert.ok(text(messages).includes(added), "the character bible also reads the original premise");
      assert.equal(text(messages).replace(added, ""), text(bare));
    } else {
      assert.ok(!text(messages).includes("PREMISE-MARK"), `${kind} never reads the premise`);
      assert.deepEqual(messages, bare, `${kind} is unchanged`);
    }
  }
  const digest = (messages: unknown) =>
    createHash("sha256").update(JSON.stringify(messages)).digest("hex").slice(0, 16);
  assert.deepEqual(
    Object.fromEntries(Object.entries(withPremise.others).map(([kind, messages]) => [kind, digest(messages)])),
    STAGING_OTHERS,
    "prompt snapshots change only on purpose",
  );

  // The world plan keeps the premise's era and technology, and an existing world its canon.
  const plan = text(withPremise.worldPlan);
  assert.ok(
    plan.includes(
      "- setting: 2 to 4 sentences: the world and where in it the story starts, its era and technology level as the premise sets them, its relevant institutions and everyday life.",
    ),
  );
  assert.ok(
    plan.includes(
      "- Keep the premise's genre, era and technology: never move the story to another period, and never add a technology or aesthetic its world does not have (in an existing world, its canon decides).",
    ),
  );

  assert.ok(
    plan.includes(
      "Include the protagonist's role, immediate purpose and relevant unfamiliar world terms from the premise.",
    ),
  );

  // The outfit and place tag specs name no era: the bible's look, the scene's and the climaxes' place tags and the
  // place image framing stay as they were on staging.
  assert.ok(
    text(withPremise.others.bible).includes(
      "- look: English only, visual-only comma-separated tags. identityLine: face, hair, eyes, build, skin, marks, with adult features. outfitLine: their everyday clothing in this world. presentation: how to draw them, man, woman or person.",
    ),
  );
  assert.ok(
    text(withPremise.others.scene).includes(
      'tags: the same place as 4-8 short comma-separated English tags for an image model, with "no humans". place on a segment:',
    ),
  );
  for (const kind of ["confrontation", "closer"] as const) {
    assert.ok(
      text(withPremise.others[kind]).includes(
        '); tags: 4-8 short comma-separated English tags for an image model, with "no humans".',
      ),
      kind,
    );
  }
  assert.equal(PLACE_FRAMING, "scenery, no humans, wide establishing shot, detailed background, atmospheric lighting");

  // No prompt, and nothing the server ships, names a period aesthetic; the premise box's example names none either.
  const every = [
    ...Object.values(withPremise.planners),
    ...Object.values(withPremise.others),
    withPremise.worldPlan,
    premiseMessages("English"),
  ].map(text);
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const server = readFileSync(join(root, "packages/otome-forge/server.mjs"), "utf8");
  for (const prompt of [...every, server]) assert.doesNotMatch(prompt, /steampunk|clockwork/iu);
  const en = JSON.parse(
    readFileSync(
      join(root, "packages/otome-forge/src/engine/packages/client/src/features/otome-forge/locales/en.json"),
      "utf8",
    ),
  ) as Record<string, string>;
  assert.ok(en["ui.otomeForge.setup.premisePlaceholder"], "the placeholder is still there");
  assert.doesNotMatch(en["ui.otomeForge.setup.premisePlaceholder"]!, /clockwork/iu);
  assert.doesNotMatch(readFileSync(join(root, "packages/otome-forge/client.js"), "utf8"), /clockwork/iu);
});

test("narrative lab iteration 4: the world and bible prompts establish the situation without playing the first encounter", () => {
  const { world, units, player } = inputs();
  const premise = "Ines just moved to town and is meeting two siblings for the first time.";
  const setup = { ...world, premise, mysteryEnabled: false };
  const cast = units.map((unit) => ({
    unit: { ...unit, cardId: "card-" + unit.id },
    canon: {
      description: "Two siblings, never met Ines.",
      personality: "Openly affectionate.",
      backstory: "Grew up together.",
      appearance: "Adult.",
    },
  }));
  const plan = text(worldPlanMessages({ world: setup, player, cast }));
  assert.match(plan, /starting location and immediate objective, just before the first meaningful encounter/);
  assert.match(plan, /Do not write dialogue, introductions, invitations, relationship developments/);
  assert.match(plan, /avoid inventing institutional procedures, metrics or obligations/);
  assert.match(plan, /Preserve existing ties from cards and lore/);
  assert.match(plan, /have not met unless their prior acquaintance is established/);
  assert.ok(plan.includes(premise));
  assert.ok(plan.includes("Two siblings, never met Ines."));

  const bibleText = text(bibleMessages({ world: setup, player, member: cast[0]!, others: cast.slice(1) }));
  assert.ok(bibleText.includes("Original premise: " + premise));
  assert.match(bibleText, /do not invent trauma, tragedy or deception/);
  assert.match(bibleText, /may also be completely sincere/);
  assert.match(bibleText, /No one needs to deliberately conceal them/);
  assert.match(bibleText, /at least one secret has revealAt.stage 4/i);
  assert.match(bibleText, /Future arc seeds are possibilities, not memories/);
  assert.match(bibleText, /use the established history and stance/);
  assert.doesNotMatch(bibleText, /Before stage 4, tenderness costs|taming them is the point/);
  const mystery = text(
    bibleMessages({ world: { ...setup, mysteryEnabled: true }, player, member: cast[0]!, others: cast.slice(1) }),
  );
  assert.match(mystery, /one of them carries the piece of the mystery they hold/);
});
