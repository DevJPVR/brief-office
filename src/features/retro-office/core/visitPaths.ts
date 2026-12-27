import { CANVAS_H, CANVAS_W } from "@/features/retro-office/core/constants";
import { getItemBounds, ITEM_METADATA } from "@/features/retro-office/core/geometry";
import type { FurnitureItem } from "@/features/retro-office/core/types";

/**
 * Ways through the office fine enough to fit through its doors. The grid in `navigation.ts` is
 * coarser and leaves the kitchen, the gym and other rooms closed off.
 */
const CELL = 10;
/** Room kept between an agent and what it walks past. */
const PADDING = 8;
const COLUMNS = Math.ceil(CANVAS_W / CELL);
const ROWS = Math.ceil(CANVAS_H / CELL);
const STRAIGHT = 10;
const DIAGONAL = 14;
const STEPS = [
  [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1],
] as const;

type Point = { x: number; y: number };
/** 1 where nobody can walk. */
export type WalkMap = Uint8Array;

export const buildWalkMap = (furniture: FurnitureItem[]): WalkMap => {
  const map = new Uint8Array(COLUMNS * ROWS);
  const boxes = furniture
    .filter(({ type }) => ITEM_METADATA[type]?.blocksNavigation)
    .map(getItemBounds);
  for (let row = 0; row < ROWS; row += 1) {
    for (let column = 0; column < COLUMNS; column += 1) {
      const x = (column + 0.5) * CELL;
      const y = (row + 0.5) * CELL;
      const edge = column === 0 || row === 0 || column === COLUMNS - 1 || row === ROWS - 1;
      const blocked = boxes.some(
        (box) =>
          x > box.x - PADDING && x < box.x + box.w + PADDING && y > box.y - PADDING && y < box.y + box.h + PADDING,
      );
      if (edge || blocked) map[row * COLUMNS + column] = 1;
    }
  }
  return map;
};

const cellAt = ({ x, y }: Point) =>
  Math.min(ROWS - 1, Math.max(0, Math.floor(y / CELL))) * COLUMNS +
  Math.min(COLUMNS - 1, Math.max(0, Math.floor(x / CELL)));
const centreOf = (cell: number): Point => ({
  x: ((cell % COLUMNS) + 0.5) * CELL,
  y: (Math.floor(cell / COLUMNS) + 0.5) * CELL,
});

export const isWalkable = (map: WalkMap, point: Point) => !map[cellAt(point)];

const nearest = (from: Point, accept: (cell: number) => boolean): number | null => {
  const own = cellAt(from);
  if (accept(own)) return own;
  let best: number | null = null;
  let bestDistance = Infinity;
  for (let cell = 0; cell < COLUMNS * ROWS; cell += 1) {
    const { x, y } = centreOf(cell);
    const distance = Math.hypot(x - from.x, y - from.y);
    if (distance < bestDistance && accept(cell)) {
      best = cell;
      bestDistance = distance;
    }
  }
  return best;
};

/** Everywhere that can be walked to from a place. */
export const explore = (map: WalkMap, from: Point) => {
  const cost = new Int32Array(map.length).fill(-1);
  const parent = new Int32Array(map.length).fill(-1);
  const start = nearest(from, (cell) => !map[cell]);
  // One list of cells per cost: costs are small whole numbers, so no sorting is needed.
  const waiting: [cell: number, parent: number][][] = start === null ? [] : [[[start, -1]]];
  for (let total = 0; total < waiting.length; total += 1) {
    for (const [cell, previous] of waiting[total] ?? []) {
      if (cost[cell] !== -1) continue;
      cost[cell] = total;
      parent[cell] = previous;
      for (const [dx, dy] of STEPS) {
        const next = cell + dy * COLUMNS + dx;
        if (map[next] || cost[next] !== -1) continue;
        // No cutting corners.
        if (dx && dy && (map[cell + dx] || map[cell + dy * COLUMNS])) continue;
        (waiting[total + (dx && dy ? DIAGONAL : STRAIGHT)] ??= []).push([next, cell]);
      }
    }
  }

  return {
    /** Walking distance, or null for somewhere that is blocked or cannot be reached. */
    distanceTo: (to: Point): number | null => {
      const total = cost[cellAt(to)];
      return total === -1 ? null : total;
    },
    /** Ends exactly at the destination, even on top of something, like a chair. */
    pathTo: (to: Point): Point[] => {
      const end = nearest(to, (cell) => cost[cell] !== -1);
      if (end === null) return [];
      const path: Point[] = [{ ...to }];
      for (let cell = end; cell !== -1; cell = parent[cell]) path.push(centreOf(cell));
      return path.reverse();
    },
  };
};
