"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, callApi, messageOf } from "@building/lib/client";
import type { BuildingView, Floor } from "@building/lib/service";
import { noticesBetween } from "@building/lib/notices";
import { buildLevels, floorStatus, ROOFTOP, rooftopStatus } from "@building/lib/floors";
import dynamic from "next/dynamic";
import { twMerge as cn } from "tailwind-merge";
import { AgentsPanel, type AgentChange } from "./AgentsPanel";
import { ConnectHelp } from "./ConnectHelp";
import { HistoryPanel } from "./HistoryPanel";
import { OfficeScene } from "./OfficeScene";
import { PresencePanel } from "./PresencePanel";
import { presenceLine, type Presence } from "@building/lib/presence";
import { HelpPanel } from "./HelpPanel";
import { WeekPanel } from "./WeekPanel";
import { TipsPanel } from "./TipsPanel";
import { PrivatePanel } from "./PrivatePanel";
import { TasksPanel } from "./TasksPanel";
import { SignIn } from "./SignIn";
import { NoticesButton, showNotice, useNoticesOn } from "./Notices";
import { Brand, Button, EntrancePage, ErrorText, PRIMARY } from "./ui";

const MeetingScene = dynamic(() => import("./MeetingScene").then((module) => module.MeetingScene), { ssr: false });
const Rooftop = dynamic(() => import("./Rooftop").then((module) => module.Rooftop), { ssr: false });
const Tower = dynamic(() => import("./Tower").then((module) => module.Tower), { ssr: false });

const REFRESH_MS = 10_000;
/** The whole building, seen from outside. */
const OVERVIEW = "predio";

type Panel =
  | { kind: "connect"; code: string }
  | { kind: "history" }
  | { kind: "presence" }
  | { kind: "help" }
  | { kind: "week" }
  | { kind: "tips" }
  | { kind: "private" }
  | { kind: "tasks"; ownerId: string }
  | { kind: "agents" }
  | { kind: "blocked" }
  | { kind: "remove"; floor: Floor };

const DANGER = "border-red-400/30 bg-red-950/30 text-red-100 hover:border-red-300/60";

function FloorButton({ label, status, note, needsHelp = false, active, onClick }: {
  label: string;
  status: string;
  note?: string;
  needsHelp?: boolean;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "w-full rounded-xl border px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-[#93da43]",
        active ? "border-[#93da43] bg-[#0d423a]" : "border-white/10 bg-white/5 hover:border-white/30",
      )}
    >
      <span className="block truncate text-sm font-semibold text-white">{label}</span>
      <span className="block text-xs text-white/60">{status}</span>
      {needsHelp ? <span className="block text-xs font-semibold text-[#ffc266]">Precisa de ajuda</span> : null}
      {note ? <span className="block text-xs break-words text-[#b4e979]">{note}</span> : null}
    </button>
  );
}

const SideTitle = ({ children }: { children: string }) => (
  <h2 className="mt-2 px-1 text-xs font-semibold text-white/60">{children}</h2>
);

const titleOf = (panel: Panel, myId: string) => {
  if (panel.kind === "connect") return "Ligar os meus agentes";
  if (panel.kind === "presence") return "O meu estado";
  if (panel.kind === "tasks") return panel.ownerId === myId ? "As minhas tarefas" : "Tarefas";
  if (panel.kind === "private") return "Só para mim";
  if (panel.kind === "tips") return "Truques da equipa";
  if (panel.kind === "week") return "A semana da equipa";
  if (panel.kind === "help") return "Pedidos de ajuda";
  if (panel.kind === "history") return "O meu histórico";
  if (panel.kind === "agents") return "Gerir os meus agentes";
  if (panel.kind === "blocked") return "Acessos retirados";
  return panel.floor.id === myId ? "Apagar a tua conta?" : `Retirar acesso a ${panel.floor.name}?`;
};

