"use client";

import { Html, OrbitControls } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import { twMerge as cn } from "tailwind-merge";
import { BRAND, drawSymbol } from "@building/lib/brand";
import { agentColor, hash, LOOK } from "@building/lib/look";
import { createRooftop, ROOFTOP_CAPACITY, STATIONS, type Rooftop as Director, type Walker } from "@building/lib/rooftop";
import type { Floor } from "@building/lib/service";
import { createTalks, placeBubbles, type Bubble, type Speaker } from "@building/lib/talk";
import { Block, City, glow, LIT, material, Plant, RobotBody, SHARED, Touch, toTexture } from "./parts";

const WIDTH = 36;
const DEPTH = 19;
const SCREEN_PAGES = 3;
const PAGE_MS = 9000;
const HOOP = { x: -2.4, y: 2.3 };

type Guest = Speaker & { id: string };

const stationOf = (id: string) => STATIONS.find((station) => station.id === id)!;
const MATS = ["#8154fc", LOOK.lime, "#38bdf8", "#f472b6"].map((color) => material(color, 0.3));
const TILES = ["#8154fc", LOOK.lime, "#38bdf8", "#f472b6", "#facc15"].map(glow);
const FLAME = [glow("#ff8a3c"), glow("#ffd166")];
const BALL = glow("#ff9f45");
const WHITE = glow("#ffffff");

/** Everyone on the rooftop, the ones working first when there are too many. */
const guestsOf = (floors: Floor[]): Guest[] =>
  floors
    .filter(({ online }) => online)
    .flatMap((floor) =>
      floor.agents.map((agent) => ({
        key: `${floor.id}:${agent.id}`,
        id: agent.id,
        name: agent.name,
        owner: floor.name,
        working: agent.status === "working",
        today: agent.today,
      })),
    )
    .sort((a, b) => Number(b.working) - Number(a.working))
    .slice(0, ROOFTOP_CAPACITY);

function NameTag({ guest }: { guest: Guest }) {
  const { name, working } = guest;
  const { texture, ratio } = useMemo(() => {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d")!;
    const font = '600 30px "Open Sans", sans-serif';
    context.font = font;
    const text = name.length > 20 ? `${name.slice(0, 19)}…` : name;
    canvas.width = Math.ceil(context.measureText(text).width) + 58;
    canvas.height = 48;
    context.fillStyle = "rgba(6, 17, 15, 0.86)";
    context.beginPath();
    context.roundRect(0, 0, canvas.width, 48, 12);
    context.fill();
    context.fillStyle = working ? LOOK.lime : "#7d918b";
    context.beginPath();
    context.arc(24, 24, 8, 0, Math.PI * 2);
    context.fill();
    context.font = font;
    context.fillStyle = "#ffffff";
    context.fillText(text, 42, 34);
    return { texture: toTexture(canvas), ratio: canvas.width / 48 };
  }, [name, working]);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <sprite position={[0, 1.25, 0]} scale={[ratio * 0.42, 0.42, 1]} renderOrder={5}>
      <spriteMaterial map={texture} depthTest={false} toneMapped={false} />
    </sprite>
  );
}

const pose = (body: THREE.Object3D, walker: Walker, time: number) => {
  body.position.set(0, 0, 0);
  body.rotation.set(0, 0, 0);
  if (walker.path.length > 0) {
    body.position.y = Math.abs(Math.sin(time * 9)) * 0.09;
    body.rotation.z = Math.sin(time * 9) * 0.07;
    return;
  }
  switch (STATIONS[walker.station].pose) {
    case "sit":
      body.position.y = 0.16;
      body.rotation.x = -0.14;
      break;
    case "swim":
      body.position.set(Math.sin(time * 0.8) * 0.7, -0.22 + Math.sin(time * 2.4) * 0.05, Math.cos(time * 0.8) * 0.35);
      body.rotation.set(0.9, time * 0.8, 0, "YXZ");
      break;
    case "shoot":
      body.position.y = Math.max(0, Math.sin(time * 2.1)) * 0.4;
      break;
    case "rally":
      body.position.z = Math.sin(time * 3) * 0.12;
      body.position.x = Math.sin(time * 2.2) * 0.3;
      break;
    case "dance":
      body.position.y = Math.abs(Math.sin(time * 5)) * 0.24;
      body.rotation.y = Math.sin(time * 2.5) * 1.2;
      body.rotation.z = Math.sin(time * 5) * 0.2;
      break;
    case "look":
      body.rotation.x = 0.16;
      body.rotation.y = Math.sin(time * 0.4) * 0.15;
      break;
    case "stretch":
      body.rotation.z = Math.sin(time * 0.9) * 0.5;
      body.scale.y = 1 + Math.sin(time * 0.9) * 0.06;
      return;
    case "play":
      body.rotation.z = Math.sin(time * 7) * 0.09;
      break;
    case "work":
      body.position.y = 0.1 + Math.sin(time * 6) * 0.025;
      break;
    case "stand":
      body.rotation.y = Math.sin(time * 0.9) * 0.4;
  }
  body.scale.y = 1;
};

