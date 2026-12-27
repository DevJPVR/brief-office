"use client";

import { Html, OrbitControls } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { twMerge as cn } from "tailwind-merge";
import { BRAND, drawSymbol } from "@building/lib/brand";
import type { Level } from "@building/lib/floors";
import { agentColor, hash, LOOK } from "@building/lib/look";
import type { FloorAgent } from "@building/lib/service";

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

const box = new THREE.BoxGeometry(1, 1, 1);
const material = (color: string, emissive = 0) =>
  new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: emissive, roughness: 0.7 });
const glow = (color: string) => new THREE.MeshBasicMaterial({ color, toneMapped: false });

// Shared by every floor, so a tall building stays cheap to draw.
const LIT = {
  floor: material("#8fa59b", 0.18),
  side: material("#a9beb3", 0.15),
  desk: material("#f1f6f2", 0.2),
  wood: material("#b07b48", 0.3),
  sofa: material("#1f7a45", 0.35),
};
const DIM = {
  floor: material("#14231f", 0.15),
  side: material("#182b26", 0.15),
  desk: material("#20352f", 0.1),
  wood: material("#2a3a30", 0.1),
  sofa: material("#14302a", 0.1),
};
const SHARED = {
  slab: material("#0a1412"),
  frame: material("#0b1a17"),
  dark: material("#0c1614"),
  leaf: material("#3f9d4f", 0.3),
  edge: glow(LOOK.lime),
  edgeMine: glow("#ffffff"),
  edgeOff: glow("#1d4a40"),
  screenOn: glow("#a5f0c5"),
  screenOff: material("#16211e"),
  door: material("#437570", 0.35),
  cabin: glow("#dff7c8"),
  glass: new THREE.MeshBasicMaterial({ color: "#9fe8d0", transparent: true, opacity: 0.045, depthWrite: false }),
};

const Block = ({ at, size, look }: {
  at: [number, number, number];
  size: [number, number, number];
  look: THREE.Material;
}) => <mesh geometry={box} material={look} position={at} scale={size} />;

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
    if (agents.length === 0) write(level.id && level.number > 0 ? "Sem agentes" : "Bem-vindo", 1056, 132, 28, "#9db5ad", 350);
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

