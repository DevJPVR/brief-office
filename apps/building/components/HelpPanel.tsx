"use client";

import { useState } from "react";
import type { Floor } from "@building/lib/service";
import { MAX_HELP_TEXT } from "@building/lib/limits";
import { Button, FIELD, PRIMARY, timeAgo } from "./ui";

const list = new Intl.ListFormat("pt-PT", { type: "conjunction" });

const helpersLine = (names: string[]) =>
  names.length === 0 ? "Ainda ninguém respondeu." : `Vai ajudar: ${list.format(names)}.`;

export function HelpPanel({ floors, meId, busy, onAsk, onOffer }: {
  floors: Floor[];
  meId: string;
  busy: boolean;
  onAsk: (text: string | null) => void;
  onOffer: (ownerId: string, at: number, helping: boolean) => void;
}) {
  const [text, setText] = useState("");
  const mine = floors.find(({ id }) => id === meId)?.help;
  const others = floors
    .filter(({ id, help }) => id !== meId && help)
    .sort((a, b) => a.help!.at - b.help!.at);
  return (
    <>
      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">O meu pedido</h3>
        {mine ? (
          <div className="flex flex-col gap-2 rounded-lg bg-black/40 p-3 text-sm">
            <p className="break-words whitespace-pre-wrap">{mine.text}</p>
            <p className="text-xs text-[#b4e979]">{helpersLine(mine.helpers.map(({ name }) => name))}</p>
            <Button disabled={busy} className="self-start" onClick={() => onAsk(null)}>Já está resolvido</Button>
          </div>
        ) : (
          <form
            className="flex flex-col gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (text.trim()) onAsk(text);
            }}
          >
            <textarea
              aria-label="Em que precisas de ajuda?"
              rows={3}
              value={text}
              maxLength={MAX_HELP_TEXT}
              placeholder="Alguém me ajuda a rever o texto da campanha?"
              onChange={(event) => setText(event.target.value)}
              className={FIELD}
            />
            <Button type="submit" disabled={busy || !text.trim()} className={`self-start ${PRIMARY}`}>Pedir ajuda</Button>
          </form>
        )}
      </section>
      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">Quem precisa de ajuda</h3>
        {others.length === 0 ? <p className="text-sm text-white/60">Ninguém, por agora.</p> : null}
        <ul className="flex flex-col gap-2">
          {others.map(({ id, name, help }) => {
            const helping = help!.helpers.some((helper) => helper.id === meId);
            return (
              <li key={id} className="flex flex-col gap-2 rounded-lg bg-black/40 p-3 text-sm">
                <p className="flex justify-between gap-3">
                  <span className="min-w-0 truncate font-semibold">{name}</span>
                  <span className="shrink-0 text-xs text-white/60">{timeAgo(help!.at)}</span>
                </p>
                <p className="break-words whitespace-pre-wrap">{help!.text}</p>
                <p className="text-xs text-[#b4e979]">{helpersLine(help!.helpers.map((helper) => (helper.id === meId ? "Tu" : helper.name)))}</p>
                <Button
                  disabled={busy}
                  aria-label={helping ? `Já não posso ajudar ${name}` : `Eu ajudo ${name}`}
                  className={`self-start ${helping ? "" : PRIMARY}`}
                  onClick={() => onOffer(id, help!.at, !helping)}
                >
                  {helping ? "Já não posso" : "Eu ajudo"}
                </Button>
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