/** Real text over the drawing, so it stays readable from far away. */
function SpeechBubble({ name, owner, text }: { name: string; owner: string; text: string }) {
  return (
    <Html position={[0, 1.55, 0]} zIndexRange={[40, 30]} style={{ pointerEvents: "none" }}>
      <div
        data-bubble
        aria-hidden="true"
        className="invisible absolute bottom-0 left-0 w-max max-w-56 -translate-x-1/2 rounded-xl bg-white px-3 py-2 text-[#0f2925] shadow-lg motion-safe:animate-[bubble_180ms_ease-out]"
      >
        <span className="block truncate text-[11px] font-bold text-[#1f7a45]">
          {name} · {owner}
        </span>
        <span className="block text-[13px] leading-snug font-semibold">{text}</span>
        <span data-tail className="absolute top-full left-1/2 w-0.5 -translate-x-1/2 bg-white">
          <span className="absolute -top-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 bg-white" />
        </span>
      </div>
    </Html>
  );
}

/** Keeps the bubbles inside the picture and off each other. The tail still points at who is speaking. */
function BubbleLayout() {
  useFrame(({ gl, events }) => {
    const view = gl.domElement.getBoundingClientRect();
    // Where Html puts its elements, which is further out than the canvas's own parent.
    const layer: HTMLElement | null = events.connected ?? gl.domElement.parentElement;
    const bubbles = [...(layer?.querySelectorAll<HTMLElement>("[data-bubble]") ?? [])];
    const boxes = bubbles.map((bubble) => {
      const anchor = bubble.parentElement!.getBoundingClientRect();
      return { x: anchor.x - view.x, y: anchor.y - view.y, width: bubble.offsetWidth, height: bubble.offsetHeight };
    });
    placeBubbles(boxes, view.width).forEach(({ right, up }, index) => {
      const bubble = bubbles[index];
      const tail = bubble.querySelector<HTMLElement>("[data-tail]")!;
      bubble.style.left = `${right}px`;
      bubble.style.bottom = `${up}px`;
      bubble.style.visibility = "visible"; // Only now, so it never shows in the wrong place.
      tail.style.left = `calc(50% - ${right}px)`;
      tail.style.height = `${up}px`;
    });
  });
  return null;
}

function Guests({ guests, director, still, bubbles }: {
  guests: Guest[];
  director: Director;
  still: boolean;
  bubbles: Bubble[];
}) {
  const groups = useRef(new Map<string, THREE.Group>());
  useFrame(({ clock }, delta) => {
    const now = clock.elapsedTime;
    if (!still) director.step(now, delta);
    for (const [key, group] of groups.current) {
      const walker = director.walkers.get(key);
      group.visible = Boolean(walker);
      if (!walker) continue;
      group.position.set(walker.x, 0, walker.z);
      // The shorter way round.
      const turn = Math.atan2(Math.sin(walker.turn - group.rotation.y), Math.cos(walker.turn - group.rotation.y));
      group.rotation.y += still ? turn : turn * Math.min(1, delta * 9);
      const body = group.children[0];
      pose(body, walker, still ? 0 : now + (hash(key) % 60) / 10);
    }
  });
  return guests.map((guest) => (
    <group
      key={guest.key}
      ref={(group) => {
        if (group) groups.current.set(guest.key, group);
        else groups.current.delete(guest.key);
      }}
    >
      <group>
        <RobotBody id={guest.id} working={guest.working} />
      </group>
      <NameTag guest={guest} />
      {bubbles
        .filter(({ key }) => key === guest.key)
        .map(({ text }) => (
          <SpeechBubble key={text} name={guest.name} owner={guest.owner} text={text} />
        ))}
    </group>
  ));
}

