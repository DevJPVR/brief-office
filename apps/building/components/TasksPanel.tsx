"use client";

import { useEffect, useState } from "react";
import { callApi, messageOf } from "@building/lib/client";
import { toColumns, type TasksView } from "@building/lib/tasks";
import { ErrorText } from "./ui";

const REFRESH_MS = 60_000;
const day = new Intl.DateTimeFormat("pt-PT", { day: "numeric", month: "short" });

const messageFor = (view: TasksView, mine: boolean) => {
  if (view.state === "off") return "O prédio ainda não está ligado ao ClickUp.";
  if (view.state === "private") return "As tarefas de cada pessoa só aparecem no quadro dela.";
  if (view.state === "unknown") return `Não encontrei ${mine ? "o teu email" : "o email desta pessoa"} no ClickUp.`;
  return view.tasks.length === 0 ? "Sem tarefas por fazer no ClickUp." : "";
};

/** The board of a floor: the ClickUp tasks of its person. Changes are made in ClickUp. */
export function TasksPanel({ ownerId, mine }: { ownerId: string; mine: boolean }) {
  const [view, setView] = useState<TasksView | null>(null);
  const [error, setError] = useState("");
  const [openedAt] = useState(() => new Date().setHours(0, 0, 0, 0));
  useEffect(() => {
    let current = true;
    const load = () =>
      callApi<TasksView>(`/api/tasks/${ownerId}`, "GET")
        .then((next) => {
          if (!current) return;
          setView(next);
          setError("");
        })
        .catch((failure) => current && setError(messageOf(failure)));
    void load();
    const timer = window.setInterval(() => document.visibilityState === "visible" && void load(), REFRESH_MS);
    return () => {
      current = false;
      window.clearInterval(timer);
    };
  }, [ownerId]);
  const message = view ? messageFor(view, mine) : "";
  return (
    <>
      <ErrorText>{error}</ErrorText>
      {!view && !error ? <p className="text-sm text-white/60">A carregar…</p> : null}
      {message ? <p className="text-sm text-white/75">{message}</p> : null}
      {view?.state === "ready" && view.tasks.length > 0 ? (
        <>
          <p className="text-xs text-white/60">Clica numa tarefa para a abrir no ClickUp. As mudanças fazem-se lá.</p>
          <div className="flex shrink-0 flex-col gap-4 sm:flex-row sm:overflow-x-auto sm:pb-2" tabIndex={0} role="group" aria-label="Quadro de tarefas">
            {toColumns(view.tasks).map(({ status, tasks }) => (
              <section key={status} className="flex flex-col gap-2 rounded-xl bg-black/30 p-3 sm:w-64 sm:shrink-0">
                <h3 className="flex justify-between gap-2 text-sm font-semibold text-[#b4e979]">
                  <span className="min-w-0 break-words first-letter:uppercase">{status || "Sem estado"}</span>
                  <span className="text-white/60">{tasks.length}</span>
                </h3>
                <ul className="flex flex-col gap-2">
                  {tasks.map(({ id, title, place, url, due }) => (
                    <li key={id}>
                      <a
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        className="block rounded-lg border border-white/10 bg-white/5 p-2 text-sm hover:border-[#93da43]/70 focus-visible:outline-2 focus-visible:outline-[#93da43]"
                      >
                        <span className="block break-words">{title}</span>
                        <span className="mt-1 block text-xs break-words text-white/60">{place}</span>
                        {due ? (
                          <span className={`block text-xs ${due < openedAt ? "font-semibold text-[#ffc266]" : "text-white/60"}`}>
                            {due < openedAt ? "Atrasada: " : "Até "}{day.format(due)}
                          </span>
                        ) : null}
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          {view.more ? <p className="text-xs text-white/60">Há mais tarefas. Vê as restantes no ClickUp.</p> : null}
        </>
      ) : null}
    </>
  );
}
