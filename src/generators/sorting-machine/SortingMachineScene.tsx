import { useThree } from "@react-three/fiber";
import { ThreeCanvas } from "@remotion/three";
import type React from "react";
import { useLayoutEffect, useMemo, useRef } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import { colors } from "../../brand/tokens.ts";
import { channelValue, type Motion } from "../../lib/motion.ts";
import type { GeneratorSceneProps } from "../registry.ts";
import { Counter } from "./Counter.tsx";
import {
  CENTER_FROM_TOP,
  CHIP_DEPTH,
  CHIP_THICKNESS,
  cameraPosition,
  chipColor,
  FOV_DEGREES,
  type Framing,
  frameStack,
} from "./layout.ts";

const CHANNELS = ["x", "y", "z", "length", "pop", "glow"] as const;
/** How far each chip's halo reaches past it, in slot units. */
const HALO_EXTRA_LENGTH = 2.4;
const HALO_HEIGHT = 3.4 * CHIP_THICKNESS;
const HALO_STRENGTH = 0.8;

function channelIndices(motion: Motion): Record<(typeof CHANNELS)[number], number> {
  const out = {} as Record<(typeof CHANNELS)[number], number>;
  for (const name of CHANNELS) {
    const index = motion.channelIndex[name];
    if (index === undefined) throw new Error(`sorting-machine motion needs channel "${name}"`);
    out[name] = index;
  }
  return out;
}