/** The giant screen. Everything on it is what the building really knows. */
const drawScreen = (page: number, guests: Guest[], floors: Floor[]) => {
  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 560;
  const context = canvas.getContext("2d");
  if (!context) return canvas;
  const write = (text: string, x: number, y: number, size: number, color: string, width = 1100, weight = 600) => {
    context.font = `${weight} ${size}px "Open Sans", sans-serif`;
    context.fillStyle = color;
    context.fillText(text, x, y, width);
  };
  context.fillStyle = page === 0 ? LOOK.green : "#071512";
  context.fillRect(0, 0, 1280, 560);
  const online = floors.filter((floor) => floor.online);
  const working = online.flatMap(({ agents }) => agents).filter(({ status }) => status === "working").length;
  if (page === 0) {
    drawSymbol(context, 250, 270, 330, "#ffffff");
    const left = BRAND.symbol ? 480 : 110;
    write(BRAND.name, left, 200, 110, "#ffffff", 740, 700);
    write(`${working} ${working === 1 ? "agente a trabalhar" : "agentes a trabalhar"}`, left, 310, 58, LOOK.limeSoft, 740);
    write(`${online.length} ${online.length === 1 ? "pessoa ligada" : "pessoas ligadas"}`, left, 390, 46, "#ffffff", 740);
  } else if (page === 1) {
    write("A trabalhar agora", 60, 90, 56, "#ffffff");
    const busy = guests.filter((guest) => guest.working).slice(0, 8);
    busy.forEach((guest, index) => {
      const x = 60 + (index % 2) * 600;
      const y = 180 + Math.floor(index / 2) * 96;
      context.fillStyle = agentColor(guest.id);
      context.beginPath();
      context.arc(x + 20, y - 4, 20, 0, Math.PI * 2);
      context.fill();
      write(guest.name, x + 58, y - 4, 36, "#ffffff", 480);
      write(guest.owner, x + 58, y + 32, 26, "#9db5ad", 480);
    });
    if (busy.length === 0) write("Está tudo em pausa. Bom descanso!", 60, 290, 44, "#9db5ad");
  } else {
    write("Agentes por andar", 60, 90, 56, "#ffffff");
    const rows = [...online].sort((a, b) => b.agents.length - a.agents.length).slice(0, 6);
    const most = Math.max(1, ...rows.map(({ agents }) => agents.length));
    rows.forEach((floor, index) => {
      const y = 170 + index * 64;
      const active = floor.agents.filter(({ status }) => status === "working").length;
      const bar = (count: number, color: string) => {
        context.fillStyle = color;
        context.fillRect(430, y - 30, (count / most) * 640, 38);
      };
      write(floor.name, 60, y, 34, "#ffffff", 340);
      bar(floor.agents.length, "#2b4f47");
      bar(active, LOOK.lime);
      write(`${active} de ${floor.agents.length}`, 1095, y, 30, "#cfe0d8", 160);
    });
    write("A verde, os que estão a trabalhar", 60, 535, 24, "#9db5ad");
  }
  return canvas;
};

function GiantScreen({ guests, floors, still }: { guests: Guest[]; floors: Floor[]; still: boolean }) {
  const [page, setPage] = useState(0);
  useEffect(() => {
    if (still) return;
    const timer = window.setTimeout(() => setPage((current) => (current + 1) % SCREEN_PAGES), PAGE_MS);
    return () => window.clearTimeout(timer);
  }, [page, still]);
  const texture = useMemo(() => toTexture(drawScreen(page, guests, floors)), [page, guests, floors]);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <group
      position={[0.4, 0, -9]}
      onClick={(event) => {
        event.stopPropagation();
        if (event.delta < 6) setPage((current) => (current + 1) % SCREEN_PAGES);
      }}
    >
      <Block at={[0, 3.3, -0.08]} size={[10.7, 4.8, 0.12]} look={SHARED.edge} />
      <mesh position={[0, 3.3, 0]}>
        <planeGeometry args={[10.5, 4.6]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
      {[-4, 4].map((x) => (
        <Block key={x} at={[x, 0.5, -0.1]} size={[0.25, 1, 0.25]} look={SHARED.frame} />
      ))}
    </group>
  );
}

