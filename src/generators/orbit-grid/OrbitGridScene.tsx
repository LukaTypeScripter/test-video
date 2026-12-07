import { ThreeCanvas } from "@remotion/three";
import type React from "react";
import { useLayoutEffect, useMemo, useRef } from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import { colors } from "../../brand/tokens.ts";
import type { GeneratorResult } from "../../domain/contracts/generator.ts";
import type { Motion } from "../../lib/motion.ts";
import { cameraDistance, FOV_DEGREES } from "./layout.ts";

type OrbitGridParams = Extract<GeneratorResult["generator"], { type: "orbit-grid" }>;

function orbSize(params: OrbitGridParams): number {
  const ringGap = params.maxRadius / params.rings;
  const innerSpacing = (2 * Math.PI * ringGap) / params.perRing;
  return Math.min(Math.max(0.3 * Math.min(ringGap, innerSpacing * 1.6), 0.008), 0.12);
}

const RingGuides: React.FC<{ params: OrbitGridParams }> = ({ params }) => {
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

  return (
    <lineSegments geometry={geometry}>
      <lineBasicMaterial color={colors.border} transparent opacity={0.55} />
    </lineSegments>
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

export const OrbitGridScene: React.FC<{ result: GeneratorResult; motion: Motion }> = ({ result, motion }) => {
  const { width, height } = useVideoConfig();
  const params = result.generator;
  const distance = cameraDistance(params.maxRadius, width, height);
  return (
    <ThreeCanvas
      width={width}
      height={height}
      camera={{ position: [0, 0, distance], fov: FOV_DEGREES, near: distance * 0.05, far: distance * 4 }}
    >
      <color attach="background" args={[colors.midnight]} />
      <RingGuides params={params} />
      <Orbs params={params} motion={motion} />
    </ThreeCanvas>
  );
};
