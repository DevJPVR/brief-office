import { RETRO_THEME, type OfficeTheme } from "@/features/retro-office/core/theme";

/** Colours of the building, shared by the pages and the 3D scenes. */
export const LOOK = {
  night: "#06110f",
  deep: "#0a1d1a",
  green: "#0d423a",
  lime: "#93da43",
  limeSoft: "#b4e979",
  pale: "#eef5ee",
};

/** The building's version of the office: dark, with lit edges. */
export const NIGHT_THEME: OfficeTheme = {
  ...RETRO_THEME,
  background: LOOK.night,
  ground: "#081714",
  groundInner: "#0a1d1a",
  floor: "#7d918b",
  floorLine: "#0d423a",
  wall: "#0d423a",
  wallEmissive: "#0d423a",
  baseboard: LOOK.lime,
  baseboardGlow: LOOK.lime,
  partition: "#1c5a50",
  tableTop: "#e6eee9",
  tableBase: "#173b35",
  furniture: {
    ...RETRO_THEME.furniture,
    desk_cubicle: "#e6eee9",
    executive_desk: "#dfe9e3",
    chair: "#16302b",
    round_table: "#e6eee9",
    couch: "#1f7a45",
    couch_v: "#8154fc",
    bookshelf: "#17423a",
    computer: "#10201d",
    pingpong: "#1f7a45",
    table_rect: "#dfe9e3",
    fridge: "#c9d6d0",
    water_cooler: "#437570",
    kanban_board: "#e6eee9",
    cabinet: "#dfe9e3",
    lamp: LOOK.limeSoft,
    printer: "#c9d6d0",
  },
  ambient: { color: "#dcebe4", intensity: 0.6 },
  keyLight: { color: "#ffffff", intensity: 0.95 },
  fillLight: { color: LOOK.lime, intensity: 0.35 },
  wallPictures: false,
};

const AGENT_COLORS = ["#38bdf8", "#f59e0b", "#a78bfa", "#34d399", "#f472b6", "#fb7185", "#facc15", "#60a5fa"];

export const hash = (text: string) => {
  let value = 0;
  for (const char of text) value = (value * 31 + char.charCodeAt(0)) >>> 0;
  return value;
};

/** An agent has the same colour in the building view and on its floor. */
export const agentColor = (id: string) => AGENT_COLORS[hash(id) % AGENT_COLORS.length];