type PropsFor = { director: Director; still: boolean };

function Pool() {
  return (
    <>
      <Block at={[0, 0.06, 0]} size={[6.4, 0.12, 4.6]} look={LIT.desk} />
      <Block at={[0, 0.09, 0]} size={[5.8, 0.12, 4]} look={SHARED.water} />
      <Block at={[0, 0.13, 2.25]} size={[6.4, 0.05, 0.06]} look={SHARED.edge} />
      {[-1.6, 1.6].map((x) => (
        <Block key={x} at={[x, 0.24, -2.75]} size={[0.7, 0.14, 0.9]} look={LIT.sofa} />
      ))}
    </>
  );
}

function Bar() {
  return (
    <>
      <Block at={[0, 0.5, 0]} size={[4.6, 1, 0.5]} look={LIT.wood} />
      <Block at={[0, 1.02, 0]} size={[4.8, 0.07, 0.7]} look={LIT.desk} />
      <Block at={[0, 0.12, 0.27]} size={[4.6, 0.05, 0.04]} look={SHARED.edge} />
      <Block at={[0, 0.95, -1.6]} size={[4.6, 1.9, 0.3]} look={SHARED.frame} />
      {Array.from({ length: 12 }, (_, index) => (
        <Block key={index} at={[-1.9 + (index % 6) * 0.76, index < 6 ? 0.9 : 1.5, -1.4]} size={[0.13, 0.36, 0.13]} look={TILES[index % TILES.length]} />
      ))}
      {[-2.2, 2.2].map((x) => (
        <Block key={x} at={[x, 1.3, -0.5]} size={[0.08, 2.6, 0.08]} look={SHARED.frame} />
      ))}
      <Block at={[0, 2.62, -0.6]} size={[4.9, 0.08, 2.2]} look={LIT.sofa} />
    </>
  );
}

function Cinema() {
  return stationOf("cinema").spots.map(([x, z], index) => (
    <mesh key={`${x}${z}`} position={[x, 0.12, z + 0.08]} scale={[1, 0.5, 1]} material={MATS[index % MATS.length]}>
      <sphereGeometry args={[0.52, 16, 10]} />
    </mesh>
  ));
}

function DanceFloor({ director, still }: PropsFor) {
  const tiles = useRef<(THREE.Mesh | null)[]>([]);
  useFrame(({ clock }) => {
    if (still) return;
    const beat = Math.floor(clock.elapsedTime * (director.here("danca").length > 0 ? 3 : 0.6));
    tiles.current.forEach((tile, index) => {
      if (tile) tile.material = TILES[hash(`${index}-${beat}`) % TILES.length];
    });
  });
  return (
    <>
      <Block at={[0, 0.03, 0.1]} size={[4.9, 0.06, 3.5]} look={SHARED.slab} />
      {Array.from({ length: 24 }, (_, index) => (
        <mesh
          key={index}
          ref={(tile) => {
            tiles.current[index] = tile;
          }}
          position={[-2 + (index % 6) * 0.8, 0.07, -1.1 + Math.floor(index / 6) * 0.8]}
          material={TILES[index % TILES.length]}
        >
          <boxGeometry args={[0.72, 0.02, 0.72]} />
        </mesh>
      ))}
      <Block at={[0, 0.5, -2.6]} size={[1.9, 1, 0.6]} look={SHARED.dark} />
      <Block at={[0, 0.5, -2.28]} size={[1.9, 0.06, 0.04]} look={SHARED.edge} />
      {[-1.8, 1.8].map((x) => (
        <Block key={x} at={[x, 0.85, -2.6]} size={[0.7, 1.7, 0.6]} look={SHARED.dark} />
      ))}
    </>
  );
}

