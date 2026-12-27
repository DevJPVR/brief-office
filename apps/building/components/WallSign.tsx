"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { LOCAL_OFFICE_CANVAS_WIDTH } from "@/features/retro-office/core/district";
import { toWorld } from "@/features/retro-office/core/geometry";
import { BRAND, drawSymbol } from "@building/lib/brand";
import { LOOK } from "@building/lib/look";

/** The brand above the back wall of the office. */
export function WallSign() {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 256;
    const context = canvas.getContext("2d");
    if (context) {
      context.fillStyle = LOOK.deep;
      context.fillRect(0, 0, 1024, 256);
      context.font = '700 130px "Open Sans", sans-serif';
      context.fillStyle = "#ffffff";
      const gap = BRAND.symbol ? 40 : 0;
      const symbolWidth = BRAND.symbol ? (180 * BRAND.symbol.width) / BRAND.symbol.height : 0;
      const textWidth = Math.min(700, context.measureText(BRAND.name).width);
      const start = 512 - (symbolWidth + gap + textWidth) / 2;
      context.fillText(BRAND.name, start + symbolWidth + gap, 176, 700);
      drawSymbol(context, start + symbolWidth / 2, 128, 180, LOOK.lime);
    }
    const next = new THREE.CanvasTexture(canvas);
    next.colorSpace = THREE.SRGBColorSpace;
    next.anisotropy = 8;
    return next;
  }, []);
  useEffect(() => () => texture.dispose(), [texture]);
  const [x, , z] = toWorld(LOCAL_OFFICE_CANVAS_WIDTH / 2, 0);
  return (
    <group position={[x, 1.75, z]}>
      <mesh>
        <boxGeometry args={[5.2, 1.4, 0.1]} />
        <meshBasicMaterial color={LOOK.lime} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0, 0.06]}>
        <planeGeometry args={[5.08, 1.27]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
    </group>
  );
}
