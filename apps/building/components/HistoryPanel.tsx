"use client";

import { useEffect, useState } from "react";
import { callApi, messageOf } from "@building/lib/client";
import type { Period } from "@building/lib/service";
import { groupHistory } from "@building/lib/history";
import { Button, ErrorText } from "./ui";

const RANGES = [7, 30, 90];

const dayLabel = new Intl.DateTimeFormat("pt-PT", { weekday: "long", day: "numeric", month: "long" });
const timeLabel = new Intl.DateTimeFormat("pt-PT", { hour: "2-digit", minute: "2-digit" });

const duration = (ms: number) => {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) return "menos de 1 min";
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours} h ${minutes % 60} min` : `${minutes} min`;
};

export function HistoryPanel() {
  const [days, setDays] = useState(RANGES[0]);
  const [result, setResult] = useState<{ days: number; periods: Period[] } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    callApi<{ periods: Period[] }>(`/api/history?days=${days}`, "GET")
      .then(({ periods }) => {
        if (!current) return;
        setResult({ days, periods });
        setError("");
      })
      .catch((failure) => current && setError(messageOf(failure)));
    return () => {
      current = false;
    };
  }, [days]);

  const periods = result?.days === days ? result.periods : null;
  return (
    <>
      <p className="text-sm text-white/75">Quando os teus agentes estiveram a trabalhar. Só tu vês isto.</p>
      <div className="flex gap-2" role="group" aria-label="Intervalo">
        {RANGES.map((range) => (
          <Button
            key={range}
            aria-pressed={range === days}
            className={range === days ? "border-amber-300 bg-amber-900/50" : ""}
            onClick={() => setDays(range)}
          >
            {range} dias
          </Button>
        ))}
      </div>
      <ErrorText>{error}</ErrorText>
      {!periods && !error ? <p className="text-sm text-white/60">A carregar…</p> : null}
      {periods?.length === 0 ? (
        <p className="text-sm text-white/60">Ainda não há atividade neste intervalo.</p>
      ) : null}
      {groupHistory(periods ?? []).map((day) => (
        <section key={day.start} className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold first-letter:uppercase">{dayLabel.format(day.start)}</h3>
          <ul className="flex flex-col gap-2">
            {day.agents.map((agent) => (
              <li key={agent.name} className="rounded-lg bg-black/40 p-3 text-sm">
                <div className="flex justify-between gap-3">
                  <span className="min-w-0 truncate font-medium">{agent.name}</span>
                  <span className="shrink-0 tabular-nums text-amber-100">{duration(agent.total)}</span>
                </div>
                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs tabular-nums text-white/60">
                  {agent.periods.map((period) => (
                    <span key={period.since}>
                      {timeLabel.format(period.since)}–{period.ongoing ? "agora" : timeLabel.format(period.until)}
                    </span>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