function Arcade() {
  return [-1.3, 0, 1.3].map((x, index) => (
    <group key={x} position={[x, 0, -0.4]}>
      <Block at={[0, 0.85, 0]} size={[0.85, 1.7, 0.7]} look={MATS[index]} />
      <Block at={[0, 1.15, 0.36]} size={[0.62, 0.5, 0.03]} look={TILES[index + 1]} />
      <Block at={[0, 0.78, 0.42]} size={[0.75, 0.08, 0.3]} look={SHARED.dark} />
      <Block at={[0, 1.6, 0.36]} size={[0.75, 0.14, 0.03]} look={WHITE} />
    </group>
  ));
}

function Basketball({ director, still }: PropsFor) {
  const ball = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (!ball.current) return;
    const players = still ? [] : director.here("basquete");
    const cycle = clock.elapsedTime / 1.7;
    const player = players[Math.floor(cycle) % Math.max(1, players.length)];
    if (!player) {
      ball.current.position.set(0.3, 0.16, 0.4);
      return;
    }
    const { at } = stationOf("basquete");
    const share = Math.min(1, (cycle % 1) / 0.7);
    const drop = Math.max(0, (cycle % 1) - 0.7) / 0.3;
    ball.current.position.set(
      THREE.MathUtils.lerp(player.x - at[0], HOOP.x + 0.45, share),
      THREE.MathUtils.lerp(0.9, HOOP.y, share) + Math.sin(share * Math.PI) * 1.3 - drop * drop * (HOOP.y - 0.16),
      THREE.MathUtils.lerp(player.z - at[1], 0, share),
    );
  });
  return (
    <>
      <Block at={[0, 0.03, 0]} size={[6, 0.05, 4.6]} look={LIT.wood} />
      <mesh position={[-0.6, 0.065, 0]} rotation={[-Math.PI / 2, 0, 0]} material={WHITE}>
        <ringGeometry args={[1.3, 1.36, 40]} />
      </mesh>
      <Block at={[HOOP.x - 0.4, 1.3, 0]} size={[0.12, 2.6, 0.12]} look={SHARED.frame} />
      <Block at={[HOOP.x - 0.05, 2.7, 0]} size={[0.06, 0.95, 1.4]} look={LIT.desk} />
      <mesh position={[HOOP.x + 0.42, HOOP.y, 0]} rotation={[Math.PI / 2, 0, 0]} material={BALL}>
        <torusGeometry args={[0.3, 0.035, 8, 24]} />
      </mesh>
      <mesh ref={ball} material={BALL}>
        <sphereGeometry args={[0.16, 14, 12]} />
      </mesh>
    </>
  );
}

function PingPong({ director, still }: PropsFor) {
  const ball = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (!ball.current) return;
    if (still || director.here("pingue").length < 2) {
      ball.current.position.set(0.5, 0.79, 0.2);
      return;
    }
    const time = clock.elapsedTime * 3.4;
    ball.current.position.set(Math.cos(time) * 1.35, 0.82 + Math.abs(Math.sin(time * 1.5)) * 0.42, Math.sin(time * 0.37) * 0.45);
  });
  return (
    <>
      <Block at={[0, 0.72, 0]} size={[2.7, 0.07, 1.5]} look={LIT.sofa} />
      <Block at={[0, 0.765, 0]} size={[2.7, 0.01, 0.03]} look={WHITE} />
      <Block at={[0, 0.85, 0]} size={[0.03, 0.2, 1.6]} look={LIT.desk} />
      {[-1.1, 1.1].map((x) => (
        <Block key={x} at={[x, 0.35, 0]} size={[0.08, 0.7, 1.1]} look={SHARED.frame} />
      ))}
      <mesh ref={ball} material={WHITE}>
        <sphereGeometry args={[0.07, 10, 8]} />
      </mesh>
    </>
  );
}