export function BuildingScreen({ problem }: { problem: string | null }) {
  const [view, setView] = useState<BuildingView | null>(null);
  const [access, setAccess] = useState<"loading" | "in" | "out">("loading");
  const [offline, setOffline] = useState(false);
  const [selected, setPlace] = useState(OVERVIEW);
  const [meeting, setMeeting] = useState<"this" | "last" | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const setSelected = useCallback((next: string) => {
    setPlace(next);
    setMeeting(null);
  }, []);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const noticesOn = useNoticesOn();
  /** Panels that also open from an object on a floor. */
  const openPlace = useCallback((kind: string, floorId?: string) => {
    if (kind === "tasks" && floorId) {
      setError("");
      setPanel({ kind, ownerId: floorId });
      return;
    }
    if (kind !== "help" && kind !== "week" && kind !== "tips" && kind !== "private") return;
    setError("");
    setPanel({ kind });
  }, []);
  const lastView = useRef<BuildingView | null>(null);

  const refresh = useCallback(async () => {
    try {
      const next = await callApi<BuildingView>("/api/building", "GET");
      const previous = lastView.current;
      lastView.current = next;
      if (noticesOn && previous) {
        for (const notice of noticesBetween(previous, next)) {
          showNotice(notice, () => (notice.panel ? openPlace(notice.panel) : setSelected(next.me.id)));
        }
      }
      // Keeps the same object when nothing changed, so the 3D scene is left alone.
      setView((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
      setAccess("in");
      setOffline(false);
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) setAccess("out");
      else setOffline(true);
    }
  }, [noticesOn, openPlace, setSelected]);

  useEffect(() => {
    const refreshIfVisible = () => {
      // Notices are for when this page is not the one being looked at.
      if (noticesOn || document.visibilityState === "visible") void refresh();
    };
    refreshIfVisible();
    const timer = window.setInterval(refreshIfVisible, REFRESH_MS);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [noticesOn, refresh]);

  const floor = view?.floors.find((entry) => entry.id === selected) ?? null;
  const levels = useMemo(() => (view ? buildLevels(view) : []), [view]);

  if (access === "out") return <SignIn problem={problem} />;
  if (!view) {
    return (
      <EntrancePage title={offline ? "Sem ligação ao prédio" : "A abrir o prédio…"}>
        {offline ? <Button onClick={() => void refresh()}>Tentar de novo</Button> : null}
      </EntrancePage>
    );
  }

  const act = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  };
  const openPanel = (next: Panel | null) => {
    setError("");
    setPanel(next);
  };
  const connect = () =>
    act(async () => {
      const { code } = await callApi<{ code: string }>("/api/connect", "POST", {});
      openPanel({ kind: "connect", code });
    });
  const remove = (target: Floor) =>
    act(async () => {
      await callApi(`/api/members/${target.id}`, "DELETE");
      setSelected(OVERVIEW);
      openPanel(null);
      await refresh();
    });
  const restore = (id: string) =>
    act(async () => {
      await callApi(`/api/members/${id}/access`, "POST");
      await refresh();
    });
  const changeAgent = (change: AgentChange) =>
    act(async () => {
      await callApi("/api/agents", "POST", change);
      await refresh();
    });
  const changePresence = (change: Presence | { mode: null }) =>
    act(async () => {
      await callApi("/api/presence", "POST", change);
      await refresh();
      openPanel(null);
    });
  const askForHelp = (text: string | null) =>
    act(async () => {
      await callApi("/api/help", "POST", { text });
      await refresh();
    });
  const offerHelp = (ownerId: string, at: number, helping: boolean) =>
    act(async () => {
      try {
        await callApi(`/api/help/${ownerId}`, "POST", { at, helping });
      } finally {
        await refresh();
      }
    });
  const logout = () =>
    act(async () => {
      await callApi("/api/logout", "POST");
      setAccess("out");
    });

  const { me, floors, blocked } = view;
  const mine = floor?.id === me.id;
  const helpNeeded = floors.filter(({ id, help }) => help && id !== me.id).length;
  // Also covers a floor whose owner has just left.
  const place = floor ? floor.id : selected === ROOFTOP ? ROOFTOP : OVERVIEW;

  return (
    <div className="relative flex h-full w-full flex-col-reverse bg-[#06110f] md:flex-row">
      <aside className="flex max-h-[40%] shrink-0 flex-col gap-3 overflow-y-auto border-white/10 bg-[#0a1d1a] p-3 text-white max-md:border-t md:max-h-none md:w-64 md:border-r">
        <h1><Brand className="px-1 py-1" /></h1>
        {offline ? <p role="status" className="text-xs text-[#ffc266]">Sem ligação. A mostrar o último estado.</p> : null}
        <nav aria-label="Andares" className="flex flex-col gap-2">
          <FloorButton
            label="Prédio inteiro"
            status="todos os andares à vista"
            active={place === OVERVIEW}
            onClick={() => setSelected(OVERVIEW)}
          />
          <FloorButton
            label="Cobertura"
            status={rooftopStatus(floors)}
            active={place === ROOFTOP}
            onClick={() => setSelected(ROOFTOP)}
          />
          {floors.map((entry) => (
            <FloorButton
              key={entry.id}
              label={entry.id === me.id ? `${entry.name} (tu)` : entry.name}
              status={floorStatus(entry)}
              needsHelp={entry.help !== undefined}
              note={entry.presence && presenceLine(entry.presence)}
              active={entry.id === floor?.id}
              onClick={() => setSelected(entry.id)}
            />
          ))}
        </nav>
        <SideTitle>Equipa</SideTitle>
        <Button onClick={() => openPanel({ kind: "presence" })}>O meu estado</Button>
        <Button onClick={() => openPanel({ kind: "tasks", ownerId: me.id })}>As minhas tarefas</Button>
        <Button onClick={() => openPanel({ kind: "help" })}>Pedidos de ajuda{helpNeeded > 0 ? ` (${helpNeeded})` : ""}</Button>
        <Button onClick={() => openPanel({ kind: "week" })}>A semana da equipa</Button>
        <Button onClick={() => openPanel({ kind: "tips" })}>Truques da equipa</Button>
        <SideTitle>Os meus agentes</SideTitle>
        <Button disabled={busy} className={PRIMARY} onClick={() => void connect()}>Ligar os meus agentes</Button>
        {view.myAgents.length > 0 ? (
          <Button onClick={() => openPanel({ kind: "agents" })}>Gerir os meus agentes</Button>
        ) : null}
        <Button onClick={() => openPanel({ kind: "private" })}>As minhas conversas e PRs</Button>
        <NoticesButton />
        <Button onClick={() => openPanel({ kind: "history" })}>O meu histórico</Button>
        {floor && (mine || me.isAdmin) ? (
          <Button disabled={busy} className={DANGER} onClick={() => openPanel({ kind: "remove", floor })}>
            {mine ? "Apagar a minha conta" : `Retirar acesso a ${floor.name}`}
          </Button>
        ) : null}
        {blocked.length > 0 ? (
          <Button onClick={() => openPanel({ kind: "blocked" })}>Acessos retirados ({blocked.length})</Button>
        ) : null}
        <Button disabled={busy} className="mt-auto border-white/15 bg-transparent text-white/75" onClick={() => void logout()}>
          Terminar sessão
        </Button>
        {panel ? null : <ErrorText>{error}</ErrorText>}
      </aside>

      <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
        {meeting ? (
          <MeetingScene which={meeting} floors={floors} onLeave={() => setMeeting(null)} />
        ) : place === OVERVIEW ? (
          <Tower levels={levels} onEnter={setSelected} />
        ) : (
          <>
            {floor ? (
              <OfficeScene
                key={floor.id}
                floorId={floor.id}
                title={floor.name}
                agents={floor.agents}
                presence={floor.presence}
                layoutAt={floor.layoutAt}
                mine={floor.id === me.id}
                onOpen={openPlace}
                onChanged={refresh}
              />
            ) : <Rooftop floors={floors} />}
            <div className="absolute top-3 left-3 flex max-w-[calc(100%-1.5rem)] items-center gap-3">
              <Button className="shrink-0 bg-[#0a1d1a]" onClick={() => setSelected(OVERVIEW)}>Ver o prédio</Button>
              <p className="min-w-0 truncate rounded-lg bg-[#0a1d1a]/90 px-3 py-2 text-sm font-semibold text-white">
                {floor?.name ?? "Cobertura"}
                <span className="ml-2 font-normal text-white/70">{floor ? floorStatus(floor) : rooftopStatus(floors)}</span>
                {floor?.presence ? <span className="block truncate font-normal text-[#b4e979]">{presenceLine(floor.presence)}</span> : null}
              </p>
            </div>
          </>
        )}
      </div>

      {panel ? (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="panel-title"
            onKeyDown={(event) => event.key === "Escape" && openPanel(null)}
            className={cn("flex max-h-full w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-2xl border border-white/10 bg-[#0a1d1a] p-6 text-white shadow-2xl", panel.kind === "tasks" && "max-w-5xl")}
          >
            <h2 id="panel-title" className="text-lg font-semibold">
              {titleOf(panel, me.id)}
            </h2>
            {panel.kind === "connect" ? <ConnectHelp code={panel.code} /> : null}
            {panel.kind === "history" ? <HistoryPanel /> : null}
            {panel.kind === "tasks" ? <TasksPanel key={panel.ownerId} ownerId={panel.ownerId} mine={panel.ownerId === me.id} /> : null}
            {panel.kind === "private" ? <PrivatePanel /> : null}
            {panel.kind === "tips" ? <TipsPanel me={me} /> : null}
            {panel.kind === "week" ? (
              <WeekPanel
                meId={me.id}
                onMeet={(which) => {
                  openPanel(null);
                  setMeeting(which);
                }}
              />
            ) : null}
            {panel.kind === "help" ? (
              <HelpPanel
                floors={floors}
                meId={me.id}
                busy={busy}
                onAsk={(text) => void askForHelp(text)}
                onOffer={(ownerId, at, helping) => void offerHelp(ownerId, at, helping)}
              />
            ) : null}
            {panel.kind === "presence" ? (
              <PresencePanel
                presence={floors.find(({ id }) => id === me.id)?.presence ?? null}
                busy={busy}
                onChange={(change) => void changePresence(change)}
              />
            ) : null}
            {panel.kind === "agents" ? (
              <AgentsPanel agents={view.myAgents} busy={busy} onChange={(change) => void changeAgent(change)} />
            ) : null}
            {panel.kind === "blocked" ? (
              <ul className="flex flex-col gap-2">
                {blocked.map((person) => (
                  <li key={person.id} className="flex items-center justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate">{person.name}</span>
                    <Button disabled={busy} onClick={() => void restore(person.id)}>
                      Voltar a dar acesso
                    </Button>
                  </li>
                ))}
                {blocked.length === 0 ? <li className="text-sm text-white/60">Ninguém tem o acesso retirado.</li> : null}
              </ul>
            ) : null}
            {panel.kind === "remove" ? (
              <>
                <p className="text-sm text-white/75">
                  {panel.floor.id === me.id
                    ? "O teu andar, o histórico, os truques que escreveste e as ligações aos teus PCs são apagados e não se podem recuperar. Podes voltar a entrar quando quiseres, com tudo vazio."
                    : "O andar, o histórico, os truques e as ligações desta pessoa são apagados e não se podem recuperar. Ela não consegue voltar a entrar até lhe dares acesso."}
                </p>
                <Button disabled={busy} className={DANGER} onClick={() => void remove(panel.floor)}>
                  {panel.floor.id === me.id ? "Apagar tudo" : "Retirar acesso"}
                </Button>
              </>
            ) : null}
            <ErrorText>{error}</ErrorText>
            <Button autoFocus onClick={() => openPanel(null)}>
              {panel.kind === "remove" ? "Cancelar" : "Fechar"}
            </Button>
          </section>
        </div>
      ) : null}
    </div>
  );
}
