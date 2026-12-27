"use client";

import { useState, useSyncExternalStore, type FormEvent } from "react";
import { callApi, messageOf } from "@building/lib/client";
import { Button, EntrancePage, ErrorText, Field } from "./ui";

const subscribe = (onChange: () => void) => {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
};

/** The code comes after "#", which browsers never send to the server. */
export function JoinForm() {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash.slice(1), () => null);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (hash === null) return null;

  const isReturn = hash.startsWith("regresso-");
  const code = isReturn ? hash.slice("regresso-".length) : hash;
  if (!code) {
    return (
      <EntrancePage title="Convite incompleto">
        <p className="text-sm text-white/75">Abre o link completo que recebeste.</p>
      </EntrancePage>
    );
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await callApi("/api/join", "POST", isReturn ? { code } : { code, name });
      window.location.replace("/");
    } catch (failure) {
      setError(messageOf(failure));
      setBusy(false);
    }
  };

  return (
    <EntrancePage title={isReturn ? "Que bom ver-te de volta" : "Tens um convite para o prédio"}>
      <form className="flex flex-col gap-4" onSubmit={submit}>
        {isReturn ? null : (
          <>
            <p className="text-sm text-white/75">
              Vais ter um andar com o teu nome, que as pessoas do prédio podem ver. Mostrar os teus agentes é opcional.
            </p>
            <Field
              label="O teu nome"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={40}
              autoComplete="nickname"
              required
              autoFocus
            />
          </>
        )}
        <ErrorText>{error}</ErrorText>
        <Button type="submit" disabled={busy}>
          {busy ? "A entrar…" : "Entrar"}
        </Button>
      </form>
    </EntrancePage>
  );
}