function WorkTable() {
  return (
    <>
      <Block at={[0, 0.55, 0]} size={[6.4, 0.08, 1.4]} look={LIT.wood} />
      {[-2.9, 2.9].map((x) => (
        <Block key={x} at={[x, 0.27, 0]} size={[0.1, 0.54, 1.2]} look={SHARED.frame} />
      ))}
      {stationOf("trabalho").spots.map(([x, z]) => (
        <group key={`${x}${z}`} position={[x, 0.6, z * 0.35]} rotation={[0, z > 0 ? Math.PI : 0, 0]}>
          <Block at={[0, 0, 0]} size={[0.5, 0.03, 0.32]} look={SHARED.dark} />
          <Block at={[0, 0.17, 0.17]} size={[0.5, 0.32, 0.03]} look={SHARED.screenOn} />
        </group>
      ))}
    </>
  );
}

function FirePit({ still }: { still: boolean }) {
  const flame = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!flame.current || still) return;
    const time = clock.elapsedTime;
    flame.current.scale.set(1, 0.85 + Math.sin(time * 9) * 0.12 + Math.sin(time * 14.3) * 0.1, 1);
    flame.current.rotation.y = time * 0.7;
  });
  return (
    <>
      <mesh position={[0, 0.17, 0]} material={SHARED.frame}>
        <cylinderGeometry args={[0.75, 0.85, 0.34, 20]} />
      </mesh>
      <group ref={flame} position={[0, 0.34, 0]}>
        {[[0, 0, 0.3, 0.95], [0.22, 0.12, 0.2, 0.6], [-0.2, 0.15, 0.2, 0.65], [0.02, -0.24, 0.18, 0.55]].map(([x, z, radius, height], index) => (
          <mesh key={index} position={[x, height / 2, z]} material={FLAME[index % 2]}>
            <coneGeometry args={[radius, height, 8]} />
          </mesh>
        ))}
      </group>
      <pointLight position={[0, 1.2, 0]} color="#ff9a4d" intensity={14} distance={7} />
      {stationOf("fogueira").spots.map(([x, z]) => (
        <mesh key={`${x}${z}`} position={[x, 0.12, z]} material={LIT.wood}>
          <cylinderGeometry args={[0.36, 0.36, 0.24, 14]} />
        </mesh>
      ))}
    </>
  );
}

function Yoga() {
  return stationOf("ioga").spots.map(([x, z], index) => (
    <Block key={`${x}${z}`} at={[x, 0.03, z]} size={[0.95, 0.04, 1.8]} look={MATS[index]} />
  ));
}

function Telescope() {
  return (
    <>
      {[0, 2.1, 4.2].map((angle) => (
        <mesh key={angle} position={[Math.sin(angle) * 0.22, 0.42, Math.cos(angle) * 0.22]} rotation={[Math.cos(angle) * -0.45, 0, Math.sin(angle) * 0.45]} material={SHARED.frame}>
          <cylinderGeometry args={[0.03, 0.03, 0.9, 6]} />
        </mesh>
      ))}
      <mesh position={[0, 1.02, 0.15]} rotation={[1.05, 0, 0]} material={LIT.desk}>
        <cylinderGeometry args={[0.17, 0.11, 1.3, 14]} />
      </mesh>
    </>
  );
}

function Activity({ id, count, director, still, hovered, onHover, onCall }: PropsFor & {
  id: string;
  count: number;
  hovered: boolean;
  onHover: (id: string | null) => void;
  onCall: (id: string) => void;
}) {
  const { at, label, spots } = stationOf(id);
  const props: Record<string, ReactNode> = {
    piscina: <Pool />,
    bar: <Bar />,
    cinema: <Cinema />,
    danca: <DanceFloor director={director} still={still} />,
    arcada: <Arcade />,
    basquete: <Basketball director={director} still={still} />,
    pingue: <PingPong director={director} still={still} />,
    trabalho: <WorkTable />,
    fogueira: <FirePit still={still} />,
    ioga: <Yoga />,
    telescopio: <Telescope />,
  };
  return (
    <group
      position={[at[0], 0, at[1]]}
      onPointerOver={(event) => {
        event.stopPropagation();
        onHover(id);
      }}
      onPointerOut={() => onHover(null)}
      onClick={(event) => {
        event.stopPropagation();
        if (event.delta < 6) onCall(id);
      }}
    >
      <Touch at={[0, 0.6, 0]} size={[4.8, 1.2, 3.6]} />
      {props[id]}
      {hovered ? (
        <Html center position={[0, 4, 0]} zIndexRange={[20, 10]} style={{ pointerEvents: "none" }}>
          <div aria-hidden="true" className="rounded-md bg-[#0d423a] px-3 py-1.5 text-center whitespace-nowrap">
            <span className="block text-sm font-semibold text-white">{label}</span>
            <span className="block text-xs text-[#b4e979]">
              {count === spots.length ? "cheio" : "clica para chamar agentes"}
            </span>
          </div>
        </Html>
      ) : null}
    </group>
  );
}

