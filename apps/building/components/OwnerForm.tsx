"use client";

import { useState, type FormEvent } from "react";
import { callApi, messageOf } from "@building/lib/client";
import { Button, EntrancePage, ErrorText, Field } from "./ui";

export function OwnerForm() {
  const [key, setKey] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await callApi("/api/owner", "POST", { key: key.trim(), name });
      window.location.replace("/");
    } catch (failure) {
      setError(messageOf(failure));
      setBusy(false);
    }
  };

  return (
    <EntrancePage title="Entrada do dono">
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <Field
          label="O teu nome (na primeira vez)"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={40}
          autoComplete="nickname"
        />
        <Field
          label="Chave de dono"
          type="password"
          value={key}
          onChange={(event) => setKey(event.target.value)}
          autoComplete="current-password"
          required
        />
        <ErrorText>{error}</ErrorText>
        <Button type="submit" disabled={busy}>
          {busy ? "A entrar…" : "Entrar"}
        </Button>
      </form>
    </EntrancePage>
  );
}