function Robot({ agent, at, still }: { agent: FloorAgent; at: [number, number, number]; still: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const working = agent.status === "working";
  const color = agentColor(agent.id);
  const phase = hash(agent.id) % 7;
  useFrame(({ clock }) => {
    if (!ref.current || still) return;
    const time = clock.elapsedTime * (working ? 5 : 1.2) + phase;
    ref.current.position.y = at[1] + Math.sin(time) * (working ? 0.035 : 0.012);
    ref.current.rotation.y = Math.sin(time * 0.31) * (working ? 0.12 : 0.35);
  });
  return (
    <group ref={ref} position={at}>
      <mesh position={[0, 0.2, 0]}>
        <capsuleGeometry args={[0.17, 0.2, 4, 12]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={working ? 0.5 : 0.15} />
      </mesh>
      <mesh position={[0, 0.62, 0]}>
        <sphereGeometry args={[0.21, 18, 14]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={working ? 0.5 : 0.15} />
      </mesh>
      <Block at={[0, 0.63, 0.16]} size={[0.28, 0.14, 0.1]} look={SHARED.dark} />
      <Block at={[-0.06, 0.63, 0.215]} size={[0.045, 0.045, 0.01]} look={working ? SHARED.edge : SHARED.edgeOff} />
      <Block at={[0.06, 0.63, 0.215]} size={[0.045, 0.045, 0.01]} look={working ? SHARED.edge : SHARED.edgeOff} />
    </group>
  );
}

function Plant({ at, size = 1 }: { at: [number, number, number]; size?: number }) {
  return (
    <group position={at} scale={size}>
      <mesh position={[0, 0.16, 0]} material={SHARED.frame}>
        <cylinderGeometry args={[0.17, 0.13, 0.32, 12]} />
      </mesh>
      {[[0, 0.62, 0, 0.27], [0.13, 0.88, 0.05, 0.2], [-0.12, 0.98, -0.04, 0.17]].map(([x, y, z, radius]) => (
        <mesh key={y} position={[x, y, z]} material={SHARED.leaf}>
          <icosahedronGeometry args={[radius, 1]} />
        </mesh>
      ))}
    </group>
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
      position={[0, level.number * HEIGHT, 0]}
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
            <Robot agent={agent} at={[0, 0.12, -0.45]} still={still} />
            <Block at={[0, 0.42, 0.1]} size={[1.25, 0.07, 0.55]} look={look.desk} />
            <Block at={[0, 0.2, 0.34]} size={[1.2, 0.4, 0.04]} look={look.wood} />
            <Block at={[0.4, 0.62, 0.12]} size={[0.38, 0.27, 0.03]} look={working ? SHARED.screenOn : SHARED.screenOff} />
          </group>
        );
      })}
      {level.number === 0 ? (
        <>
          <Block at={[0, 0.42, -0.4]} size={[3, 0.68, 0.6]} look={LIT.wood} />
          <Block at={[0, 0.14, -0.08]} size={[3, 0.05, 0.05]} look={SHARED.edge} />
          <Block at={[-3.9, 0.3, 0.7]} size={[1.7, 0.4, 0.75]} look={LIT.sofa} />
          <Block at={[3.7, 0.3, 0.7]} size={[1.7, 0.4, 0.75]} look={LIT.sofa} />
        </>
      ) : null}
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

      <Html
        position={[WIDTH / 2 + 0.3, HEIGHT * 0.5, DEPTH / 2]}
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
              <span className={cn("block truncate text-xs font-semibold", open ? "text-white" : "text-white/40")}>
                {level.name}{level.mine ? " (tu)" : ""}
              </span>
              {level.status && level.number > 0 ? (
                <span className="hidden truncate text-[11px] text-white/65 lg:block">{level.status}</span>
              ) : null}
            </span>
          </span>
        </div>
      </Html>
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

function Terrace({ y }: { y: number }) {
  return (
    <group position={[0, y, 0]}>
      <Block at={[0, 0, 0]} size={[WIDTH + 0.3, 0.16, DEPTH + 0.3]} look={SHARED.slab} />
      <Block at={[0, 0, DEPTH / 2 + 0.17]} size={[WIDTH + 0.36, 0.09, 0.05]} look={SHARED.edge} />
      <Block at={[WIDTH / 2 + 0.17, 0, 0]} size={[0.05, 0.09, DEPTH + 0.36]} look={SHARED.edge} />
      <Block at={[0, 0.35, DEPTH / 2]} size={[WIDTH, 0.55, 0.01]} look={SHARED.glass} />
      <Block at={[0, 0.63, DEPTH / 2]} size={[WIDTH, 0.03, 0.03]} look={SHARED.edgeOff} />
      {[0.6, 5.4].map((x) => (
        <Block key={x} at={[x, 0.85, 1]} size={[0.08, 1.6, 0.08]} look={SHARED.frame} />
      ))}
      {Array.from({ length: 9 }, (_, index) => (
        <Block key={index} at={[0.6 + index * 0.6, 1.66, 0]} size={[0.07, 0.07, 2.6]} look={SHARED.frame} />
      ))}
      <Block at={[3, 1.6, 1.3]} size={[5, 0.04, 0.04]} look={SHARED.edge} />
      <Block at={[2, 0.3, 0]} size={[1.8, 0.4, 0.75]} look={LIT.sofa} />
      <Block at={[4.2, 0.3, 0]} size={[1.8, 0.4, 0.75]} look={LIT.sofa} />
      {[-5.6, -4.4, -3.1, -1.7, 5.9].map((x, index) => (
        <Plant key={x} at={[x, 0.08, 1.4 - (index % 2)]} size={1.1 + (index % 3) * 0.2} />
      ))}
    </group>
  );
}

/** Buildings far behind, with a few windows lit. The same city every time. */
function City() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const count = 70;
  const windows = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 128;
    const context = canvas.getContext("2d");
    if (context) {
      context.fillStyle = "#081a17";
      context.fillRect(0, 0, 64, 128);
      for (let index = 0; index < 128; index += 1) {
        const pick = hash(`window${index}`) % 100;
        if (pick > 30) continue;
        context.fillStyle = pick < 6 ? LOOK.lime : pick < 18 ? "#e9d9a4" : "#437570";
        context.globalAlpha = 0.55;
        context.fillRect((index % 8) * 8 + 2, Math.floor(index / 8) * 8 + 2, 4, 4);
      }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }, []);
  useEffect(() => () => windows.dispose(), [windows]);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const matrix = new THREE.Matrix4();
    for (let index = 0; index < count; index += 1) {
      const seed = hash(`tower${index * 7919}`);
      const height = 7 + (seed % 17);
      matrix.makeScale(4 + (seed % 5), height, 4);
      matrix.setPosition((index - count / 2) * 3.6, height / 2 - 3, -50 - ((seed >> 5) % 30));
      mesh.setMatrixAt(index, matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, []);
  return (
    <instancedMesh ref={ref} args={[box, undefined, count]}>
      <meshBasicMaterial map={windows} color="#8a9a95" />
    </instancedMesh>
  );
}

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
    const y = (entering.number + 0.5) * HEIGHT;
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
        <Shaft levels={levels.length} still={still} />
        {levels.map((level) => (
          <Storey
            key={level.number}
            level={level}
            hovered={level.id !== null && hovered === level.id}
            still={still}
            onHover={setHovered}
            onEnter={setEntering}
          />
        ))}
        <Terrace y={levels.length * HEIGHT} />
        <Block at={[-1, -0.5, 0]} size={[WIDTH + SHAFT + 3, 0.8, DEPTH + 2]} look={SHARED.slab} />
        <mesh position={[0, -0.92, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[150, 48]} />
          <meshBasicMaterial color="#071512" />
        </mesh>
        <Camera levels={levels.length} entering={entering} still={still} />
      </Canvas>
    </div>
  );
}