function Deck() {
  const lights = Array.from({ length: 26 }, (_, index) => index);
  return (
    <>
      <Block at={[0, -0.25, 0]} size={[WIDTH + 0.6, 0.4, DEPTH + 0.6]} look={SHARED.slab} />
      <Block at={[0, -0.03, 0]} size={[WIDTH, 0.06, DEPTH]} look={DECK} />
      <Block at={[0, 0.005, 0]} size={[WIDTH - 1, 0.02, 2.8]} look={PATH} />
      {[-1.45, 1.45].map((z) => (
        <Block key={z} at={[0, 0.02, z]} size={[WIDTH - 1, 0.02, 0.05]} look={SHARED.edge} />
      ))}
      {[-1, 1].map((side) => (
        <group key={side}>
          <Block at={[0, 0, (side * DEPTH) / 2 + side * 0.3]} size={[WIDTH + 0.7, 0.12, 0.08]} look={SHARED.edge} />
          <Block at={[(side * WIDTH) / 2 + side * 0.3, 0, 0]} size={[0.08, 0.12, DEPTH + 0.7]} look={SHARED.edge} />
          <Block at={[0, 0.5, (side * DEPTH) / 2 + side * 0.2]} size={[WIDTH + 0.4, 0.9, 0.02]} look={SHARED.glass} />
          <Block at={[(side * WIDTH) / 2 + side * 0.2, 0.5, 0]} size={[0.02, 0.9, DEPTH + 0.4]} look={SHARED.glass} />
        </group>
      ))}
      {lights.map((index) => {
        const share = index / (lights.length - 1);
        return <Block key={index} at={[(share - 0.5) * (WIDTH - 2), 3.1 - Math.abs(Math.sin(share * Math.PI * 4)) * 0.6, 8.9]} size={[0.1, 0.1, 0.1]} look={FLAME[1]} />;
      })}
      {[-0.5, -0.25, 0, 0.25, 0.5].map((share) => (
        <Block key={share} at={[share * (WIDTH - 2), 1.55, 8.9]} size={[0.07, 3.1, 0.07]} look={SHARED.frame} />
      ))}
      {[[-17.2, 1.9], [-10.4, -8.4], [-10.1, 7.6], [-4.7, 2.3], [4.6, 2.3], [11.4, -8.2], [17.2, -3], [17.2, 2.4], [-17.2, -2.4], [9, 8.2], [4, 8], [-4, 8]].map(([x, z], index) => (
        <Plant key={index} at={[x, 0, z]} size={1.3 + (index % 3) * 0.3} />
      ))}
    </>
  );
}
const DECK = material("#5d4a35", 0.22);
const PATH = material("#24433c", 0.3);

function View() {
  const { camera, size } = useThree();
  const controls = useThree((state) => state.controls) as unknown as { target: THREE.Vector3; update: () => void } | null;
  const aspect = size.width / size.height;
  useLayoutEffect(() => {
    if (!controls || !(camera instanceof THREE.PerspectiveCamera)) return;
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const distance = Math.max((WIDTH * 1.02) / (2 * half * aspect), 34) + DEPTH / 3;
    controls.target.set(0, 0.8, 1.6);
    camera.position.set(0, distance * 0.54, distance * 0.84);
    controls.update();
  }, [aspect, camera, controls]);
  return (
    <OrbitControls
      makeDefault
      minDistance={10}
      maxDistance={120}
      minPolarAngle={0.35}
      maxPolarAngle={1.42}
      minAzimuthAngle={-1.1}
      maxAzimuthAngle={1.1}
      screenSpacePanning={false}
      rotateSpeed={0.6}
    />
  );
}

