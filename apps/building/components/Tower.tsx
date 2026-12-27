"use client";

import { Html, OrbitControls } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { twMerge as cn } from "tailwind-merge";
import { BRAND, drawSymbol } from "@building/lib/brand";
import type { Level } from "@building/lib/floors";
import { LOOK } from "@building/lib/look";
import { Block, box, City, DeskRobot, DIM, LIT, Plant, SHARED, Touch, toTexture } from "./parts";

const WIDTH = 13;
const DEPTH = 4.2;
const HEIGHT = 2.6;
const SHAFT = 1.9;
/** Desks that fit on a floor. The label always has the full count. */
const MAX_DESKS = 10;
/** Taller buildings are scrolled instead of shrunk until nobody can read them. */
const FLOORS_IN_VIEW = 12;
/** A narrow lens far away, so the floors above do not hide the walls below. */
const LENS = 17;
const ENTER_MS = 650;

/** The back wall is one picture, drawn from what the floor is really doing. */
const drawWall = (level: Level) => {
  const canvas = document.createElement("canvas");
  canvas.width = 1536;
  canvas.height = 256;
  const context = canvas.getContext("2d");
  if (!context) return canvas;
  const { lit, agents } = level;
  context.fillStyle = lit ? "#14594e" : "#0b1c19";
  context.fillRect(0, 0, 1536, 256);
  const panel = (x: number, width: number) => {
    context.fillStyle = lit ? "#071512" : "#0a1614";
    context.beginPath();
    context.roundRect(x, 58, width, 128, 8);
    context.fill();
  };
  const write = (text: string, x: number, y: number, size: number, color: string, width: number) => {
    context.font = `600 ${size}px "Open Sans", sans-serif`;
    context.fillStyle = color;
    context.fillText(text, x, y, width);
  };
  panel(90, 420);
  panel(560, 416);
  panel(1026, 420);
  const symbol = drawSymbol(context, 768, 122, 92, lit ? "#ffffff" : "#1d4a40");
  if (!symbol) {
    context.textAlign = "center";
    write(BRAND.name, 768, 138, 48, lit ? "#ffffff" : "#1d4a40", 380);
    context.textAlign = "left";
  }
  if (lit) {
    write(level.name, 116, 110, 38, "#ffffff", 370);
    write(level.status, 116, 156, 26, LOOK.limeSoft, 370);
    agents.slice(0, 4).forEach((agent, index) => {
      const y = 86 + index * 27;
      const working = agent.status === "working";
      context.fillStyle = working ? LOOK.lime : "#48645d";
      context.beginPath();
      context.arc(1056, y - 7, 7, 0, Math.PI * 2);
      context.fill();
      write(agent.name, 1076, y, 21, working ? "#ffffff" : "#9db5ad", 350);
    });
    if (agents.length === 0) write("Sem agentes", 1056, 132, 28, "#9db5ad", 350);
  }
  return canvas;
};

function BackWall({ level }: { level: Level }) {
  const texture = useMemo(() => {
    const next = new THREE.CanvasTexture(drawWall(level));
    next.colorSpace = THREE.SRGBColorSpace;
    next.anisotropy = 8;
    return next;
  }, [level]);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <mesh position={[0, HEIGHT / 2, -DEPTH / 2 + 0.06]}>
      <planeGeometry args={[WIDTH, HEIGHT]} />
      <meshBasicMaterial map={texture} toneMapped={false} />
    </mesh>
  );
}

