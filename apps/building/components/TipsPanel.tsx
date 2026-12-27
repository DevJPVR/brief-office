"use client";

import { useCallback, useEffect, useState } from "react";
import { callApi, messageOf } from "@building/lib/client";
import { MAX_TIP_TEXT, MAX_TIP_TITLE } from "@building/lib/limits";
import { searchTips, type Tip } from "@building/lib/tips";
import { Button, ErrorText, FIELD, PRIMARY, useCopy } from "./ui";

function TipCard({ tip, canRemove, busy, onMark, onRemove }: {
  tip: Tip;
  canRemove: boolean;
  busy: boolean;
  onMark: () => void;
  onRemove: () => void;
}) {
  const { copied, copy } = useCopy();
  const [sure, setSure] = useState(false);
  return (
    <li className="flex flex-col gap-2 rounded-lg bg-black/40 p-3 text-sm">
      <h3 className="font-semibold break-words">{tip.title}</h3>
      <p className="max-h-48 overflow-y-auto rounded-md bg-black/40 p-2 break-words whitespace-pre-wrap text-white/85" tabIndex={0}>
        {tip.text}
      </p>
      <p className="text-xs text-white/60">{tip.author.name}</p>
      <div className="flex flex-wrap gap-2">
        <Button className="px-2 py-1 text-xs" onClick={() => void copy(tip.text)}>{copied ? "Copiado" : "Copiar"}</Button>
        <Button
          disabled={busy}
          aria-pressed={tip.usefulToMe}
          className={`px-2 py-1 text-xs ${tip.usefulToMe ? "border-[#93da43] bg-[#0d423a]" : ""}`}
          onClick={onMark}
        >
          Deu-me jeito{tip.useful > 0 ? ` (${tip.useful})` : ""}
        </Button>
        {canRemove ? (
          <Button
            disabled={busy}
            className="border-red-400/30 px-2 py-1 text-xs text-red-100 hover:border-red-300/60"
            onClick={() => (sure ? onRemove() : setSure(true))}
            onBlur={() => setSure(false)}
          >
            {sure ? "Apagar mesmo?" : "Apagar"}
          </Button>
        ) : null}
      </div>
    </li>
  );
}

export function TipsPanel({ me }: { me: { id: string; isAdmin: boolean } }) {
  const [tips, setTips] = useState<Tip[] | null>(null);
  const [query, setQuery] = useState("");
  const [writing, setWriting] = useState(false);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => setTips((await callApi<{ tips: Tip[] }>("/api/tips", "GET")).tips), []);
  useEffect(() => {
    let current = true;
    callApi<{ tips: Tip[] }>("/api/tips", "GET")
      .then((result) => current && setTips(result.tips))
      .catch((failure) => current && setError(messageOf(failure)));
    return () => {
      current = false;
    };
  }, []);

  const act = async (action: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
      await load();
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  };
  const add = () =>
    act(async () => {
      await callApi("/api/tips", "POST", { title, text });
      setTitle("");
      setText("");
      setWriting(false);
      setQuery("");
    });
  const found = searchTips(tips ?? [], query);
  return (
    <>
      <p className="text-sm text-white/75">Prompts e formas de trabalhar que resultaram. Toda a gente do prédio os vê.</p>
      {writing ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void add();
          }}
        >
          <input
            autoFocus
            aria-label="Para que serve?"
            placeholder="Para que serve? Ex.: rever textos em português"
            value={title}
            maxLength={MAX_TIP_TITLE}
            onChange={(event) => setTitle(event.target.value)}
            className={FIELD}
          />
          <textarea
            aria-label="O prompt ou a explicação"
            placeholder="O prompt ou a explicação. Não incluas palavras-passe nem dados de clientes."
            rows={6}
            value={text}
            maxLength={MAX_TIP_TEXT}
            onChange={(event) => setText(event.target.value)}
            className={FIELD}
          />
          <div className="flex gap-2">
            <Button type="submit" disabled={busy || !title.trim() || !text.trim()} className={PRIMARY}>Guardar para todos</Button>
            <Button onClick={() => setWriting(false)}>Cancelar</Button>
          </div>
        </form>
      ) : (
        <div className="flex gap-2">
          <input
            type="search"
            aria-label="Procurar truques"
            placeholder="Procurar"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className={FIELD}
          />
          <Button className={`shrink-0 ${PRIMARY}`} onClick={() => setWriting(true)}>Juntar um truque</Button>
        </div>
      )}
      <ErrorText>{error}</ErrorText>
      {!tips && !error ? <p className="text-sm text-white/60">A carregar…</p> : null}
      {tips && found.length === 0 ? (
        <p className="text-sm text-white/60">{tips.length === 0 ? "Ainda não há truques. Queres deixar o primeiro?" : "Nada com essas palavras."}</p>
      ) : null}
      <ul className="flex flex-col gap-2">
        {found.map((tip) => (
          <TipCard
            key={tip.id}
            tip={tip}
            canRemove={tip.author.id === me.id || me.isAdmin}
            busy={busy}
            onMark={() => void act(() => callApi(`/api/tips/${tip.id}`, "POST", { useful: !tip.usefulToMe }))}
            onRemove={() => void act(() => callApi(`/api/tips/${tip.id}`, "DELETE"))}
          />
        ))}
      </ul>
    </>
  );
}
