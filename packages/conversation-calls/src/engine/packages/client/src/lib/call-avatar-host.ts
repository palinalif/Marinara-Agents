import type { ComponentType } from "react";
import { marinaraHost } from "./marinara-host-bridge";
import type { CallAvatarStatus } from "./call-avatar-presence";

export interface CallAvatarTileProps {
  chatId: string;
  characterId: string;
  name: string;
  listening?: boolean;
  onStatusChange: (status: CallAvatarStatus) => void;
}

/** Capability API 1.880 is optional: an older Engine keeps the existing call visuals. */
export function getCallAvatarTile(): ComponentType<CallAvatarTileProps> | null {
  const component = marinaraHost()?.components?.CallAvatarTile;
  return typeof component === "function" ? (component as ComponentType<CallAvatarTileProps>) : null;
}
