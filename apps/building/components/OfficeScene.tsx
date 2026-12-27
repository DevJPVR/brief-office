"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import type { OfficeAgent } from "@/features/retro-office/core/types";
import { WallSign } from "./WallSign";
import { createDefaultAgentAvatarProfile } from "@/lib/avatars/profile";
import { agentColor, hash, NIGHT_THEME } from "@building/lib/look";
import type { FloorAgent } from "@building/lib/service";

const RetroOffice3D = dynamic(
  () => import("@/features/retro-office/RetroOffice3D").then((module) => module.RetroOffice3D),
  { ssr: false },
);

const ITEMS = ["globe", "books", "coffee", "palette", "camera", "waveform", "shield", "fire", "plant", "laptop"];

const toOfficeAgent = ({ id, name, status }: FloorAgent): OfficeAgent => ({
  id,
  name,
  status,
  subtitle: "Claude Code",
  color: agentColor(id),
  item: ITEMS[hash(id) % ITEMS.length],
  avatarProfile: createDefaultAgentAvatarProfile(id),
});

export function OfficeScene({ agents, floorId, title }: { agents: FloorAgent[]; floorId: string; title: string }) {
  const officeAgents = useMemo(() => agents.map(toOfficeAgent), [agents]);
  // Wide enough to see the whole office: it is about 33 units across from this angle.
  const [zoom] = useState(() => {
    const width = window.innerWidth - (window.innerWidth >= 768 ? 256 : 0);
    return Math.min(56, Math.max(26, width / 33));
  });
  return (
    <RetroOffice3D
      key={floorId}
      agents={officeAgents}
      storageNamespace={`building-${floorId}`}
      officeTitle={title}
      officeTitleLoaded
      readOnly
      hideHud
      overviewZoom={zoom}
      theme={NIGHT_THEME}
      sceneExtras={<WallSign />}
    />
  );
}
