"use client";

import { useState } from "react";
import { twMerge as cn } from "tailwind-merge";
import { makeInstaller, type System } from "@building/lib/installer";
import { Button, CopyBox, PRIMARY, PrivacyNote } from "./ui";

const SYSTEMS: { id: System; label: string }[] = [
  { id: "mac", label: "Mac" },
  { id: "windows", label: "Windows" },
];
/** Where the installed program shows its page. Has to match PORT in connector/background.js. */
const SETTINGS_PAGE = "http://127.0.0.1:47821";

const STEPS: Record<System, string[]> = {
  mac: [
    "Abre a pasta Transferências, abre o ficheiro .zip se ainda estiver fechado, e faz duplo clique em “Instalar agentes”.",
    "O Mac avisa que não conhece o programa. Fecha o aviso, abre Definições do Sistema › Privacidade e Segurança e, em baixo, carrega em “Abrir mesmo assim”.",
    "Abre-se uma janela a instalar e, no fim, uma página onde escolhes os projetos a mostrar.",
  ],
  windows: [
    "Abre a pasta Transferências e faz duplo clique em “Instalar agentes”.",
    "Se o Windows mostrar um aviso, carrega em “Mais informações” e depois em “Executar mesmo assim”.",
    "Abre-se uma janela a instalar e, no fim, uma página onde escolhes os projetos a mostrar.",
  ],
};

export function ConnectHelp({ code }: { code: string }) {
  const { origin } = window.location;
  const [system, setSystem] = useState<System>(() => (/windows/i.test(navigator.userAgent) ? "windows" : "mac"));
  const command = `curl -fsSL ${origin}/connect.cjs -o connect.cjs && node connect.cjs ${origin} ${code}`;
  // Windows PowerShell 5 has no "&&", and its "curl" is a different command.
  const windows = `curl.exe -fsSL ${origin}/connect.cjs -o connect.cjs; node connect.cjs ${origin} ${code}`;

  const download = () => {
    const { name, file } = makeInstaller(system, origin, code);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = name;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  };

  return (
    <>
      <p className="text-sm text-white/75">
        Instala uma vez no PC onde usas o Claude Code, no terminal ou no separador Code da app Claude. Depois arranca
        sozinho com o PC.
      </p>
      <div className="flex gap-2" role="group" aria-label="Sistema do PC">
        {SYSTEMS.map(({ id, label }) => (
          <Button
            key={id}
            aria-pressed={id === system}
            className={cn("flex-1", id === system && "border-[#93da43] bg-[#0d423a]")}
            onClick={() => setSystem(id)}
          >
            {label}
          </Button>
        ))}
      </div>
      <Button className={PRIMARY} onClick={download}>
        Descarregar para {system === "mac" ? "Mac" : "Windows"}
      </Button>
      <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm text-white/85">
        {STEPS[system].map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <p className="text-sm text-white/75">
        O instalador é só teu, serve uma vez e dura 15 minutos. Podes ligar até 5 PCs.
      </p>
      <p className="text-sm text-white/75">
        Já instalaste neste PC?{" "}
        <a className="text-[#b4e979] underline" href={SETTINGS_PAGE} target="_blank" rel="noreferrer">
          Mudar os projetos que mostro
        </a>
      </p>
      <details className="text-sm text-white/75">
        <summary className="cursor-pointer">Prefiro usar o terminal</summary>
        <div className="mt-3 flex flex-col gap-3">
          <p>Precisa do Node.js 20 ou superior, e só funciona enquanto a janela estiver aberta.</p>
          <CopyBox label="macOS ou Linux" text={command} />
          <CopyBox label="Windows (PowerShell)" text={windows} />
        </div>
      </details>
      <PrivacyNote />
    </>
  );
}
