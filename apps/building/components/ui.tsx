"use client";

import { useState, type ComponentProps, type ReactNode } from "react";
import { twMerge as cn } from "tailwind-merge";

export function Button({ className, ...props }: ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cn(
        "rounded-lg border border-amber-400/30 bg-amber-950/30 px-3 py-2 text-sm font-medium text-amber-50 transition-colors",
        "hover:border-amber-300/60 focus-visible:outline-2 focus-visible:outline-amber-300 disabled:cursor-wait disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

export function Field({ label, ...props }: { label: string } & ComponentProps<"input">) {
  return (
    <label className="flex flex-col gap-1 text-sm text-white/75">
      {label}
      <input
        className="rounded-lg border border-white/20 bg-black/50 px-3 py-2 text-base text-white focus-visible:outline-2 focus-visible:outline-amber-300"
        {...props}
      />
    </label>
  );
}

export function EntrancePage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex h-full items-center justify-center bg-[#1a1008] p-4 text-white">
      <section className="flex w-full max-w-sm flex-col gap-4 rounded-2xl border border-amber-400/20 bg-black/70 p-6 shadow-2xl">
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
      <code className="block break-all rounded-lg bg-black/60 p-3 font-mono text-xs text-amber-100 select-all">
        {text}
      </code>
    </div>
  );
}
