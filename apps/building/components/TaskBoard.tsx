"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { toWorld } from "@/features/retro-office/core/geometry";
import { LOOK } from "@building/lib/look";
import { messageFor, toColumns, type TasksView } from "@building/lib/tasks";
import { useTasks } from "./useTasks";

const WIDTH = 1600;
const HEIGHT = 760;
const COLUMNS = 3;
const CARDS = 3;
const FONT = '"Open Sans", sans-serif';
/** Along the back wall, to the left of the brand. */
const CENTRE_X = 460;

/** The text, cut to fit the width. */
const fit = (context: CanvasRenderingContext2D, text: string, width: number) => {
  if (context.measureText(text).width <= width) return text;
  let cut = text;
  while (cut && context.measureText(`${cut}…`).width > width) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
};

/** The text in two lines at most. */
const wrap = (context: CanvasRenderingContext2D, text: string, width: number): string[] => {
  const words = text.split(" ");
  let first = words.shift() ?? "";
  while (words.length > 0 && context.measureText(`${first} ${words[0]}`).width <= width) first += ` ${words.shift()}`;
  return [fit(context, first, width), ...(words.length > 0 ? [fit(context, words.join(" "), width)] : [])];
};

const draw = (context: CanvasRenderingContext2D, title: string, view: TasksView | null, message: string) => {
  const today = new Date().setHours(0, 0, 0, 0);
  context.fillStyle = LOOK.deep;
  context.fillRect(0, 0, WIDTH, HEIGHT);
  context.fillStyle = "#ffffff";
  context.font = `700 72px ${FONT}`;
  context.fillText(fit(context, title, WIDTH - 80), 40, 84);
  if (message || view?.state !== "ready") {
    context.font = `400 64px ${FONT}`;
    context.textAlign = "center";
    context.fillText(message, WIDTH / 2, HEIGHT / 2 + 30, WIDTH - 80);
    context.textAlign = "left";
    return;
  }
  const columns = toColumns(view.tasks);
  const shown = columns.slice(0, COLUMNS);
  const width = (WIDTH - 80 - 30 * (shown.length - 1)) / shown.length;
  shown.forEach(({ status, tasks }, index) => {
    const x = 40 + index * (width + 30);
    context.fillStyle = LOOK.lime;
    context.font = `700 54px ${FONT}`;
    context.fillText(fit(context, `${status || "Sem estado"} (${tasks.length})`, width), x, 162);
    tasks.slice(0, CARDS).forEach(({ title: name, due }, row) => {
      const y = 184 + row * 168;
      const late = due !== null && due < today;
      context.fillStyle = "#f3f7f4";
      context.fillRect(x, y, width, 156);
      context.fillStyle = late ? "#ff9d2e" : LOOK.lime;
      context.fillRect(x, y, 14, 156);
      context.fillStyle = "#10231f";
      context.font = `600 56px ${FONT}`;
      const lines = wrap(context, name, width - 50);
      lines.forEach((line, at) => context.fillText(line, x + 32, y + (lines.length === 1 ? 98 : 66 + at * 66)));
    });
  });
  const visible = shown.reduce((sum, { tasks }) => sum + Math.min(CARDS, tasks.length), 0);
  if (visible < view.tasks.length || view.more) {
    context.fillStyle = "#ffffff";
    context.font = `400 48px ${FONT}`;
    context.fillText("Há mais tarefas: clica para ver todas", 40, HEIGHT - 22);
  }
};

/** The ClickUp tasks of a floor's person, written on a board on the back wall. */
export function TaskBoard({ ownerId, name, mine, onOpen }: { ownerId: string; name: string; mine: boolean; onOpen?: () => void }) {
  const { view, error } = useTasks(ownerId);
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const context = canvas.getContext("2d");
    const message = view ? messageFor(view, mine) : error || "A carregar…";
    if (context) draw(context, mine ? "As minhas tarefas" : `Tarefas de ${name}`, view, message);
    const next = new THREE.CanvasTexture(canvas);
    next.colorSpace = THREE.SRGBColorSpace;
    next.anisotropy = 8;
    return next;
  }, [error, mine, name, view]);
  useEffect(() => () => texture.dispose(), [texture]);
  useEffect(() => () => void (document.body.style.cursor = ""), []);
  const [x, , z] = toWorld(CENTRE_X, 0);
  return (
    <group
      position={[x, 2.95, z]}
      onClick={(event) => {
        if (!onOpen) return;
        event.stopPropagation();
        onOpen();
      }}
      onPointerOver={() => onOpen && (document.body.style.cursor = "pointer")}
      onPointerOut={() => (document.body.style.cursor = "")}
    >
      <mesh>
        <boxGeometry args={[8.12, 3.92, 0.1]} />
        <meshBasicMaterial color={LOOK.lime} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0, 0.06]}>
        <planeGeometry args={[8, 3.8]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
    </group>
  );
}