export function Rooftop({ floors }: { floors: Floor[] }) {
  const guests = useMemo(() => guestsOf(floors), [floors]);
  const [still] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [director] = useState(() => createRooftop());
  const clockRef = useRef<THREE.Clock | null>(null);
  // Before drawing, so nobody appears for a moment in the wrong place.
  useLayoutEffect(() => director.sync(guests, clockRef.current?.elapsedTime ?? 0), [director, guests]);
  const [talks] = useState(() => createTalks(director));
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  useEffect(() => {
    const speakers = new Map(guests.map((guest) => [guest.key, guest]));
    const timer = window.setInterval(() => {
      const next = talks(clockRef.current?.elapsedTime ?? 0, speakers, new Date(), window.innerWidth < 640 ? 1 : undefined);
      setBubbles((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
    }, 250);
    return () => window.clearInterval(timer);
  }, [guests, talks]);
  const [hovered, setHovered] = useState<string | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    const count = () => {
      const next = Object.fromEntries(STATIONS.map(({ id }) => [id, director.here(id).length]));
      setCounts((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
    };
    count();
    const timer = window.setInterval(count, 700);
    return () => window.clearInterval(timer);
  }, [director]);

  const total = floors.reduce((sum, floor) => sum + (floor.online ? floor.agents.length : 0), 0);
  const call = (id: string) => director.call(id, clockRef.current?.elapsedTime ?? 0, still);

  return (
    <div className={cn("relative h-full w-full bg-[linear-gradient(#050d14_0%,#0a1f2a_40%,#06110f_100%)]", hovered && "cursor-pointer")}>
      <Canvas
        dpr={[1, 1.75]}
        camera={{ fov: 30, near: 1, far: 400, position: [0, 28, 42] }}
        onCreated={(state) => {
          clockRef.current = state.clock;
        }}
      >
        <ambientLight intensity={0.85} color="#e4f2ea" />
        <directionalLight position={[10, 20, 14]} intensity={1.2} />
        <group position={[0, -16, -6]}>
          <City below={112} />
        </group>
        <Deck />
        <GiantScreen guests={guests} floors={floors} still={still} />
        {STATIONS.map(({ id }) => (
          <Activity
            key={id}
            id={id}
            count={counts[id] ?? 0}
            director={director}
            still={still}
            hovered={hovered === id}
            onHover={setHovered}
            onCall={call}
          />
        ))}
        <Guests guests={guests} director={director} still={still} bubbles={bubbles} />
        <BubbleLayout />
        <View />
      </Canvas>
      {total > guests.length ? (
        <p className="absolute top-14 left-3 rounded-lg bg-[#0a1d1a]/90 px-3 py-1.5 text-xs text-white/80">
          A cobertura mostra {guests.length} dos {total} agentes.
        </p>
      ) : null}
      <div
        role="group"
        aria-label="Chamar agentes para uma atividade"
        className="absolute inset-x-3 bottom-3 flex gap-2 overflow-x-auto pb-1 lg:flex-wrap lg:justify-center"
      >
        {guests.length === 0 ? (
          <p className="rounded-lg bg-[#0a1d1a]/90 px-3 py-2 text-sm text-white">
            Ainda não há agentes ligados. Quando houver, aparecem aqui.
          </p>
        ) : (
          STATIONS.map(({ id, label, spots }) => (
            <button
              key={id}
              type="button"
              title={`Chamar agentes: ${label}`}
              onClick={() => call(id)}
              onMouseEnter={() => setHovered(id)}
              onMouseLeave={() => setHovered(null)}
              className="shrink-0 rounded-lg border border-white/15 bg-[#0a1d1a]/90 px-3 py-1.5 text-sm text-white transition-colors hover:border-[#93da43] focus-visible:outline-2 focus-visible:outline-[#93da43]"
            >
              {label}{" "}
              <span className="ml-1 text-xs text-[#b4e979] tabular-nums">
                {counts[id] ?? 0}/{spots.length}
              </span>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
