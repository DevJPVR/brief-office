/** What people say about themselves, for colleagues who wonder whether to interrupt. */
export const PRESENCE_MODES = ["free", "focus", "meeting"] as const;
export type PresenceMode = (typeof PRESENCE_MODES)[number];
export type Presence = { mode: PresenceMode; text: string };

export const MAX_PRESENCE_TEXT = 80;
export const PRESENCE_LABELS: Record<PresenceMode, string> = {
  free: "Disponível",
  focus: "Não interromper",
  meeting: "Em reunião",
};

export const presenceLine = ({ mode, text }: Presence) =>
  text ? `${PRESENCE_LABELS[mode]} · ${text}` : PRESENCE_LABELS[mode];