function Label({ level, hovered, y }: { level: Level; hovered: boolean; y: number }) {
  return (
    <Html
      position={[WIDTH / 2 + 0.3, y, DEPTH / 2]}
      zIndexRange={[20, 10]}
      // The side list has the same floors as real buttons, for keyboards and screen readers.
      wrapperClass="tower-label"
      style={{ pointerEvents: "none", transform: "translateY(-50%)" }}
    >
      <div aria-hidden="true" className="flex items-center whitespace-nowrap">
        <span className={cn("h-px w-6 lg:w-10", level.lit ? "bg-[#93da43]/70" : "bg-white/20")} />
        <span
          className={cn(
            "flex items-center gap-2 rounded-md border-l-2 bg-[#06110f]/85 px-2 py-1 transition-colors",
            level.lit ? "border-[#93da43]" : "border-white/20",
            hovered && "bg-[#0d423a]",
          )}
        >
          <span className={cn("w-5 text-right text-xs font-bold tabular-nums", level.lit ? "text-[#b4e979]" : "text-white/40")}>
            {level.number}
          </span>
          <span className="max-w-24 leading-tight lg:max-w-44">
            <span className={cn("block truncate text-xs font-semibold", level.id ? "text-white" : "text-white/40")}>
              {level.name}{level.mine ? " (tu)" : ""}
            </span>
            {level.status ? (
              <span className="hidden truncate text-[11px] text-white/65 lg:block">{level.status}</span>
            ) : null}
            {level.needsHelp ? <span className="block text-[11px] font-semibold text-[#ffc266]">Precisa de ajuda</span> : null}
            {level.presence ? (
              <span className="block truncate text-[11px] text-[#b4e979]">{level.presence}</span>
            ) : null}
          </span>
        </span>
      </div>
    </Html>
  );
}

const Storey = memo(function Storey({ level, hovered, still, onHover, onEnter }: {
  level: Level;
  hovered: boolean;
  still: boolean;
  onHover: (id: string | null) => void;
  onEnter: (level: Level) => void;
}) {
  const look = level.lit ? LIT : DIM;
  const edge = hovered ? SHARED.edgeMine : level.lit ? SHARED.edge : SHARED.edgeOff;
  const desks = level.agents.slice(0, MAX_DESKS);
  const rows = desks.length > 5 ? 2 : 1;
  const open = level.id !== null;
  return (
    <group
      position={[0, (level.number - 1) * HEIGHT, 0]}
      onPointerOver={(event) => {
        event.stopPropagation();
        if (open) onHover(level.id);
      }}
      onPointerOut={() => onHover(null)}
      onClick={(event) => {
        event.stopPropagation();
        // The end of a drag is not a click.
        if (open && event.delta < 6) onEnter(level);
      }}
    >
      <Block at={[0, 0, 0]} size={[WIDTH + 0.3, 0.14, DEPTH + 0.3]} look={SHARED.slab} />
      <Block at={[0, 0.08, 0]} size={[WIDTH, 0.03, DEPTH]} look={look.floor} />
      <Block at={[0, 0, DEPTH / 2 + 0.17]} size={[WIDTH + 0.36, 0.07, 0.05]} look={edge} />
      <Block at={[WIDTH / 2 + 0.17, 0, 0]} size={[0.05, 0.07, DEPTH + 0.36]} look={edge} />
      <Block at={[-WIDTH / 2 + 0.04, HEIGHT / 2, 0]} size={[0.08, HEIGHT, DEPTH]} look={look.side} />
      <BackWall level={level} />

      {desks.map((agent, index) => {
        const row = index % rows;
        const inRow = Math.ceil((desks.length - row) / rows);
        const x = (Math.floor(index / rows) - (inRow - 1) / 2) * 1.95 - 0.3 + row * 0.5;
        const z = rows === 1 ? 0.5 : row === 0 ? 1.1 : -0.7;
        const working = agent.status === "working";
        return (
          <group key={agent.id} position={[x, 0.09, z]}>
            <DeskRobot agent={agent} at={[0, 0.12, -0.45]} still={still} />
            <Block at={[0, 0.42, 0.1]} size={[1.25, 0.07, 0.55]} look={look.desk} />
            <Block at={[0, 0.2, 0.34]} size={[1.2, 0.4, 0.04]} look={look.wood} />
            <Block at={[0.4, 0.62, 0.12]} size={[0.38, 0.27, 0.03]} look={working ? SHARED.screenOn : SHARED.screenOff} />
          </group>
        );
      })}
      {level.lit ? <Plant at={[WIDTH / 2 - 0.55, 0.09, -1.4]} /> : null}
      {level.lit ? <Plant at={[-WIDTH / 2 + 0.6, 0.09, -1.7]} size={0.85} /> : null}

      {/* Placed so they fall between the wall panels when seen from the front. */}
      {[0.16, 0.45, 0.74, 1].map((share) => (
        <Block key={share} at={[(share - 0.5) * WIDTH, HEIGHT / 2, DEPTH / 2]} size={[0.035, HEIGHT, 0.035]} look={SHARED.frame} />
      ))}
      <Block at={[0, HEIGHT / 2, DEPTH / 2]} size={[WIDTH, HEIGHT, 0.01]} look={SHARED.glass} />
      <Block at={[WIDTH / 2, HEIGHT / 2, 0]} size={[0.01, HEIGHT, DEPTH]} look={SHARED.glass} />

      <Block at={[-WIDTH / 2 - SHAFT / 2 - 0.1, HEIGHT / 2, DEPTH / 2 - 0.35]} size={[0.95, HEIGHT * 0.72, 0.06]} look={SHARED.door} />
      <Block at={[-WIDTH / 2 - SHAFT / 2 - 0.1, HEIGHT / 2, DEPTH / 2 - 0.31]} size={[0.03, HEIGHT * 0.72, 0.03]} look={SHARED.frame} />

      <Label level={level} hovered={hovered} y={HEIGHT * 0.5} />
    </group>
  );
});

