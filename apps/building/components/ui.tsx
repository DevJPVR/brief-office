"use client";

import { useState, type ComponentProps, type ReactNode } from "react";
import { twMerge as cn } from "tailwind-merge";
import { BRAND } from "@building/lib/brand";

export function Brand({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      {BRAND.symbol ? (
        <svg viewBox={BRAND.symbol.viewBox} aria-hidden="true" className="h-9 w-auto fill-current">
          <path fillRule="evenodd" d={BRAND.symbol.path} />
        </svg>
      ) : null}
      <span className="text-lg font-bold">{BRAND.name}</span>
    </div>
  );
}

/** For the one thing most people come to do. */
export const PRIMARY = "border-[#93da43] bg-[#93da43] font-semibold text-[#0f2925] hover:border-[#b4e979] hover:bg-[#b4e979]";

const relative = new Intl.RelativeTimeFormat("pt-PT", { numeric: "auto" });
export const timeAgo = (time: number) => {
  const minutes = Math.round((Date.now() - time) / 60_000);
  if (minutes < 1) return "agora mesmo";
  if (minutes < 60) return relative.format(-minutes, "minute");
  const hours = Math.round(minutes / 60);
  return hours < 24 ? relative.format(-hours, "hour") : relative.format(-Math.round(hours / 24), "day");
};

export const FIELD =
  "w-full min-w-0 rounded-lg border border-white/15 bg-[#06110f] px-3 py-2 text-sm font-normal text-white placeholder:text-white/40 focus-visible:outline-2 focus-visible:outline-[#93da43]";

export function Button({ className, ...props }: ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cn(
        "rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm font-medium text-white transition-colors",
        "hover:border-[#93da43]/70 focus-visible:outline-2 focus-visible:outline-[#93da43] disabled:cursor-wait disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

export function EntrancePage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex h-full items-center justify-center bg-[radial-gradient(circle_at_50%_120%,#0d423a,#06110f_70%)] p-4 text-white">
      <section className="flex w-full max-w-sm flex-col gap-4 rounded-2xl border border-white/10 bg-[#0a1d1a] p-6 shadow-2xl">
        <Brand />
        <h1 className="text-xl font-semibold">{title}</h1>
        {children}
      </section>
    </div>
  );
}

export function ErrorText({ children }: { children: ReactNode }) {
  return children ? (
    <p role="alert" className="text-sm text-red-300">
      {children}
    </p>
  ) : null;
}

export const useCopy = () => {
  const [copied, setCopied] = useState(false);
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // The text stays visible and can be selected by hand.
    }
  };
  return { copied, copy };
};

export function CopyBox({ label, text }: { label: string; text: string }) {
  const { copied, copy } = useCopy();
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-sm text-white/75">
        {label}
        <Button className="px-2 py-1 text-xs" onClick={() => void copy(text)}>
          {copied ? "Copiado" : "Copiar"}
        </Button>
      </div>
      <code className="block break-all rounded-lg bg-black/60 p-3 font-mono text-xs text-[#b4e979] select-all">
        {text}
      </code>
    </div>
  );
}

export function PrivacyNote() {
  return (
    <p className="text-xs leading-relaxed text-white/60">
      As pessoas do prédio vêem o teu nome, os nomes que deres aos agentes e se estão a trabalhar. Se deixares, vêem
      também os números do dia, como os tokens gastos. Quando um agente está à espera da tua resposta, só tu ficas a saber. Fica guardado durante
      90 dias quando cada agente trabalhou, e só tu vês esse histórico no prédio. O teu
      estado, os pedidos de ajuda, a tua parte da semana, os truques que escreveres e a decoração do teu andar são vistos por todos. As conversas e os ficheiros nunca saem
      do teu PC.
    </p>
  );
}
