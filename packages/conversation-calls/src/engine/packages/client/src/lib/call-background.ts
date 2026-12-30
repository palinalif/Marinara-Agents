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
  const descriptions = cards.flatMap((card) => {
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
    const name = typeof fields.name === "string" ? fields.name.trim().slice(0, 120) : "Character";
    const scene = ["scenario", "description", "backstory"].flatMap((key) => {
      const value = fields[key];
      return typeof value === "string" && value.trim() ? [value.trim().slice(0, 1600)] : [];
    });
    return [`${name}: ${scene.join("\n")}`];
  });
  if (!descriptions.length) return null;
  return (
    "An empty, atmospheric wide environment for a voice call backdrop, inspired by the following character's setting, story and lifestyle. No people, faces, character portraits, lettering or interface. Focus on the place, lighting and objects, not the character.\n\n" +
    descriptions.join("\n\n").slice(0, 6000)
  );
}
