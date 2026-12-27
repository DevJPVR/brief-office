"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { agentColor, hash, LOOK } from "@building/lib/look";
import type { FloorAgent } from "@building/lib/service";

/** Pieces shared by the building view and the rooftop. */

export const box = new THREE.BoxGeometry(1, 1, 1);
export const material = (color: string, emissive = 0) =>
  new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: emissive, roughness: 0.7 });
export const glow = (color: string) => new THREE.MeshBasicMaterial({ color, toneMapped: false });

// Shared by every floor, so a tall building stays cheap to draw.
export const LIT = {
  floor: material("#8fa59b", 0.18),
  side: material("#a9beb3", 0.15),
  desk: material("#f1f6f2", 0.2),
  wood: material("#b07b48", 0.3),
  sofa: material("#1f7a45", 0.35),
};
export const DIM = {
  floor: material("#14231f", 0.15),
  side: material("#182b26", 0.15),
  desk: material("#20352f", 0.1),
  wood: material("#2a3a30", 0.1),
  sofa: material("#14302a", 0.1),
};
export const SHARED = {
  slab: material("#0a1412"),
  frame: material("#0b1a17"),
  dark: material("#0c1614"),
  leaf: material("#3f9d4f", 0.3),
  edge: glow(LOOK.lime),
  edgeMine: glow("#ffffff"),
  edgeOff: glow("#1d4a40"),
  screenOn: glow("#a5f0c5"),
  screenOff: material("#16211e"),
  water: new THREE.MeshStandardMaterial({ color: "#2bb7c4", emissive: "#1593a5", emissiveIntensity: 0.7, roughness: 0.15 }),
  door: material("#437570", 0.35),
  cabin: glow("#dff7c8"),
  glass: new THREE.MeshBasicMaterial({ color: "#9fe8d0", transparent: true, opacity: 0.045, depthWrite: false }),
};

export const Block = ({ at, size, look }: {
  at: [number, number, number];
  size: [number, number, number];
  look: THREE.Material;
}) => <mesh geometry={box} material={look} position={at} scale={size} />;

export function RobotBody({ id, working }: { id: string; working: boolean }) {
  const color = agentColor(id);
  return (
    <>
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
    </>
  );
}

/** An agent at its desk. */
export function DeskRobot({ agent, at, still }: { agent: FloorAgent; at: [number, number, number]; still: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const working = agent.status === "working";
  const phase = hash(agent.id) % 7;
  useFrame(({ clock }) => {
    if (!ref.current || still) return;
    const time = clock.elapsedTime * (working ? 5 : 1.2) + phase;
    ref.current.position.y = at[1] + Math.sin(time) * (working ? 0.035 : 0.012);
    ref.current.rotation.y = Math.sin(time * 0.31) * (working ? 0.12 : 0.35);
  });
  return (
    <group ref={ref} position={at}>
      <RobotBody id={agent.id} working={working} />
    </group>
  );
}

export function Plant({ at, size = 1 }: { at: [number, number, number]; size?: number }) {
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

/** An unseen box, so the gaps between small things react to the pointer too. */
export const Touch = ({ at, size }: { at: [number, number, number]; size: [number, number, number] }) => (
  <mesh geometry={box} position={at} scale={size} visible={false} />
);

/**
 * Buildings far behind, with a few windows lit. The same city every time.
 * "below" makes them reach further down, for when they are seen from high up.
 */
export function City({ below = 0 }: { below?: number }) {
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
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.y = 1 + Math.round(below / 16);
    return texture;
  }, [below]);
  useEffect(() => () => windows.dispose(), [windows]);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const matrix = new THREE.Matrix4();
    for (let index = 0; index < count; index += 1) {
      const seed = hash(`tower${index * 7919}`);
      const height = 7 + (seed % 17) + below;
      matrix.makeScale(4 + (seed % 5), height, 4);
      matrix.setPosition((index - count / 2) * 3.6, height / 2 - 3 - below, -50 - ((seed >> 5) % 30));
      mesh.setMatrixAt(index, matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [below]);
  return (
    <instancedMesh ref={ref} args={[box, undefined, count]}>
      <meshBasicMaterial map={windows} color="#8a9a95" />
    </instancedMesh>
  );
}

/** Turns a drawing into a texture that is cleaned up by whoever made it. */
export const toTexture = (canvas: HTMLCanvasElement) => {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
};