function Shaft({ levels, still }: { levels: number; still: boolean }) {
  const cabin = useRef<THREE.Mesh>(null);
  const height = levels * HEIGHT;
  const x = -WIDTH / 2 - SHAFT / 2 - 0.1;
  useFrame(({ clock }) => {
    if (!cabin.current || still) return;
    // Slow trip up and down, waiting a little at each end.
    const trip = Math.min(1, Math.max(0, 0.5 - 0.65 * Math.cos(clock.elapsedTime * 0.25)));
    cabin.current.position.y = HEIGHT / 2 + trip * (height - HEIGHT);
  });
  const sign = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const context = canvas.getContext("2d");
    if (context) {
      context.fillStyle = LOOK.green;
      context.fillRect(0, 0, 256, 256);
      const used = drawSymbol(context, 128, 104, 130, "#ffffff");
      context.fillStyle = used ? LOOK.limeSoft : "#ffffff";
      context.textAlign = "center";
      context.font = '700 40px "Open Sans", sans-serif';
      context.fillText(BRAND.name, 128, used ? 222 : 142, 230);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }, []);
  useEffect(() => () => sign.dispose(), [sign]);
  return (
    <>
      <Block at={[x, height / 2 + 1.2, -0.4]} size={[SHAFT, height + 2.4, DEPTH - 0.8]} look={SHARED.frame} />
      <Block at={[x + SHAFT / 2 + 0.03, height / 2, DEPTH / 2 + 0.17]} size={[0.06, height, 0.06]} look={SHARED.edge} />
      <mesh ref={cabin} geometry={box} material={SHARED.cabin} position={[x, HEIGHT / 2, DEPTH / 2 - 0.29]} scale={[0.7, HEIGHT * 0.6, 0.02]} />
      <mesh position={[x, height + 1.3, DEPTH / 2 - 0.78]}>
        <planeGeometry args={[1.75, 1.75]} />
        <meshBasicMaterial map={sign} toneMapped={false} />
      </mesh>
    </>
  );
}

