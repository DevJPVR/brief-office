"use client";

import { useCallback, useEffect, useState } from "react";
import { callApi, messageOf } from "@building/lib/client";
import { MAX_WEEK_ITEMS, MAX_WEEK_PROJECT, MAX_WEEK_TEXT } from "@building/lib/limits";
import { byProject, weekAsText, type WeekItem, type WeekView } from "@building/lib/week";
import { Button, ErrorText, FIELD, PRIMARY, useCopy } from "./ui";

type Which = "this" | "last";
const dayLabel = new Intl.DateTimeFormat("pt-PT", { day: "numeric", month: "long", timeZone: "UTC" });
const titleOf = (week: string) => `Semana de ${dayLabel.format(Date.parse(week))}`;

function MyPart({ view, meId, busy, onShare }: {
  view: WeekView;
  meId: string;
  busy: boolean;
  onShare: (items: WeekItem[]) => void;
}) {
  const shared = view.parts.find(({ id }) => id === meId)?.items ?? null;
  const [rows, setRows] = useState<(WeekItem & { key: number })[]>(() => {
    const start = shared ?? view.suggestions.map((project) => ({ project, text: "" }));
    return (start.length > 0 ? start : [{ project: "", text: "" }]).slice(0, MAX_WEEK_ITEMS).map((item, key) => ({ ...item, key }));
  });
  const change = (key: number, part: Partial<WeekItem>) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...part } : row)));
  const filled = rows.filter(({ project, text }) => project.trim() && text.trim());
  const unfinished = rows.some(({ project, text }) => text.trim() && !project.trim());
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">A minha parte</h3>
      <p className="text-xs text-white/60">
        Os projetos sugeridos são os dos teus agentes. Só é partilhado o que escreveres aqui; linhas sem texto ficam de fora.
      </p>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          onShare(filled.map(({ project, text }) => ({ project, text })));
        }}
      >
        {rows.map(({ key, project, text }, index) => (
          <div key={key} className="flex flex-col gap-2 rounded-lg bg-black/40 p-3">
            <div className="flex gap-2">
              <input
                aria-label={`Projeto ${index + 1}`}
                placeholder="Projeto"
                value={project}
                maxLength={MAX_WEEK_PROJECT}
                onChange={(event) => change(key, { project: event.target.value })}
                className={FIELD}
              />
              <Button
                aria-label={`Tirar o projeto ${index + 1}`}
                onClick={() => setRows((current) => current.filter((row) => row.key !== key))}
              >
                Tirar
              </Button>
            </div>
            <textarea
              aria-label={`O que avançou no projeto ${index + 1}`}
              placeholder="O que avançou?"
              rows={2}
              value={text}
              maxLength={MAX_WEEK_TEXT}
              onChange={(event) => change(key, { text: event.target.value })}
              className={FIELD}
            />
          </div>
        ))}
        {unfinished ? <p className="text-xs text-[#ffc266]">Falta o nome de um projeto. Essa linha não é partilhada.</p> : null}
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={rows.length >= MAX_WEEK_ITEMS}
            onClick={() => setRows((current) => [...current, { project: "", text: "", key: Math.max(-1, ...current.map((row) => row.key)) + 1 }])}
          >
            Juntar projeto
          </Button>
          <Button type="submit" disabled={busy || filled.length === 0} className={PRIMARY}>
            {shared ? "Atualizar" : "Partilhar com a equipa"}
          </Button>
          {shared ? <Button disabled={busy} onClick={() => onShare([])}>Deixar de partilhar</Button> : null}
        </div>
      </form>
    </section>
  );
}

export function WeekPanel({ meId, onMeet }: { meId: string; onMeet: (which: Which) => void }) {
  const [which, setWhich] = useState<Which>("this");
  const [result, setResult] = useState<{ which: Which; view: WeekView; version: number } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { copied, copy } = useCopy();

  const load = useCallback(async (wanted: Which) => {
    const view = await callApi<WeekView>(`/api/week?which=${wanted}`, "GET");
    setResult((current) => ({ which: wanted, view, version: (current?.version ?? 0) + 1 }));
    setError("");
  }, []);
  useEffect(() => {
    let current = true;
    callApi<WeekView>(`/api/week?which=${which}`, "GET")
      .then((view) => current && setResult((old) => ({ which, view, version: (old?.version ?? 0) + 1 })))
      .catch((failure) => current && setError(messageOf(failure)));
    return () => {
      current = false;
    };
  }, [which]);

  const view = result?.which === which ? result.view : null;
  const share = async (items: WeekItem[]) => {
    if (!view || busy) return;
    setBusy(true);
    setError("");
    try {
      await callApi("/api/week", "POST", { week: view.week, items });
      await load(which);
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  };
  const projects = byProject(view?.parts ?? []);
  return (
    <>
      <div className="flex gap-2" role="group" aria-label="Semana">
        {(["this", "last"] as const).map((option) => (
          <Button
            key={option}
            aria-pressed={option === which}
            className={option === which ? "border-[#93da43] bg-[#0d423a]" : ""}
            onClick={() => {
              setError("");
              setWhich(option);
            }}
          >
            {option === "this" ? "Esta semana" : "Semana passada"}
          </Button>
        ))}
      </div>
      <ErrorText>{error}</ErrorText>
      {!view && !error ? <p className="text-sm text-white/60">A carregar…</p> : null}
      {view ? (
        <>
          <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold">{titleOf(view.week)}</h3>
              {projects.length > 0 ? (
                <span className="flex shrink-0 gap-2">
                  <Button className="px-2 py-1 text-xs" onClick={() => void copy(weekAsText(titleOf(view.week), view.parts))}>
                    {copied ? "Copiado" : "Copiar resumo"}
                  </Button>
                  <Button className={`px-2 py-1 text-xs ${PRIMARY}`} onClick={() => onMeet(which)}>Fazer a reunião</Button>
                </span>
              ) : null}
            </div>
            {projects.length === 0 ? <p className="text-sm text-white/60">Ainda ninguém partilhou nada desta semana.</p> : null}
            {projects.map(({ project, lines }) => (
              <div key={project} className="rounded-lg bg-black/40 p-3 text-sm">
                <h4 className="font-semibold break-words text-[#b4e979]">{project}</h4>
                <ul className="mt-1 flex flex-col gap-1">
                  {lines.map(({ name, text }, index) => (
                    <li key={index} className="break-words whitespace-pre-wrap">
                      {text} <span className="text-xs text-white/60">{name}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
          {/* What was saved starts the fields again. */}
          <MyPart key={result!.version} view={view} meId={meId} busy={busy} onShare={(items) => void share(items)} />
        </>
      ) : null}
    </>
  );
}
