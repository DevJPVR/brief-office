"use client";

import { useState, useSyncExternalStore } from "react";
import type { Notice } from "@building/lib/notices";
import { Button } from "./ui";

const KEY = "building-notices";
const CHANGED = "building-notices-changed";

const subscribe = (listener: () => void) => {
  window.addEventListener(CHANGED, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(CHANGED, listener);
    window.removeEventListener("storage", listener);
  };
};
const isOn = () => {
  try {
    return "Notification" in window && Notification.permission === "granted" && localStorage.getItem(KEY) === "on";
  } catch {
    return false;
  }
};
const save = (on: boolean) => {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    // Without storage it cannot be remembered, so it stays off.
  }
  window.dispatchEvent(new Event(CHANGED));
};

/** Whether this person wants notices in this browser. */
export const useNoticesOn = () => useSyncExternalStore(subscribe, isOn, () => false);

export const showNotice = ({ tag, title, body }: Notice, onOpen: () => void) => {
  try {
    // The tag keeps two open tabs from showing the same notice twice.
    const notification = new Notification(title, { tag, body });
    notification.onclick = () => {
      window.focus();
      onOpen();
      notification.close();
    };
  } catch {
    // Some phones have the permission but not this way of showing a notice.
  }
};

export function NoticesButton() {
  const on = useNoticesOn();
  const [problem, setProblem] = useState("");
  const toggle = async () => {
    setProblem("");
    if (on) return save(false);
    if (!("Notification" in window)) return setProblem("Este browser não mostra avisos.");
    if ((await Notification.requestPermission()) !== "granted") {
      return setProblem("O browser está a bloquear os avisos deste site. Autoriza-os nas definições do browser.");
    }
    save(true);
    showNotice({ tag: "on", title: "Avisos ligados", body: "Deixa o prédio aberto num separador para os receberes." }, () => {});
  };
  return (
    <div className="flex flex-col gap-1">
      <Button aria-pressed={on} className={on ? "border-[#93da43] bg-[#0d423a]" : ""} onClick={() => void toggle()}>
        {on ? "Avisos ligados" : "Ligar avisos"}
      </Button>
      <p role="status" className="px-1 text-xs text-white/60">
        {problem || (on ? "" : "Quando um agente termina ou alguém precisa de ti.")}
      </p>
    </div>
  );
}