/** The rooftop from outside. Up there, it is a place of its own. */
function Terrace({ level, hovered, onHover, onEnter }: {
  level: Level;
  hovered: boolean;
  onHover: (id: string | null) => void;
  onEnter: (level: Level) => void;
}) {
  const edge = hovered ? SHARED.edgeMine : SHARED.edge;
  return (
    <group
      position={[0, (level.number - 1) * HEIGHT, 0]}
      onPointerOver={(event) => {
        event.stopPropagation();
        onHover(level.id);
      }}
      onPointerOut={() => onHover(null)}
      onClick={(event) => {
        event.stopPropagation();
        if (event.delta < 6) onEnter(level);
      }}
    >
      <Touch at={[0, 1.2, 0]} size={[WIDTH, 2.4, DEPTH]} />
      <Block at={[0, 0, 0]} size={[WIDTH + 0.3, 0.16, DEPTH + 0.3]} look={SHARED.slab} />
      <Block at={[0, 0, DEPTH / 2 + 0.17]} size={[WIDTH + 0.36, 0.09, 0.05]} look={edge} />
      <Block at={[WIDTH / 2 + 0.17, 0, 0]} size={[0.05, 0.09, DEPTH + 0.36]} look={edge} />
      <Block at={[0, 0.35, DEPTH / 2]} size={[WIDTH, 0.55, 0.01]} look={SHARED.glass} />
      <Block at={[0, 0.63, DEPTH / 2]} size={[WIDTH, 0.03, 0.03]} look={SHARED.edgeOff} />
      <Block at={[0, 1.35, -1.6]} size={[4.4, 2, 0.1]} look={edge} />
      <mesh position={[0, 1.35, -1.54]}>
        <planeGeometry args={[4.25, 1.86]} />
        <meshBasicMaterial map={useScreenPreview(level)} toneMapped={false} />
      </mesh>
      <Block at={[-4.4, 0.16, 0.7]} size={[2.6, 0.18, 1.7]} look={LIT.floor} />
      <Block at={[-4.4, 0.2, 0.7]} size={[2.3, 0.16, 1.4]} look={SHARED.water} />
      {[3, 5.8].map((x) => (
        <Block key={x} at={[x, 0.85, 0.9]} size={[0.08, 1.6, 0.08]} look={SHARED.frame} />
      ))}
      {Array.from({ length: 6 }, (_, index) => (
        <Block key={index} at={[3 + index * 0.56, 1.66, 0]} size={[0.07, 0.07, 2.2]} look={SHARED.frame} />
      ))}
      <Block at={[4.4, 0.3, 0]} size={[1.9, 0.4, 0.75]} look={LIT.sofa} />
      {[-6, -2.8, 6].map((x, index) => (
        <Plant key={x} at={[x, 0.08, 1.2 - (index % 2) * 2.4]} size={1.1 + (index % 3) * 0.2} />
      ))}
      <Label level={level} hovered={hovered} y={0.9} />
    </group>
  );
}

const useScreenPreview = (level: Level) => {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 224;
    const context = canvas.getContext("2d");
    if (context) {
      context.fillStyle = LOOK.green;
      context.fillRect(0, 0, 512, 224);
      drawSymbol(context, 256, 82, 110, "#ffffff");
      context.textAlign = "center";
      context.fillStyle = LOOK.limeSoft;
      context.font = '600 34px "Open Sans", sans-serif';
      context.fillText(level.name, 256, 186, 480);
    }
    return toTexture(canvas);
  }, [level.name]);
  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
};

type Controls = { target: THREE.Vector3; enabled: boolean; update: () => void };

