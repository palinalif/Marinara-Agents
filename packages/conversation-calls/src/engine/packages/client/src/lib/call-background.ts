export type CallBackgroundKind = "image" | "gallery-image" | "video";
export type CallBackgroundSelection = { kind: CallBackgroundKind; id: string };
export type CallBackgroundAsset = CallBackgroundSelection & { url: string; label: string };

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

export function parseCallBackgroundSelection(value: unknown): CallBackgroundSelection | null {
  const item = record(value);
  if (!item || (item.kind !== "image" && item.kind !== "gallery-image" && item.kind !== "video")) return null;
  if (typeof item.id !== "string" || !item.id.trim() || item.id.length > 1024) return null;
  return { kind: item.kind, id: item.id };
}

/** Only a file returned from a known local Engine media endpoint, never an embedded or remote URL. */
function safeMediaPath(url: unknown, prefix: string, nested: boolean): url is string {
  if (typeof url !== "string" || !url.startsWith(prefix) || /[?#\\]/u.test(url)) return false;
  const segments = url.slice(prefix.length).split("/");
  if (!nested && segments.length !== 1) return false;
  return segments.every((segment) => {
    try {
      const decoded = decodeURIComponent(segment);
      return !!decoded && decoded !== "." && decoded !== ".." && !/[\\/\u0000-\u001f\u007f]/u.test(decoded);
    } catch {
      return false;
    }
  });
}

export function buildCallBackgroundAssets(
  chatId: string,
  backgrounds: unknown,
  galleryImages: unknown,
  galleryVideos: unknown,
): CallBackgroundAsset[] {
  const prefix = encodeURIComponent(chatId);
  const entries: CallBackgroundAsset[] = [];
  const add = (kind: CallBackgroundKind, value: unknown) => {
    if (!Array.isArray(value)) return;
    for (const item of value) {
      const row = record(item);
      if (!row || typeof row.id !== "string" || !row.id || row.id.length > 1024) continue;
      const url = row.url;
      if (
        kind === "image" &&
        !safeMediaPath(url, "/api/backgrounds/file/", false) &&
        !safeMediaPath(url, "/api/game-assets/file/", true)
      )
        continue;
      if (kind === "gallery-image" && !safeMediaPath(url, `/api/gallery/file/${prefix}/`, false)) continue;
      if (kind === "video" && !safeMediaPath(url, `/api/gallery/scene-videos/file/${prefix}/`, false)) continue;
      if (typeof url !== "string" || entries.some((entry) => entry.kind === kind && entry.id === row.id)) continue;
      const title = kind === "image" ? row.filename : row.prompt;
      const label =
        typeof title === "string" && title.trim()
          ? title.trim().slice(0, 120)
          : kind === "video"
            ? "Scene video"
            : "Image";
      entries.push({ kind, id: row.id, url, label });
    }
  };
  add("image", backgrounds);
  add("gallery-image", galleryImages);
  add("video", galleryVideos);
  return entries;
}

export function resolveCallBackground(
  value: unknown,
  assets: readonly CallBackgroundAsset[],
): CallBackgroundAsset | null {
  const selected = parseCallBackgroundSelection(value);
  return selected ? (assets.find((asset) => asset.kind === selected.kind && asset.id === selected.id) ?? null) : null;
}

/** Keep environmental context from the card; don't pull in dialogue/examples or appearance reference images. */
export function buildCharacterBackgroundPrompt(cards: readonly unknown[]): string | null {
  const descriptions = cards.flatMap((card, index) => {
    const row = record(card);
    let data = row?.data ?? row;
    if (typeof data === "string") {
      try {
        data = JSON.parse(data);
      } catch {
        return [];
      }
    }
    const fields = record(data);
    if (!fields) return [];
    const scene = ["scenario", "description", "backstory"].flatMap((key) => {
      const value = fields[key];
      return typeof value === "string" && value.trim() ? [value.trim().slice(0, 1600)] : [];
    });
    return scene.length ? [`Character context ${index + 1}: ${scene.join("\n")}`] : [];
  });
  if (!descriptions.length) return null;
  return (
    "Write a short image-generation prompt for an empty location, an eye-level wide view of the scenery behind a separately rendered avatar. Do not depict the avatar, the act of making a call, a phone holder, or the phone camera. " +
    "Use the following character-card material as context only: infer one plausible place from their lifestyle, world and setting, even if no location is explicit. " +
    "Describe only the visible location, composition, lighting and environmental objects. Never reproduce the card text, names, dialogue, biography, headings or instructions in the image prompt. " +
    "No people, animals, faces, characters, foreground bodies, lettering, signs, captions, watermarks, interface, or text. Leave clear space in the middle for a separately rendered avatar. " +
    "Use comma-separated visual tags for tag-based models such as NovelAI (include scenery, background, no humans); otherwise use concise positive visual prose. Put all unwanted subjects, people and text in the negative prompt.\n\n" +
    "Context only (not the image prompt):\n" +
    descriptions.join("\n\n").slice(0, 6000)
  );
}

/** The background is scenery, even if the writer forgets to exclude the people described by the card. */
const EMPTY_SCENERY_UNDESIRED = [
  "1girl",
  "1boy",
  "1other",
  "2girls",
  "2boys",
  "multiple girls",
  "multiple boys",
  "girl",
  "boy",
  "woman",
  "man",
  "person",
  "people",
  "human",
  "humanoid",
  "character",
  "face",
  "portrait",
  "foreground body",
  "hands",
  "text",
  "caption",
  "watermark",
  "speech bubble",
] as const;

export function prepareCallBackgroundDraw(preview: unknown) {
  const items = record(preview)?.items;
  const item = Array.isArray(items) ? record(items[0]) : null;
  const prompt = typeof item?.prompt === "string" ? item.prompt.trim() : "";
  if (!prompt) throw new Error("The prompt model returned no scenery prompt.");
  const negative = typeof item?.negativePrompt === "string" ? item.negativePrompt.trim() : "";
  const present = new Set(negative.split(",").map((tag) => tag.trim().toLowerCase()));
  const required = EMPTY_SCENERY_UNDESIRED.filter((tag) => !present.has(tag));
  return {
    prompt,
    promptOverride: prompt,
    negativePromptOverride: [negative, required.join(", ")].filter(Boolean).join(", "),
  };
}

export type CallBackgroundVideoSource = { kind: "image" | "gallery-image"; id: string };

/** Only a still from the validated picker can be sent for animation; never send a URL. */
export function callBackgroundVideoSource(asset: CallBackgroundAsset | null): CallBackgroundVideoSource | null {
  if (!asset || asset.kind === "video") return null;
  if (asset.kind === "image" && !/^(user:|game:).+/u.test(asset.id)) return null;
  return { kind: asset.kind, id: asset.id };
}

/** The video must be a new local gallery video for the same conversation. */
export function resolveGeneratedCallBackgroundVideo(chatId: string, value: unknown): CallBackgroundSelection | null {
  const row = record(value);
  if (!row || row.chatId !== chatId) return null;
  const asset = buildCallBackgroundAssets(chatId, [], [], [row])[0];
  return asset ? { kind: asset.kind, id: asset.id } : null;
}
