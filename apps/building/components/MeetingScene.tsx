"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import type { OfficeAgent } from "@/features/retro-office/core/types";
import type { StandupMeeting } from "@/lib/office/standup/types";
import { createDefaultAgentAvatarProfile } from "@/lib/avatars/profile";
import { callApi, messageOf } from "@building/lib/client";
import { agentColor, NIGHT_THEME } from "@building/lib/look";
import type { Floor } from "@building/lib/service";
import { spokenPart, type WeekPart, type WeekView } from "@building/lib/week";
import { Button, ErrorText, PRIMARY } from "./ui";
import { WallSign } from "./WallSign";

const RetroOffice3D = dynamic(
  () => import("@/features/retro-office/RetroOffice3D").then((module) => module.RetroOffice3D),
  { ssr: false },
);

/** The big table of the meeting room, and how close to look at it. */
const TABLE = { x: 140, y: 140 };
/** Nobody waits longer than this for someone to sit down. */
const GATHER_MS = 12_000;

const toPerson = ({ id, name }: WeekPart): OfficeAgent => ({
  id,
  name,
  status: "idle",
  color: agentColor(id),
  item: "coffee",
  avatarProfile: createDefaultAgentAvatarProfile(id),
});

function Table({ parts, speaker, onSeated }: { parts: WeekPart[]; speaker: WeekPart | null; onSeated: () => void }) {
  const [people] = useState(() => parts.map(toPerson));
  const [arrived, setArrived] = useState<string[]>([]);
  const [zoom] = useState(() => (window.innerWidth >= 768 ? 120 : 70));
  const everyone = arrived.length === people.length;
  useEffect(() => {
    if (everyone) onSeated();
  }, [everyone, onSeated]);
  const meeting = useMemo<StandupMeeting>(() => ({
    id: "week",
    trigger: "manual",
    phase: speaker ? "in_progress" : "gathering",
    scheduledFor: null,
    startedAt: "",
    updatedAt: "",
    completedAt: null,
    currentSpeakerAgentId: speaker?.id ?? null,
    speakerStartedAt: null,
    speakerDurationMs: 0,
    participantOrder: people.map(({ id }) => id),
    arrivedAgentIds: arrived,
    cards: speaker
      ? [{
          agentId: speaker.id, agentName: speaker.name, speech: spokenPart(speaker), currentTask: "", blockers: [],
          recentCommits: [], activeTickets: [], manualNotes: [], sourceStates: [],
        }]
      : [],
  }), [arrived, people, speaker]);
  return (
    <RetroOffice3D
      agents={people}
      storageNamespace="building-meeting"
      layout={null}
      officeTitle=""
      officeTitleLoaded
      readOnly
      hideHud
      centre={TABLE}
      overviewZoom={zoom}
      theme={NIGHT_THEME}
      sceneExtras={<WallSign />}
      standupMeeting={meeting}
      standupAutoOpenBoard={false}
      onStandupArrivalsChange={setArrived}
    />
  );
}

/** The team around the table, one person at a time, with what each one shared about the week. */
export function MeetingScene({ which, floors, onLeave }: {
  which: "this" | "last";
  floors: Floor[];
  onLeave: () => void;
}) {
  const [parts, setParts] = useState<WeekPart[] | null>(null);
  const [error, setError] = useState("");
  const [turn, setTurn] = useState(-1);
  const [onSeated] = useState(() => () => setTurn((current) => Math.max(0, current)));
  useEffect(() => {
    let current = true;
    callApi<WeekView>(`/api/week?which=${which}`, "GET")
      .then((view) => current && setParts(view.parts))
      .catch((failure) => current && setError(messageOf(failure)));
    return () => {
      current = false;
    };
  }, [which]);
  const ready = parts !== null && parts.length > 0;
  useEffect(() => {
    if (!ready) return;
    const timer = window.setTimeout(onSeated, GATHER_MS);
    return () => window.clearTimeout(timer);
  }, [onSeated, ready]);

  const speaker = parts?.[turn] ?? null;
  const help = floors.find(({ id }) => id === speaker?.id)?.help;
  const last = parts !== null && turn === parts.length - 1;
  return (
    <>
      {ready ? <Table parts={parts} speaker={speaker} onSeated={onSeated} /> : null}
      <section
        aria-label="Reunião da equipa"
        className="absolute inset-x-3 bottom-3 z-20 mx-auto flex max-h-[55%] max-w-xl flex-col gap-3 rounded-2xl border border-white/10 bg-[#0a1d1a]/95 p-4 text-white shadow-2xl"
      >
        <div aria-live="polite" className="flex min-h-0 flex-col gap-2 overflow-y-auto">
          {speaker ? (
            <>
              <h2 className="flex justify-between gap-3 font-semibold">
                {speaker.name}
                <span className="text-xs font-normal text-white/60">{turn + 1} de {parts!.length}</span>
              </h2>
              <ul className="flex flex-col gap-2 text-sm">
                {speaker.items.map(({ project, text }, index) => (
                  <li key={index} className="break-words whitespace-pre-wrap">
                    <span className="font-semibold text-[#b4e979]">{project}</span>{"\n"}{text}
                  </li>
                ))}
              </ul>
              {help ? <p className="text-sm break-words text-[#ffc266]">Precisa de ajuda: {help.text}</p> : null}
            </>
          ) : (
            <p className="text-sm text-white/75">
              {parts === null
                ? error ? "" : "A preparar a sala…"
                : ready ? "A equipa está a sentar-se…" : "Ainda ninguém partilhou nada desta semana."}
            </p>
          )}
          <ErrorText>{error}</ErrorText>
        </div>
        <div className="flex flex-wrap gap-2">
          {ready ? (
            <>
              <Button disabled={turn <= 0} onClick={() => setTurn(turn - 1)}>Anterior</Button>
              {last ? null : (
                <Button className={PRIMARY} onClick={() => setTurn(turn + 1)}>{turn < 0 ? "Começar já" : "Seguinte"}</Button>
              )}
            </>
          ) : null}
          <Button className={last ? PRIMARY : ""} onClick={onLeave}>Terminar reunião</Button>
        </div>
      </section>
    </>
  );
}