/** Frames the building, and flies into a floor when one is chosen. */
function Camera({ levels, entering, still }: { levels: number; entering: Level | null; still: boolean }) {
  const { camera, size, gl } = useThree();
  const controls = useThree((state) => state.controls) as unknown as Controls | null;
  const top = levels * HEIGHT + 2.6;
  const visible = Math.min(top, FLOORS_IN_VIEW * HEIGHT + 2.6);
  const scrolls = top > visible;
  const aspect = size.width / size.height;

  useLayoutEffect(() => {
    if (!controls || !(camera instanceof THREE.PerspectiveCamera)) return;
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    // Room for the labels, which keep their size whatever the distance.
    const labels = Math.min(0.5, (size.width < 1024 ? 170 : 260) / size.width);
    const wide = (WIDTH + SHAFT + 3) / (1 - labels) / (2 * half * aspect);
    const distance = Math.max((visible * 1.1) / (2 * half), wide) + DEPTH / 2;
    const shift = labels * distance * half * aspect * 0.55;
    controls.target.set(shift, visible / 2 - 0.4, 0);
    camera.position.set(shift + distance * 0.26, visible / 2 + distance * 0.02, distance * 0.965);
    controls.update();
  }, [aspect, camera, controls, size.width, visible]);

  useEffect(() => {
    if (!scrolls || !controls) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const next = THREE.MathUtils.clamp(controls.target.y - event.deltaY * 0.02, visible / 2 - 0.4, top - visible / 2);
      camera.position.y += next - controls.target.y;
      controls.target.y = next;
      controls.update();
    };
    gl.domElement.addEventListener("wheel", onWheel, { passive: false });
    return () => gl.domElement.removeEventListener("wheel", onWheel);
  }, [camera, controls, gl, scrolls, top, visible]);

  useFrame((_, delta) => {
    if (!entering || still || !controls) return;
    const ease = 1 - Math.exp(-delta * 6);
    const y = (entering.number - 0.5) * HEIGHT;
    controls.target.lerp(new THREE.Vector3(0, y, 0), ease);
    camera.position.lerp(new THREE.Vector3(0, y + 0.3, DEPTH + 14), ease);
    controls.update();
  });

  return (
    <OrbitControls
      makeDefault
      enabled={!entering}
      enablePan={false}
      enableZoom={!scrolls}
      minDistance={25}
      maxDistance={260}
      minAzimuthAngle={-0.35}
      maxAzimuthAngle={0.75}
      minPolarAngle={1.2}
      maxPolarAngle={1.62}
      rotateSpeed={0.5}
    />
  );
}

export function Tower({ levels, onEnter }: { levels: Level[]; onEnter: (id: string) => void }) {
  const storeys = levels.slice(0, -1);
  const rooftop = levels.at(-1);
  const [hovered, setHovered] = useState<string | null>(null);
  const [entering, setEntering] = useState<Level | null>(null);
  const [still] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  useEffect(() => {
    if (!entering?.id) return;
    const { id } = entering;
    const timer = window.setTimeout(() => onEnter(id), still ? 0 : ENTER_MS);
    return () => window.clearTimeout(timer);
  }, [entering, onEnter, still]);

  return (
    <div
      className={cn(
        "h-full w-full bg-[linear-gradient(#050d14_0%,#0a1f2a_45%,#0d423a_100%)]",
        hovered && "cursor-pointer",
        entering && "[&_.tower-label]:opacity-0",
      )}
    >
      <Canvas dpr={[1, 1.75]} camera={{ fov: LENS, near: 1, far: 500, position: [15, 12, 70] }}>
        <ambientLight intensity={0.9} color="#e4f2ea" />
        <directionalLight position={[8, 20, 18]} intensity={1.3} />
        <City />
        <Shaft levels={storeys.length} still={still} />
        {storeys.map((level) => (
          <Storey
            key={level.number}
            level={level}
            hovered={level.id !== null && hovered === level.id}
            still={still}
            onHover={setHovered}
            onEnter={setEntering}
          />
        ))}
        {rooftop ? (
          <Terrace level={rooftop} hovered={hovered === rooftop.id} onHover={setHovered} onEnter={setEntering} />
        ) : null}
        <Block at={[-1, -0.5, 0]} size={[WIDTH + SHAFT + 3, 0.8, DEPTH + 2]} look={SHARED.slab} />
        <mesh position={[0, -0.92, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[150, 48]} />
          <meshBasicMaterial color="#071512" />
        </mesh>
        <Camera levels={storeys.length} entering={entering} still={still} />
      </Canvas>
    </div>
  );
}
