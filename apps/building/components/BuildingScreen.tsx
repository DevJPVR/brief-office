"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiError, callApi, messageOf } from "@building/lib/client";
import type { BuildingView, Floor } from "@building/lib/service";
import { twMerge as cn } from "tailwind-merge";
import { HistoryPanel } from "./HistoryPanel";
import { OfficeScene } from "./OfficeScene";
import { SignIn } from "./SignIn";
import { Button, CopyBox, EntrancePage, ErrorText, PrivacyNote } from "./ui";

const REFRESH_MS = 10_000;
const ATRIUM = "atrio";
// More characters than this make the shared scene slow and unreadable.
const MAX_ATRIUM_AGENTS = 40;

type Panel =
  | { kind: "connect"; code: string }
  | { kind: "history" }
  | { kind: "blocked" }
  | { kind: "remove"; floor: Floor };

const DANGER = "border-red-400/30 bg-red-950/30 text-red-100 hover:border-red-300/60";

const floorStatus = ({ online, agents }: Floor) => {
  if (!online) return "desligado";
  if (agents.length === 0) return "sem agentes";
  const working = agents.filter((agent) => agent.status === "working").length;
  const total = `${agents.length} ${agents.length === 1 ? "agente" : "agentes"}`;
  return working > 0 ? `${total} · ${working} a trabalhar` : `${total} · ${agents.length === 1 ? "parado" : "parados"}`;
};

function FloorButton({ label, status, active, onClick }: {
  label: string;
  status: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "w-full rounded-xl border px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-amber-300",
        active ? "border-cyan-400/45 bg-cyan-950/40" : "border-white/10 bg-black/45 hover:border-white/25",
      )}
    >
      <span className="block truncate text-sm font-semibold text-white">{label}</span>
      <span className="block text-xs text-white/60">{status}</span>
    </button>
  );
}

const titleOf = (panel: Panel, myId: string) => {
  if (panel.kind === "connect") return "Ligar os meus agentes";
  if (panel.kind === "history") return "O meu histórico";
  if (panel.kind === "blocked") return "Acessos retirados";
  return panel.floor.id === myId ? "Apagar a tua conta?" : `Retirar acesso a ${panel.floor.name}?`;
};

function ConnectHelp({ code }: { code: string }) {
  const { origin } = window.location;
  const command = (curl: string) => `${curl} -fsSL ${origin}/connect.cjs -o connect.cjs && node connect.cjs ${origin} ${code}`;
  // Windows PowerShell 5 has no "&&", and its "curl" is a different command.
  const windows = `curl.exe -fsSL ${origin}/connect.cjs -o connect.cjs; node connect.cjs ${origin} ${code}`;
  return (
    <>
      <p className="text-sm text-white/75">
        Corre este comando no terminal do PC onde usas o Claude Code. Precisa do Node.js 20 ou superior. O código serve
        uma vez e dura 15 minutos.
      </p>
      <CopyBox label="macOS ou Linux" text={command("curl")} />
      <CopyBox label="Windows (PowerShell)" text={windows} />
      <p className="text-sm text-white/75">
        Escolhes no terminal que projetos aparecem e com que nome. Podes ligar até 5 PCs.
      </p>
      <PrivacyNote />
    </>
  );
}

export function BuildingScreen({ problem }: { problem: string | null }) {
  const [view, setView] = useState<BuildingView | null>(null);
  const [access, setAccess] = useState<"loading" | "in" | "out">("loading");
  const [offline, setOffline] = useState(false);
  const [selected, setSelected] = useState(ATRIUM);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const next = await callApi<BuildingView>("/api/building", "GET");
      // Keeps the same object when nothing changed, so the 3D scene is left alone.
      setView((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
      setAccess("in");
      setOffline(false);
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) setAccess("out");
      else setOffline(true);
    }
  }, []);

  useEffect(() => {
    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    refreshIfVisible();
    const timer = window.setInterval(refreshIfVisible, REFRESH_MS);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [refresh]);

  const floor = view?.floors.find((entry) => entry.id === selected) ?? null;
  const agents = useMemo(() => {
    if (floor) return floor.agents;
    return (view?.floors.flatMap((entry) => entry.agents) ?? [])
      .sort((a, b) => Number(b.status === "working") - Number(a.status === "working"))
      .slice(0, MAX_ATRIUM_AGENTS);
  }, [floor, view]);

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
      setSelected(ATRIUM);
      openPanel(null);
      await refresh();
    });
  const restore = (id: string) =>
    act(async () => {
      await callApi(`/api/members/${id}/access`, "POST");
      await refresh();
    });
  const logout = () =>
    act(async () => {
      await callApi("/api/logout", "POST");
      setAccess("out");
    });

  const { me, floors, blocked } = view;
  const mine = floor?.id === me.id;
  const allAgents = floors.reduce((total, entry) => total + entry.agents.length, 0);

  return (
    <div className="relative flex h-full w-full flex-col-reverse bg-[#1a1008] md:flex-row">
      <aside className="flex max-h-[40%] shrink-0 flex-col gap-3 overflow-y-auto border-amber-400/20 bg-black/70 p-3 max-md:border-t md:max-h-none md:w-64 md:border-r">
        <h1 className="font-mono text-xs uppercase tracking-[0.18em] text-amber-200/80">Prédio</h1>
        {offline ? <p role="status" className="text-xs text-amber-200">Sem ligação. A mostrar o último estado.</p> : null}
        <nav aria-label="Andares" className="flex flex-col gap-2">
          <FloorButton
            label="Átrio"
            status={`${allAgents} ${allAgents === 1 ? "agente" : "agentes"} de todos os andares`}
            active={!floor}
            onClick={() => setSelected(ATRIUM)}
          />
          {floors.map((entry) => (
            <FloorButton
              key={entry.id}
              label={entry.id === me.id ? `${entry.name} (tu)` : entry.name}
              status={floorStatus(entry)}
              active={entry.id === floor?.id}
              onClick={() => setSelected(entry.id)}
            />
          ))}
        </nav>
        <Button disabled={busy} onClick={() => void connect()}>Ligar os meus agentes</Button>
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
        <OfficeScene floorId={floor?.id ?? ATRIUM} title={floor?.name ?? "Átrio"} agents={agents} />
      </div>

      {panel ? (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="panel-title"
            onKeyDown={(event) => event.key === "Escape" && openPanel(null)}
            className="flex max-h-full w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-2xl border border-amber-400/20 bg-[#140c06] p-6 text-white shadow-2xl"
          >
            <h2 id="panel-title" className="text-lg font-semibold">
              {titleOf(panel, me.id)}
            </h2>
            {panel.kind === "connect" ? <ConnectHelp code={panel.code} /> : null}
            {panel.kind === "history" ? <HistoryPanel /> : null}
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
                    ? "O teu andar, o histórico e as ligações aos teus PCs são apagados e não se podem recuperar. Podes voltar a entrar quando quiseres, com tudo vazio."
                    : "O andar, o histórico e as ligações desta pessoa são apagados e não se podem recuperar. Ela não consegue voltar a entrar até lhe dares acesso."}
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
