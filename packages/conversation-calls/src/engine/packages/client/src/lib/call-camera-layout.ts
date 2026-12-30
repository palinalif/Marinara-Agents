export type CallTileRole = "grid" | "focus" | "self";
export type CallAvatarFraming = "close" | "full";
type ParticipantKind = "user" | "character";
type ParticipantShape = { kind: ParticipantKind };

/** Only switch to PiP when a one-to-one call has actually connected. Groups keep the grid even as people join or leave. */
export function shouldFocusCallLayout(
  mobile: boolean,
  participants: readonly ParticipantShape[],
  visible: readonly ParticipantShape[],
): boolean {
  const isPair = (list: readonly ParticipantShape[]) =>
    list.length === 2 && list.some((p) => p.kind === "user") && list.some((p) => p.kind === "character");
  return mobile && isPair(participants) && isPair(visible);
}

export function callTileRole(focus: boolean, kind: ParticipantKind): CallTileRole {
  return !focus ? "grid" : kind === "user" ? "self" : "focus";
}

export function normalizeCallAvatarFraming(value: unknown): CallAvatarFraming {
  return value === "full" ? "full" : "close";
}

// The package lives alongside the Engine stylesheet. Keep these rules scoped to our call tiles, not ordinary VN stages.
// Iki and mesh avatars contain their full model, whereas VRM/MMD already implement camera framing and PNGtubers are
// often head-only art. Keep a full-model setting for cards whose 2D rig was already authored as a close portrait.
export const CALL_CAMERA_STYLES = `
[data-marinara-call-tile-role="focus"] {
  background-image: radial-gradient(ellipse at 48% 28%, color-mix(in srgb, var(--primary) 20%, var(--background)), var(--background) 78%);
}
[data-marinara-call-tile-role="self"] {
  box-shadow: 0 4px 18px #0006;
}
[data-marinara-call-camera="ready"] [data-marinara-call-subject] {
  animation: call-camera-subject-drift 12s ease-in-out infinite;
  transform-origin: 50% 38%;
}
[data-marinara-call-camera="ready"][data-marinara-call-framing="close"] [data-avatar-kind="iki"],
[data-marinara-call-camera="ready"][data-marinara-call-framing="close"] [data-avatar-kind="mesh-avatar"] {
  transform: scale(2.8);
  transform-origin: 50% 5%;
}
/* The Engine measures the canvas's layout box when mounting or resizing it. Render the entire zoomed model at
   the bigger resolution for a single mobile caller, then clip to the same view. Group tiles keep the cheaper scale.
   The negative inset is exactly (1 - 2.8) times the old 50% / 5% transform origin. The slot normally has inline inset:0. */
[data-marinara-call-tile-role="focus"][data-marinara-call-framing="close"] [data-avatar-kind="iki"],
[data-marinara-call-tile-role="focus"][data-marinara-call-framing="close"] [data-avatar-kind="mesh-avatar"] {
  inset: -9% auto auto -90% !important;
  width: 280%;
  height: 280%;
  transform: none;
}
[data-marinara-call-camera="ready"] [data-marinara-call-background]:not([data-marinara-call-background="video"]) {
  animation: call-camera-background-drift 12s ease-in-out infinite;
  transform-origin: center;
}
@keyframes call-camera-subject-drift {
  0%, 100% { transform: translate(0, 0) rotate(0deg); }
  25% { transform: translate(0.5%, -0.3%) rotate(0.2deg); }
  50% { transform: translate(-0.35%, 0.4%) rotate(-0.15deg); }
  75% { transform: translate(-0.5%, -0.15%) rotate(-0.2deg); }
}
@keyframes call-camera-background-drift {
  0%, 100% { transform: scale(1.045) translate(0, 0); }
  25% { transform: scale(1.045) translate(1.1%, -0.7%); }
  50% { transform: scale(1.045) translate(-0.8%, 0.8%); }
  75% { transform: scale(1.045) translate(-1.1%, -0.4%); }
}
@media (prefers-reduced-motion: reduce) {
  [data-marinara-call-camera="ready"] [data-marinara-call-subject],
  [data-marinara-call-camera="ready"] [data-marinara-call-background] { animation: none; }
}
`;
