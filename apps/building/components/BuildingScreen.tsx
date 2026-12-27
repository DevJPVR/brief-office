"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiError, callApi, messageOf } from "@building/lib/client";
import type { BuildingView, Floor } from "@building/lib/service";
import { twMerge as cn } from "tailwind-merge";
import { OfficeScene } from "./OfficeScene";
import { Button, CopyBox, EntrancePage, ErrorText } from "./ui";

const REFRESH_MS = 10_000;
const ATRIUM = "atrio";

type Panel =
  | { kind: "invite"; title: string; note: string; link: string }
  | { kind: "connect"; code: string }
  | { kind: "remove"; floor: Floor };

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
        Escolhes no terminal que projetos aparecem e com que nome. Só é enviado esse nome e se o agente está a
        trabalhar ou parado.
      </p>
    </>
  );
}

export function BuildingScreen() {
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
  const agents = useMemo(
    () => floor?.agents ?? view?.floors.flatMap((entry) => entry.agents.map((agent) => ({ ...agent, id: `${entry.id}-${agent.id}` }))) ?? [],
    [floor, view],
  );

  if (access === "out") {
    return (
      <EntrancePage title="Este prédio é só para convidados">
        <p className="text-sm text-white/75">Para entrar, abre o link de convite que o dono do prédio te enviou.</p>
      </EntrancePage>
    );
  }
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
  const createLink = (returning?: Floor) =>
    act(async () => {
      const { code } = await callApi<{ code: string }>("/api/invites", "POST", returning ? { memberId: returning.id } : {});
      openPanel({
        kind: "invite",
        title: returning ? `Link de regresso para ${returning.name}` : "Convite",
        note: returning
          ? "Dá acesso ao andar desta pessoa noutro browser. Serve uma vez e dura 24 horas."
          : "Envia este link a uma pessoa. Serve uma vez e dura 24 horas.",
        link: `${window.location.origin}/convite#${returning ? "regresso-" : ""}${code}`,
      });
    });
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

  const { me, floors } = view;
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
        {me.isOwner ? <Button disabled={busy} onClick={() => void createLink()}>Convidar</Button> : null}
        {floor && me.isOwner && !mine ? (
          <Button disabled={busy} onClick={() => void createLink(floor)}>Link de regresso</Button>
        ) : null}
        {floor && !floor.isOwner && (me.isOwner || mine) ? (
          <Button
            disabled={busy}
            className="border-red-400/30 bg-red-950/30 text-red-100 hover:border-red-300/60"
            onClick={() => openPanel({ kind: "remove", floor })}
          >
            {mine ? "Sair do prédio" : `Remover ${floor.name}`}
          </Button>
        ) : null}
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
              {panel.kind === "invite"
                ? panel.title
                : panel.kind === "connect"
                  ? "Ligar os meus agentes"
                  : panel.floor.id === me.id
                    ? "Sair do prédio?"
                    : `Remover ${panel.floor.name}?`}
            </h2>
            {panel.kind === "invite" ? (
              <>
                <p className="text-sm text-white/75">{panel.note}</p>
                <CopyBox label="Link" text={panel.link} />
              </>
            ) : null}
            {panel.kind === "connect" ? <ConnectHelp code={panel.code} /> : null}
            {panel.kind === "remove" ? (
              <>
                <p className="text-sm text-white/75">
                  O andar e a ligação aos agentes são apagados. Para voltar é preciso um convite novo.
                </p>
                <Button disabled={busy} className="border-red-400/40 bg-red-950/40 text-red-100" onClick={() => void remove(panel.floor)}>
                  {panel.floor.id === me.id ? "Sair" : "Remover"}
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
