"use client";

import { useState } from "react";
import type { MyAgent } from "@building/lib/choices";
import { Button } from "./ui";

export type AgentChange = { project: string; name: string } | { project: string; hidden: boolean };

function AgentRow({ agent, busy, onChange }: {
  agent: MyAgent;
  busy: boolean;
  onChange: (change: AgentChange) => void;
}) {
  const [name, setName] = useState(agent.name);
  const { project } = agent;
  const changed = name.trim() !== agent.name;
  return (
    <li className="flex flex-col gap-1 rounded-lg bg-black/40 p-3">
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (changed) onChange({ project, name });
        }}
      >
        <input
          aria-label={`Nome de ${agent.name}`}
          value={name}
          maxLength={36}
          onChange={(event) => setName(event.target.value)}
          className="min-w-0 flex-1 basis-40 rounded-lg border border-white/15 bg-[#06110f] px-3 py-2 text-sm text-white focus-visible:outline-2 focus-visible:outline-[#93da43]"
        />
        <Button type="submit" disabled={busy || !changed}>Guardar</Button>
        <Button
          disabled={busy}
          aria-label={`Remover ${agent.name}`}
          className="border-red-400/30 text-red-100 hover:border-red-300/60"
          onClick={() => onChange({ project, hidden: true })}
        >
          Remover
        </Button>
      </form>
      <p className="text-xs text-white/60">
        {agent.open ? "ligado agora" : "sem sessões abertas"}
        {agent.name === project ? "" : ` · no PC chama-se ${project}`}
      </p>
    </li>
  );
}

export function AgentsPanel({ agents, busy, onChange }: {
  agents: MyAgent[];
  busy: boolean;
  onChange: (change: AgentChange) => void;
}) {
  const shown = agents.filter(({ hidden }) => !hidden);
  const removed = agents.filter(({ hidden }) => hidden);
  return (
    <>
      <p className="text-sm text-white/75">
        Muda o nome de um agente ou remove-o do prédio para toda a gente. A sessão no teu PC continua a funcionar.
      </p>
      {shown.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {shown.map((agent) => (
            // A new name from the server starts the field again.
            <AgentRow key={`${agent.project}\n${agent.name}`} agent={agent} busy={busy} onChange={onChange} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-white/60">Não tens agentes no prédio agora. Aparecem aqui quando abrires uma sessão.</p>
      )}
      {removed.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">Removidos</h3>
          <p className="text-xs text-white/60">Não voltam a aparecer sozinhos, mesmo que abras uma sessão nova.</p>
          <ul className="flex flex-col gap-2">
            {removed.map(({ project }) => (
              <li key={project} className="flex items-center justify-between gap-3 text-sm">
                <span className="min-w-0 truncate">{project}</span>
                <Button
                  disabled={busy}
                  aria-label={`Voltar a mostrar ${project}`}
                  className="shrink-0"
                  onClick={() => onChange({ project, hidden: false })}
                >
                  Voltar a mostrar
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
