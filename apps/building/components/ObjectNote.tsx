import { useEffect } from "react";
import type { FloorAgent } from "@building/lib/service";
import { sayTokens } from "@building/lib/talk";
import { PRESENCE_LABELS, type Presence } from "@building/lib/presence";
import { Button } from "./ui";

export type Note = { title: string; lines: string[] };

const NOTE_MS = 8_000;

const count = (amount: number | undefined, one: string, many: string) =>
  amount ? [`${amount} ${amount === 1 ? one : many}`] : [];

export const personNote = (name: string, { mode, text }: Presence): Note => ({
  title: name,
  lines: [PRESENCE_LABELS[mode], ...(text ? [text] : [])],
});

export const deskNote = (agent: FloorAgent | undefined): Note => {
  if (!agent) return { title: "Secretária livre", lines: ["Ninguém trabalha aqui."] };
  const { today } = agent;
  const day = today
    ? [...(today.tokens ? [sayTokens(today.tokens)] : []), ...count(today.files, "ficheiro alterado", "ficheiros alterados")]
    : [];
  return {
    title: agent.name,
    lines: [agent.waiting ? "À espera da tua resposta" : agent.status === "working" ? "A trabalhar" : "Parado", day.length > 0 ? `Hoje: ${day.join(", ")}` : "Ainda sem atividade hoje"],
  };
};

/** What an object on the floor has to say. Goes away on its own. */
export function ObjectNote({ note, onClose }: { note: Note | null; onClose: () => void }) {
  useEffect(() => {
    if (!note) return;
    const timer = window.setTimeout(onClose, NOTE_MS);
    return () => window.clearTimeout(timer);
  }, [note, onClose]);
  return (
    <div role="status" className="pointer-events-none absolute inset-x-3 bottom-4 z-30 flex justify-center">
      {note ? (
        <div className="pointer-events-auto flex max-w-sm items-start gap-4 rounded-xl border border-white/10 bg-[#0a1d1a]/95 p-4 text-white shadow-2xl">
          <div className="min-w-0">
            <p className="truncate font-semibold">{note.title}</p>
            {note.lines.map((line) => (
              <p key={line} className="text-sm text-white/75">{line}</p>
            ))}
          </div>
          <Button className="px-2 py-1 text-xs" onClick={onClose}>Fechar</Button>
        </div>
      ) : null}
    </div>
  );
}
