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

export function CopyBox({ label, text }: { label: string; text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // The text stays visible and can be selected by hand.
    }
  };
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-sm text-white/75">
        {label}
        <Button className="px-2 py-1 text-xs" onClick={copy}>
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
      também os números do dia, como os tokens gastos. Fica guardado durante
      90 dias quando cada agente trabalhou, e só tu vês esse histórico no prédio. As conversas e os ficheiros nunca saem
      do teu PC.
    </p>
  );
}
