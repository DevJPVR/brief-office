import { useEffect, useState } from "react";
import { callApi, messageOf } from "@building/lib/client";
import type { TasksView } from "@building/lib/tasks";

const REFRESH_MS = 60_000;

/** The ClickUp tasks of the person of a floor, kept up to date while the page is visible. */
export const useTasks = (ownerId: string) => {
  const [view, setView] = useState<TasksView | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    const load = () =>
      callApi<TasksView>(`/api/tasks/${ownerId}`, "GET")
        .then((next) => {
          if (!current) return;
          setView(next);
          setError("");
        })
        .catch((failure) => current && setError(messageOf(failure)));
    void load();
    const timer = window.setInterval(() => document.visibilityState === "visible" && void load(), REFRESH_MS);
    return () => {
      current = false;
      window.clearInterval(timer);
    };
  }, [ownerId]);
  return { view, error };
};
