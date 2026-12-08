import { useThree } from "@react-three/fiber";
import { ThreeCanvas } from "@remotion/three";
import type React from "react";
import { useLayoutEffect, useMemo, useRef } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import { colors } from "../../brand/tokens.ts";
import type { GeneratorResult } from "../../domain/contracts/generator.ts";
import { channelValue, type Motion } from "../../lib/motion.ts";
import type { GeneratorSceneProps } from "../registry.ts";
import { cameraDistance, FOV_DEGREES } from "./layout.ts";
import { guideOpacity, shockwave } from "./payoff.ts";

type OrbitGridParams = Extract<GeneratorResult["generator"], { type: "orbit-grid" }>;

function orbSize(params: OrbitGridParams): number {
  const ringGap = params.maxRadius / params.rings;
  const innerSpacing = (2 * Math.PI * ringGap) / params.perRing;
  return Math.min(Math.max(0.3 * Math.min(ringGap, innerSpacing * 1.6), 0.008), 0.12);
}

/** Moves the camera in and out with the scene's zoom channel. */
const CameraRig: React.FC<{ distance: number; scene: Motion }> = ({ distance, scene }) => {
  const frame = useCurrentFrame();
  const camera = useThree((state) => state.camera);
  // Runs before @remotion/three renders the frame, like the orbs below.
  useLayoutEffect(() => {
    camera.position.set(0, 0, distance / channelValue(scene, frame, "zoom"));
  }, [camera, distance, scene, frame]);
  return null;
};

const RingGuides: React.FC<{ params: OrbitGridParams; scene: Motion }> = ({ params, scene }) => {
  const frame = useCurrentFrame();
  const materialRef = useRef<THREE.LineBasicMaterial>(null);
  const geometry = useMemo(() => {
    const segments = 160;
    const points: number[] = [];
    for (let ring = 0; ring < params.rings; ring++) {
      const radius = (params.maxRadius * (ring + 1)) / params.rings;
      for (let i = 0; i < segments; i++) {
        const a0 = (i / segments) * Math.PI * 2;
        const a1 = ((i + 1) / segments) * Math.PI * 2;
        points.push(radius * Math.cos(a0), radius * Math.sin(a0), 0, radius * Math.cos(a1), radius * Math.sin(a1), 0);
      }
    }
    const result = new THREE.BufferGeometry();
    result.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    return result;
  }, [params]);

  useLayoutEffect(() => {
    if (materialRef.current) materialRef.current.opacity = guideOpacity(channelValue(scene, frame, "flash"));
  }, [scene, frame]);

  return (
    <lineSegments geometry={geometry}>
      <lineBasicMaterial ref={materialRef} color={colors.border} transparent opacity={guideOpacity(0)} />
    </lineSegments>
  );
};

/** A ring of light that races out from the centre on the sync. */
const Shockwave: React.FC<{ params: OrbitGridParams; scene: Motion }> = ({ params, scene }) => {
  const frame = useCurrentFrame();
  const meshRef = useRef<THREE.Mesh>(null);
  const materialRef = useRef<THREE.MeshBasicMaterial>(null);
  useLayoutEffect(() => {
    const wave = shockwave(channelValue(scene, frame, "wave"), params.maxRadius);
    if (meshRef.current) {
      meshRef.current.visible = wave.opacity > 0;
      meshRef.current.scale.setScalar(Math.max(wave.radius, 1e-3));
    }
    if (materialRef.current) materialRef.current.opacity = wave.opacity;
  }, [scene, frame, params.maxRadius]);
  return (
    <mesh ref={meshRef} visible={false}>
      <ringGeometry args={[0.975, 1, 192]} />
      <meshBasicMaterial ref={materialRef} color={colors.cyan} transparent opacity={0} toneMapped={false} />
    </mesh>
  );
};

const Orbs: React.FC<{ params: OrbitGridParams; motion: Motion }> = ({ params, motion }) => {
  const frame = useCurrentFrame();
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const size = orbSize(params);
  const work = useMemo(
    () => ({
      object: new THREE.Object3D(),
      color: new THREE.Color(),
      lead: new THREE.Color(colors.cyan),
      follower: new THREE.Color(colors.iceBlue),
    }),
    [],
  );
  const ch = motion.channelIndex;
  const [cx, cy, cz, cScale, cGlow] = [ch.x, ch.y, ch.z, ch.scale, ch.glow];
  if (cx === undefined || cy === undefined || cz === undefined || cScale === undefined || cGlow === undefined) {
    throw new Error("orbit-grid motion needs channels x, y, z, scale, glow");
  }

  // Runs before @remotion/three renders the frame, so the canvas always shows this frame's state.
  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const f = Math.min(frame, motion.frames - 1);
    const d = motion.data;
    for (let i = 0; i < motion.objects; i++) {
      const o = motion.offset(f, i);
      work.object.position.set(d[o + cx] ?? 0, d[o + cy] ?? 0, d[o + cz] ?? 0);
      work.object.scale.setScalar(size * (d[o + cScale] ?? 1));
      work.object.updateMatrix();
      mesh.setMatrixAt(i, work.object.matrix);
      const isLead = i % params.perRing === 0;
      work.color.copy(isLead ? work.lead : work.follower).multiplyScalar(d[o + cGlow] ?? 1);
      mesh.setColorAt(i, work.color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [frame, motion, params, size, work, cx, cy, cz, cScale, cGlow]);

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, motion.objects]} frustumCulled={false}>
      <sphereGeometry args={[1, 20, 14]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  );
};

/** A soft burst of light over the scene, at its brightest on the sync. */
const Glow: React.FC<{ scene: Motion }> = ({ scene }) => {
  const frame = useCurrentFrame();
  const flash = channelValue(scene, frame, "flash");
  if (flash <= 0.001) return null;
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(circle at 50% 50%, ${colors.cyan} 0%, transparent 55%)`,
        opacity: 0.22 * flash,
        mixBlendMode: "screen",
        pointerEvents: "none",
      }}
    />
  );
};

export const OrbitGridScene: React.FC<GeneratorSceneProps> = ({ result, motion, scene }) => {
  const { width, height } = useVideoConfig();
  const params = result.generator;
  if (params.type !== "orbit-grid") throw new Error(`OrbitGridScene cannot draw a ${params.type} result`);
  const distance = cameraDistance(params.maxRadius, width, height);
  return (
    <>
      <ThreeCanvas
        width={width}
        height={height}
        camera={{ position: [0, 0, distance], fov: FOV_DEGREES, near: distance * 0.05, far: distance * 4 }}
      >
        <color attach="background" args={[colors.midnight]} />
        <CameraRig distance={distance} scene={scene} />
        <RingGuides params={params} scene={scene} />
        <Shockwave params={params} scene={scene} />
        <Orbs params={params} motion={motion} />
      </ThreeCanvas>
      <Glow scene={scene} />
    </>
  );
};
