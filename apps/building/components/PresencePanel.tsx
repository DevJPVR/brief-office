"use client";

import { useState } from "react";
import { twMerge as cn } from "tailwind-merge";
import { MAX_PRESENCE_TEXT, PRESENCE_LABELS, PRESENCE_MODES, type Presence } from "@building/lib/presence";
import { Button, FIELD, PRIMARY } from "./ui";

export function PresencePanel({ presence, busy, onChange }: {
  presence: Presence | null;
  busy: boolean;
  onChange: (change: Presence | { mode: null }) => void;
}) {
  const [mode, setMode] = useState(presence?.mode ?? "free");
  const [text, setText] = useState(presence?.text ?? "");
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        onChange({ mode, text });
      }}
    >
      <p className="text-sm text-white/75">Os teus colegas vêem isto no teu andar. Apaga-se sozinho ao fim de 12 horas.</p>
      <fieldset className="grid gap-2 sm:grid-cols-3">
        <legend className="mb-2 text-sm font-semibold">Como estás?</legend>
        {PRESENCE_MODES.map((option) => (
          <label
            key={option}
            className={cn(
              "flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm has-focus-visible:outline-2 has-focus-visible:outline-[#93da43]",
              option === mode ? "border-[#93da43] bg-[#0d423a]" : "border-white/15 bg-white/5",
            )}
          >
            <input type="radio" name="mode" className="accent-[#93da43]" checked={option === mode} onChange={() => setMode(option)} />
            {PRESENCE_LABELS[option]}
          </label>
        ))}
      </fieldset>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        Em que estás?
        <input
          value={text}
          maxLength={MAX_PRESENCE_TEXT}
          placeholder="A fechar a proposta do site"
          onChange={(event) => setText(event.target.value)}
          className={FIELD}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy} className={PRIMARY}>Guardar</Button>
        {presence ? <Button disabled={busy} onClick={() => onChange({ mode: null })}>Apagar o meu estado</Button> : null}
      </div>
    </form>
  );
}
