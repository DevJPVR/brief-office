"use client";

import dynamic from "next/dynamic";
import { useCallback, useMemo, useState } from "react";
import type { OfficeAgent } from "@/features/retro-office/core/types";
import type { VisitorEvent } from "@/features/retro-office/core/visits";
import { deskNote, ObjectNote, type Note } from "./ObjectNote";
import { WallSign } from "./WallSign";
import { createDefaultAgentAvatarProfile } from "@/lib/avatars/profile";
import { agentColor, hash, NIGHT_THEME } from "@building/lib/look";
import { OBJECTS } from "@building/lib/objects";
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
  const [note, setNote] = useState<Note | null>(null);
  const closeNote = useCallback(() => setNote(null), []);
  const visitor = useMemo(() => {
    const noteFor = (event: VisitorEvent): Note => {
      if (event.kind === "desk") return deskNote(agents.find(({ id }) => id === event.agentId));
      if (event.kind === "clock") {
        return { title: new Date().toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" }), lines: ["Hora local"] };
      }
      if (agents.length === 0) return { title: "Não há agentes neste andar", lines: ["Quando houver, podes chamá-los."] };
      const idle = agents.filter(({ status }) => status === "idle").length;
      return event.needed > 1 && idle > 0
        ? { title: "Faltam jogadores", lines: ["São precisos dois agentes livres."] }
        : { title: "Estão todos a trabalhar", lines: ["Tenta de novo daqui a pouco."] };
    };
    return { objects: OBJECTS, onEvent: (event: VisitorEvent) => setNote(noteFor(event)) };
  }, [agents]);
  return (
    <>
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
      visitor={visitor}
    />
    <ObjectNote note={note} onClose={closeNote} />
    </>
  );
}
