import { createContext, useContext } from "react";

/** Colours of the office. Everything not listed here looks the same in every theme. */
export type OfficeTheme = {
  background: string;
  ground: string;
  groundInner: string;
  floor: string;
  floorLine: string;
  wall: string;
  wallEmissive: string;
  /** Strip where the outer walls meet the floor. */
  baseboard: string;
  /** Light given off by that strip. Black for none. */
  baseboardGlow: string;
  partition: string;
  tableTop: string;
  tableBase: string;
  furniture: Record<string, string | null>;
  ambient: { color: string; intensity: number };
  keyLight: { color: string; intensity: number };
  fillLight: { color: string; intensity: number };
  /** Framed pictures and flag pole. */
  wallPictures: boolean;
};

export const RETRO_THEME: OfficeTheme = {
  background: "#1a1008",
  ground: "#263238",
  groundInner: "#1b232a",
  floor: "#c8a97e",
  floorLine: "#a07850",
  wall: "#8d6e63",
  wallEmissive: "#4e342e",
  baseboard: "#0c0c10",
  baseboardGlow: "#000000",
  partition: "#787878",
  tableTop: "#9a6332",
  tableBase: "#5c3520",
  furniture: {
    desk_cubicle: "#8b5e32",
    executive_desk: "#6b3c1a",
    chair: "#4a5568",
    round_table: "#9a6332",
    couch: "#3d5575",
    couch_v: "#5a4870",
    bookshelf: "#5c3520",
    beanbag: null,
    computer: "#363c58",
    pingpong: "#2d6048",
    table_rect: "#7a5028",
    coffee_machine: "#2d2d38",
    fridge: "#505a60",
    water_cooler: "#3a5070",
    whiteboard: "#f4f2ee",
    kanban_board: "#8b5e32",
    cabinet: "#3c4248",
    plant: null,
    lamp: "#c8a060",
    printer: "#404858",
  },
  ambient: { color: "#d8d4c8", intensity: 0.72 },
  keyLight: { color: "#f6f1e6", intensity: 1.1 },
  fillLight: { color: "#7090ff", intensity: 0.4 },
  wallPictures: true,
};

export const OfficeThemeContext = createContext(RETRO_THEME);
export const useOfficeTheme = () => useContext(OfficeThemeContext);
