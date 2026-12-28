import type { FurnitureSeed } from "@/features/retro-office/core/types";

/** What a page needs to offer its own furniture editor around the office. */
export type EditorTools = {
  /** Types that can be placed. */
  types: string[];
  /** The type waiting for a click on the floor. */
  placing: string | null;
  selected: { type: string } | null;
  place: (type: string) => void;
  cancel: () => void;
  move: (dx: number, dy: number) => void;
  rotate: (degrees: number) => void;
  remove: () => void;
  /** The office as it is now. */
  layout: () => FurnitureSeed[];
};
