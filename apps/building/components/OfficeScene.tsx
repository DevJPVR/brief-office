"use client";

import dynamic from "next/dynamic";
import { useMemo } from "react";
import type { OfficeAgent } from "@/features/retro-office/core/types";
import { createDefaultAgentAvatarProfile } from "@/lib/avatars/profile";

export type FloorAgent = { id: string; name: string; status: "working" | "idle" };

const RetroOffice3D = dynamic(
  () => import("@/features/retro-office/RetroOffice3D").then((module) => module.RetroOffice3D),
  { ssr: false },
);

const COLORS = ["#38bdf8", "#f59e0b", "#a78bfa", "#34d399", "#f472b6", "#fb7185", "#facc15", "#60a5fa"];
const ITEMS = ["globe", "books", "coffee", "palette", "camera", "waveform", "shield", "fire", "plant", "laptop"];

const hash = (text: string) => {
  let value = 0;
  for (const char of text) value = (value * 31 + char.charCodeAt(0)) >>> 0;
  return value;
};

const toOfficeAgent = ({ id, name, status }: FloorAgent): OfficeAgent => ({
  id,
  name,
  status,
  subtitle: "Claude Code",
  color: COLORS[hash(id) % COLORS.length],
  item: ITEMS[hash(id) % ITEMS.length],
  avatarProfile: createDefaultAgentAvatarProfile(id),
});

export function OfficeScene({ agents, floorId, title }: { agents: FloorAgent[]; floorId: string; title: string }) {
  const officeAgents = useMemo(() => agents.map(toOfficeAgent), [agents]);
  return (
    <RetroOffice3D
      key={floorId}
      agents={officeAgents}
      storageNamespace={`building-${floorId}`}
      officeTitle={title}
      officeTitleLoaded
      readOnly
    />
  );
}
