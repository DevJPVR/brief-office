"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { EditorTools } from "@/features/retro-office/core/editor";
import type { FurnitureSeed, OfficeAgent } from "@/features/retro-office/core/types";
import type { VisitorEvent } from "@/features/retro-office/core/visits";
import { callApi, messageOf } from "@building/lib/client";
import { LayoutEditor } from "./LayoutEditor";
import { Button } from "./ui";
import { deskNote, ObjectNote, personNote, type Note } from "./ObjectNote";
import { TaskBoard } from "./TaskBoard";
import { WallSign } from "./WallSign";
import { createDefaultAgentAvatarProfile } from "@/lib/avatars/profile";
import { agentColor, hash, NIGHT_THEME } from "@building/lib/look";
import { OBJECTS } from "@building/lib/objects";
import { PRESENCE_LABELS, type Presence } from "@building/lib/presence";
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

/** Sorts before every agent, so the person always gets the first desk. */
const PERSON = "0-person";

const toOfficePerson = (floorId: string, name: string, { mode }: Presence): OfficeAgent => ({
  ...toOfficeAgent({ id: floorId, name, status: mode === "free" ? "idle" : "working" }),
  id: PERSON,
  subtitle: PRESENCE_LABELS[mode],
});

/** The furniture of a floor. Undefined until it is known. */
const useLayout = (floorId: string, layoutAt: number | undefined) => {
  const wanted = layoutAt === undefined ? null : `${floorId}:${layoutAt}`;
  const [loaded, setLoaded] = useState<{ key: string; items: FurnitureSeed[] | null } | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let current = true;
    const finish = (items: FurnitureSeed[] | null) => current && setLoaded({ key: wanted, items });
    // Better the original office than none.
    callApi<{ items: FurnitureSeed[] | null }>(`/api/layout/${floorId}`, "GET").then(({ items }) => finish(items), () => finish(null));
    return () => {
      current = false;
    };
  }, [floorId, wanted]);
  if (!wanted) return null;
  return loaded?.key === wanted ? loaded.items : undefined;
};

export function OfficeScene({ agents, floorId, title, presence, layoutAt, mine, onOpen, onChanged }: {
  agents: FloorAgent[];
  floorId: string;
  title: string;
  presence?: Presence;
  layoutAt?: number;
  mine: boolean;
  onOpen: (panel: string, floorId: string) => void;
  /** Something was saved. */
  onChanged: () => Promise<void>;
}) {
  const officeAgents = useMemo(
    () => [...(presence ? [toOfficePerson(floorId, title, presence)] : []), ...agents.map(toOfficeAgent)],
    [agents, floorId, presence, title],
  );
  // Wide enough to see the whole office: it is about 33 units across from this angle.
  const [zoom] = useState(() => {
    const width = window.innerWidth - (window.innerWidth >= 768 ? 256 : 0);
    return Math.min(56, Math.max(26, width / 33));
  });
  const layout = useLayout(floorId, layoutAt);
  const [followed, setFollowed] = useState("");
  const followId = officeAgents.some(({ id }) => id === followed) ? followed : null;
  const [editing, setEditing] = useState(false);
  /** Starts the office again after editing, so nothing unsaved stays. */
  const [round, setRound] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const leaveEditor = () => {
    setEditing(false);
    setError("");
    setRound((current) => current + 1);
  };
  const save = async (items: FurnitureSeed[] | null) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await callApi("/api/layout", "POST", { items });
      await onChanged();
      leaveEditor();
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  };
  const editor = (tools: EditorTools) => (
    <LayoutEditor
      tools={tools}
      busy={busy}
      error={error}
      canReset={layoutAt !== undefined}
      onSave={() => void save(tools.layout())}
      onReset={() => void save(null)}
      onLeave={leaveEditor}
    />
  );
  const [note, setNote] = useState<Note | null>(null);
  const closeNote = useCallback(() => setNote(null), []);
  const visitor = useMemo(() => {
    const noteFor = (event: Exclude<VisitorEvent, { kind: "open" }>): Note => {
      if (event.kind === "desk" && event.agentId === PERSON && presence) return personNote(title, presence);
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
    return { objects: OBJECTS, onEvent: (event: VisitorEvent) => (event.kind === "open" ? onOpen(event.panel, floorId) : setNote(noteFor(event))) };
  }, [agents, floorId, onOpen, presence, title]);
  if (layout === undefined) return <p role="status" className="p-20 text-sm text-white/60">A abrir o andar…</p>;
  return (
    <>
    <RetroOffice3D
      key={`${layoutAt ?? 0}:${round}`}
      layout={layout}
      followId={editing ? null : followId}
      editor={editing ? editor : undefined}
      agents={officeAgents}
      storageNamespace={`building-${floorId}`}
      officeTitle={title}
      officeTitleLoaded
      readOnly
      hideHud
      overviewZoom={zoom}
      theme={NIGHT_THEME}
      sceneExtras={
        <>
          <WallSign />
          <TaskBoard ownerId={floorId} name={title} mine={mine} onOpen={editing ? undefined : () => onOpen("tasks", floorId)} />
        </>
      }
      visitor={visitor}
    />
    {editing ? null : (
      <div className="absolute top-20 left-3 z-10 flex gap-2 lg:top-3 lg:right-3 lg:left-auto">
        {officeAgents.length > 0 ? (
          <select
            aria-label="Seguir com a câmara"
            value={followId ?? ""}
            onChange={(event) => setFollowed(event.target.value)}
            className="max-w-48 rounded-lg border border-white/15 bg-[#0a1d1a] px-3 py-2 text-sm font-medium text-white focus-visible:outline-2 focus-visible:outline-[#93da43]"
          >
            <option value="">{followId ? "Parar de seguir" : "Seguir…"}</option>
            {officeAgents.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        ) : null}
        {mine ? <Button className="bg-[#0a1d1a]" onClick={() => setEditing(true)}>Decorar</Button> : null}
      </div>
    )}
    <ObjectNote note={note} onClose={closeNote} />
    </>
  );
}