/** A soft bar of light: bright along its middle line, fading out at the ends. Alpha only. */
function makeGlowTexture(): THREE.Texture {
  const width = 256;
  const height = 64;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No 2D canvas for the glow texture");
  const image = context.createImageData(width, height);
  for (let j = 0; j < height; j++) {
    const dy = (j + 0.5) / height - 0.5;
    const across = Math.exp(-(dy * dy) / (2 * 0.13 * 0.13));
    for (let i = 0; i < width; i++) {
      const u = (i + 0.5) / width;
      const edge = Math.min(u, 1 - u) / 0.12;
      const along = edge >= 1 ? 1 : edge * edge * (3 - 2 * edge);
      const k = (j * width + i) * 4;
      image.data[k] = 255;
      image.data[k + 1] = 255;
      image.data[k + 2] = 255;
      image.data[k + 3] = Math.round(255 * across * along);
    }
  }
  context.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

const CameraRig: React.FC<{ framing: Framing; scene: Motion }> = ({ framing, scene }) => {
  const frame = useCurrentFrame();
  const camera = useThree((state) => state.camera);
  // Runs before @remotion/three renders the frame, so the camera is in place for this frame.
  useLayoutEffect(() => {
    const [x, y, z] = cameraPosition(framing, channelValue(scene, frame, "zoom"), channelValue(scene, frame, "yaw"));
    camera.position.set(x, y, z);
    camera.lookAt(0, framing.targetY, 0);
  }, [camera, framing, scene, frame]);
  return null;
};

/** A faint circuit grid on a board behind the stack. */
const Board: React.FC<{ count: number; longest: number }> = ({ count, longest }) => {
  const geometry = useMemo(() => {
    const halfW = longest * 1.6;
    const halfH = count * 1.1;
    const step = 2;
    const z = -6;
    const points: number[] = [];
    for (let x = -Math.floor(halfW / step) * step; x <= halfW; x += step) points.push(x, -halfH, z, x, halfH, z);
    for (let y = -Math.floor(halfH / step) * step; y <= halfH; y += step) points.push(-halfW, y, z, halfW, y, z);
    const result = new THREE.BufferGeometry();
    result.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    return result;
  }, [count, longest]);
  return (
    <lineSegments geometry={geometry}>
      <lineBasicMaterial color={colors.border} transparent opacity={0.35} />
    </lineSegments>
  );
};

const Chips: React.FC<{ motion: Motion; count: number }> = ({ motion, count }) => {
  const frame = useCurrentFrame();
  const bodyRef = useRef<THREE.InstancedMesh>(null);
  const haloRef = useRef<THREE.InstancedMesh>(null);
  const ch = useMemo(() => channelIndices(motion), [motion]);
  const glowTexture = useMemo(() => makeGlowTexture(), []);
  const work = useMemo(
    () => ({
      object: new THREE.Object3D(),
      color: new THREE.Color(),
      white: new THREE.Color(colors.white),
      // Chip k has value k / (count - 1): its colour never changes, only how brightly it glows.
      base: Array.from({ length: count }, (_, k) => new THREE.Color(chipColor(k / Math.max(count - 1, 1)))),
    }),
    [count],
  );

  useLayoutEffect(() => {
    const body = bodyRef.current;
    const halo = haloRef.current;
    if (!body || !halo) return;
    const f = Math.min(frame, motion.frames - 1);
    const d = motion.data;
    for (let i = 0; i < motion.objects; i++) {
      const o = motion.offset(f, i);
      const x = d[o + ch.x] ?? 0;
      const y = d[o + ch.y] ?? 0;
      const z = d[o + ch.z] ?? 0;
      const length = d[o + ch.length] ?? 1;
      const pop = d[o + ch.pop] ?? 1;
      const glow = d[o + ch.glow] ?? 0;
      const base = work.base[i] ?? work.white;

      work.object.position.set(x, y, z);
      work.object.rotation.set(0, 0, 0);
      work.object.scale.set(length, CHIP_THICKNESS * pop, CHIP_DEPTH * pop);
      work.object.updateMatrix();
      body.setMatrixAt(i, work.object.matrix);
      // Bright moments wash the chip toward white.
      work.color.copy(base).lerp(work.white, Math.min(0.45, 0.25 * glow));
      body.setColorAt(i, work.color);

      work.object.position.set(x, y, z - CHIP_DEPTH * 0.5 - 0.05);
      work.object.scale.set(length + HALO_EXTRA_LENGTH, HALO_HEIGHT * pop, 1);
      work.object.updateMatrix();
      halo.setMatrixAt(i, work.object.matrix);
      work.color.copy(base).multiplyScalar(HALO_STRENGTH * glow);
      halo.setColorAt(i, work.color);
    }
    for (const mesh of [body, halo]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }, [frame, motion, ch, work]);

  return (
    <>
      <instancedMesh ref={haloRef} args={[undefined, undefined, motion.objects]} frustumCulled={false} renderOrder={1}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          map={glowTexture}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </instancedMesh>
      <instancedMesh ref={bodyRef} args={[undefined, undefined, motion.objects]} frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial roughness={0.38} metalness={0.15} />
      </instancedMesh>
    </>
  );
};

/** The payoff's scanline: a bright line with a soft halo that sweeps down the sorted stack. */
const Scanline: React.FC<{ scene: Motion; longest: number }> = ({ scene, longest }) => {
  const frame = useCurrentFrame();
  const groupRef = useRef<THREE.Group>(null);
  const coreRef = useRef<THREE.MeshBasicMaterial>(null);
  const haloRef = useRef<THREE.MeshBasicMaterial>(null);
  const glowTexture = useMemo(() => makeGlowTexture(), []);
  useLayoutEffect(() => {
    const alpha = channelValue(scene, frame, "scanAlpha");
    if (groupRef.current) {
      groupRef.current.visible = alpha > 0.001;
      groupRef.current.position.set(0, channelValue(scene, frame, "scanY"), CHIP_DEPTH);
    }
    if (coreRef.current) coreRef.current.opacity = 0.95 * alpha;
    if (haloRef.current) haloRef.current.opacity = 0.55 * alpha;
  }, [scene, frame]);
  const width = longest * 1.3;
  return (
    <group ref={groupRef} visible={false}>
      <mesh renderOrder={2}>
        <planeGeometry args={[width, 0.09]} />
        <meshBasicMaterial ref={coreRef} color={colors.white} transparent depthWrite={false} toneMapped={false} blending={THREE.AdditiveBlending} />
      </mesh>
      <mesh renderOrder={2}>
        <planeGeometry args={[width * 1.1, 3]} />
        <meshBasicMaterial
          ref={haloRef}
          map={glowTexture}
          color={colors.cyan}
          transparent
          depthWrite={false}
          toneMapped={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
    </group>
  );
};

/** A soft burst of light over the scene when the chord lands. */
const Flash: React.FC<{ scene: Motion }> = ({ scene }) => {
  const frame = useCurrentFrame();
  const flash = channelValue(scene, frame, "flash");
  if (flash <= 0.001) return null;
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(ellipse 70% 45% at 50% ${CENTER_FROM_TOP * 100}%, ${colors.cyan} 0%, transparent 70%)`,
        opacity: 0.35 * flash,
        mixBlendMode: "screen",
        pointerEvents: "none",
      }}
    />
  );
};

const Vignette: React.FC = () => (
  <AbsoluteFill
    style={{
      background: `radial-gradient(ellipse 85% 70% at 50% ${CENTER_FROM_TOP * 100}%, transparent 55%, ${colors.midnight} 100%)`,
      opacity: 0.85,
      pointerEvents: "none",
    }}
  />
);

export const SortingMachineScene: React.FC<GeneratorSceneProps> = ({ result, motion, scene }) => {
  const { width, height } = useVideoConfig();
  const params = result.generator;
  if (params.type !== "sorting-machine") throw new Error(`SortingMachineScene cannot draw a ${params.type} result`);
  const count = params.count;
  const longest = useMemo(() => {
    const index = motion.channelIndex.length;
    if (index === undefined) throw new Error('sorting-machine motion needs channel "length"');
    let most = 0;
    for (let i = 0; i < motion.objects; i++) most = Math.max(most, motion.data[motion.offset(0, i) + index] ?? 0);
    return most;
  }, [motion]);
  const framing = useMemo(() => frameStack(count, longest, width, height), [count, longest, width, height]);
  return (
    <>
      <ThreeCanvas
        width={width}
        height={height}
        camera={{ position: [0, framing.targetY, framing.distance], fov: FOV_DEGREES, near: framing.distance * 0.05, far: framing.distance * 4 }}
      >
        <color attach="background" args={[colors.midnight]} />
        <ambientLight intensity={0.55} />
        <directionalLight position={[-0.4, 1, 0.8]} intensity={2.2} />
        <directionalLight position={[1, -0.3, -0.6]} intensity={0.9} color={colors.cyan} />
        <CameraRig framing={framing} scene={scene} />
        <Board count={count} longest={longest} />
        <Chips motion={motion} count={count} />
        <Scanline scene={scene} longest={longest} />
      </ThreeCanvas>
      <Vignette />
      <Flash scene={scene} />
      <Counter scene={scene} count={count} algorithm={params.algorithm} />
    </>
  );
};
