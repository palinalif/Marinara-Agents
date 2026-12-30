export type CallAvatarStatus = "loading" | "ready" | "unavailable";

/** Do not generate video while an explicitly selected avatar is mounting. Missing/failed models keep the old fallback. */
export function resolveCallAvatarPresence(
  enabled: boolean,
  hostAvailable: boolean,
  status: CallAvatarStatus,
  videoEnabled: boolean,
): "avatar" | "loading" | "video" | "still" {
  if (enabled && hostAvailable) {
    if (status === "ready") return "avatar";
    if (status === "loading") return "loading";
  }
  return videoEnabled ? "video" : "still";
}
