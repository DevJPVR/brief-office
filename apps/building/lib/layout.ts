import type { FurnitureSeed } from "@/features/retro-office/core/types";
import { OBJECTS } from "./objects";
import { BuildingError } from "./records";

export const MAX_LAYOUT_BYTES = 96 * 1024;
export const MAX_LAYOUT_ITEMS = 500;

/** Every other property an object may have, and what it may hold. */
const between = (min: number, max: number) => (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
const PROPERTIES: Record<string, (value: unknown) => boolean> = {
  x: between(-200, 2000),
  y: between(-200, 2000),
  w: between(1, 2000),
  h: between(1, 2000),
  r: between(1, 500),
  facing: between(-360, 360),
  elevation: between(-1, 3),
  vertical: (value) => typeof value === "boolean",
  color: (value) => typeof value === "string" && /^#[0-9a-f]{3,8}$/i.test(value),
  id: (value) => typeof value === "string" && /^[\w-]{1,40}$/.test(value),
};

/** Everyone draws what one person saves, so only known objects get through. */
export const parseLayout = (value: unknown): FurnitureSeed[] => {
  const invalid = () => new BuildingError(400, "Esta decoração não é válida.");
  if (!Array.isArray(value) || value.length === 0) throw invalid();
  if (value.length > MAX_LAYOUT_ITEMS) throw new BuildingError(400, "O andar tem objetos a mais.");
  return value.map((item: unknown) => {
    if (typeof item !== "object" || item === null) throw invalid();
    const { type, ...rest } = item as Record<string, unknown>;
    const known = typeof type === "string" && (type === "wall" || Object.hasOwn(OBJECTS, type));
    if (!known || !("x" in rest) || !("y" in rest)) throw invalid();
    for (const [key, property] of Object.entries(rest)) {
      if (!Object.hasOwn(PROPERTIES, key) || !PROPERTIES[key](property)) throw invalid();
    }
    return { type, ...rest } as FurnitureSeed;
  });
};
