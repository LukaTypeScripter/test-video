// SPIKE (not for merge): the glass count drawn in 3D with Three.js, from the same motion data as the
// 2D scene. Measures whether a realistic look (refractive glass, glossy flag marbles, reflections,
// soft shadows, 3D shards) renders at a usable speed in Remotion. The question, counter and answer
// card are the 2D scene's HTML overlays: the camera is framed so world units land where they do in 2D.
import { useThree } from "@react-three/fiber";
import { ThreeCanvas } from "@remotion/three";
import type React from "react";
import { useLayoutEffect, useMemo, useRef } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { useBrandFonts } from "../brand/fonts.ts";
import { colors } from "../brand/tokens.ts";
import { GlassCountLayout } from "../domain/contracts/generator.ts";
import { channelValue, type Motion } from "../lib/motion.ts";
import { GlassOverlays } from "../generators/glass-count/Overlays.tsx";
import type { GeneratorSceneProps } from "../generators/registry.ts";
import { useFlags } from "../generators/states-race/flags.ts";
import { hash01 } from "../generators/states-race/geometry.ts";

const FOV = 20;
const ELEVATION = 3.2; // the camera sits this far above the jar's middle, looking a few degrees down
const SLAB_DEPTH = 1.1; // the jar's depth, front to back
const SHARDS = 44;
const SLOW = 0.28;
const GRAVITY = 14;
const BREAKER = 2;

type Flags = Map<string, HTMLImageElement>;

/** World (2D, y down) to scene (y up). */
function toScene(layout: GlassCountLayout, x: number, y: number): [number, number] {
  return [x, layout.worldHeight - y];
}

/** A marble's skin: the flag across the front half of a sphere, the state's colour round the back. */
function marbleTexture(image: HTMLImageElement | undefined, body: string, dark: string): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no 2D canvas for a marble texture");
  ctx.fillStyle = body;
  ctx.fillRect(0, 0, 1024, 512);
  if (image) {
    // u = 0.25 faces the camera: the flag spans u 0.02..0.48 and the middle band of v
    ctx.drawImage(image, 20, 120, 472, 272);
  }
  ctx.fillStyle = dark;
  ctx.fillRect(0, 0, 1024, 40);
  ctx.fillRect(0, 472, 1024, 40);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** A reflective room lights everything, as a real studio would. */
const Environment: React.FC = () => {
  const { gl, scene } = useThree();
  useLayoutEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    scene.environmentIntensity = 0.9;
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = 1.05;
    return () => {
      env.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);
  return null;
};

/** Frames the jar like the 2D scene, with its zoom and shake. */
const CameraRig: React.FC<{ layout: GlassCountLayout; scene: Motion }> = ({ layout, scene }) => {
  const frame = useCurrentFrame();
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const distance = layout.worldHeight / 2 / Math.tan(((FOV / 2) * Math.PI) / 180);
  useLayoutEffect(() => {
    const zoom = channelValue(scene, frame, "zoom");
    const shake = 0.12 * channelValue(scene, frame, "shake");
    const [fx, fy] = toScene(layout, layout.worldWidth / 2, layout.worldHeight / 2);
    // zoom about the dropper rail, as the 2D scene does
    const [, railY] = toScene(layout, 0, layout.spoutY - 1.45 * layout.ballRadius);
    const cy = railY + (fy - railY) / zoom;
    camera.fov = FOV;
    camera.zoom = zoom;
    const sx = shake * Math.sin(frame * 2.7);
    const sy = shake * Math.cos(frame * 3.4);
    camera.position.set(fx + sx, cy + sy + ELEVATION, distance);
    camera.lookAt(fx + sx, cy + sy, 0);
    camera.near = distance * 0.5;
    camera.far = distance * 2;
    camera.updateProjectionMatrix();
  }, [camera, frame, layout, scene, distance]);
  return null;
};

/** Lit edges, so a clear slab reads as glass against the dark. */
const GlassEdges: React.FC<{ args: [number, number, number]; color: string; opacity: number }> = ({ args, color, opacity }) => {
  const geometry = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(...args)), [args]);
  return (
    <lineSegments geometry={geometry}>
      <lineBasicMaterial color={color} transparent opacity={opacity} toneMapped={false} />
    </lineSegments>
  );
};

/** The backdrop: deep navy, a little lighter behind the jar. */
function backdropTexture(): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 1024;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no 2D canvas for the backdrop");
  const g = ctx.createRadialGradient(256, 560, 20, 256, 560, 620);
  g.addColorStop(0, "#0E1A2C");
  g.addColorStop(0.55, "#060B14");
  g.addColorStop(1, "#020408");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 1024);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function glassMaterial(tint: string, roughness = 0.04): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: "#ffffff",
    metalness: 0,
    roughness,
    transmission: 1,
    thickness: 1.0,
    ior: 1.52,
    attenuationColor: new THREE.Color(tint),
    attenuationDistance: 1.1,
    specularIntensity: 1,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
    envMapIntensity: 1.2,
  });
}

/** The jar: a dark backdrop that takes the marbles' shadows, glass sides, and the glass floor. */
const Jar: React.FC<{ layout: GlassCountLayout; scene: Motion }> = ({ layout, scene }) => {
  const frame = useCurrentFrame();
  const paneRef = useRef<THREE.Group>(null);
  const crackRef = useRef<THREE.Mesh>(null);
  const sideMaterial = useMemo(() => glassMaterial("#9DEBFF"), []);
  const paneMaterial = useMemo(() => glassMaterial("#7FE6F0", 0.02), []);
  const cracks = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 2048;
    canvas.height = 256;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return { canvas, texture, drawn: -1 };
  }, []);
  const p = layout.pane;
  const [pax, pay] = toScene(layout, p.ax, p.ay);
  const paneWidth = p.bx - p.ax + 2 * p.radius;
  const paneHeight = 2 * p.radius;

  useLayoutEffect(() => {
    const strength = channelValue(scene, frame, "strength");
    const shown = channelValue(scene, frame, "pane");
    const mending = frame >= layout.mendFrame;
    const pane = paneRef.current;
    if (pane) {
      pane.visible = shown > 0.001;
      pane.scale.x = mending ? Math.max(shown, 0.001) : 1;
    }
    // stress tints the glass from clear cyan to hot red
    const hot = mending ? 0 : Math.max(0, 1 - strength * 2.2);
    paneMaterial.attenuationColor.setRGB(0.5 + 0.5 * hot, 0.9 - 0.55 * hot, 0.94 - 0.6 * hot);
    paneMaterial.roughness = 0.02 + (mending ? 0 : 0.18 * (1 - strength));
    // the cracks so far, drawn once each into the pane's surface
    const crack = crackRef.current;
    let count = 0;
    while (count < layout.impactFrames.length && (layout.impactFrames[count] ?? Infinity) <= frame) count++;
    if (crack) crack.visible = pane?.visible === true && !mending && count > 0;
    if (count !== cracks.drawn) {
      const ctx = cracks.canvas.getContext("2d");
      if (ctx) {
        ctx.clearRect(0, 0, 2048, 256);
        ctx.lineCap = "round";
        for (let i = 0; i < count; i++) {
          const power = layout.impactPower[i] ?? 0;
          const u = ((layout.impactX[i] ?? 0) - (p.ax - p.radius)) / paneWidth;
          const arms = 3 + Math.round(5 * Math.min(1, power * 8));
          const reach = (0.02 + 0.22 * Math.sqrt(Math.min(power, 0.5))) * 2048;
          for (let a = 0; a < arms; a++) {
            const angle = (a / arms) * 2 * Math.PI + hash01(i, a, 31);
            let x = u * 2048;
            let y = 128 + (hash01(i, a, 32) - 0.5) * 60;
            ctx.beginPath();
            ctx.moveTo(x, y);
            for (let k = 1; k <= 6; k++) {
              x += (Math.cos(angle) * reach * (0.6 + 0.8 * hash01(i, a * 10 + k, 33))) / 6;
              y += (Math.sin(angle) * 60 + (hash01(i, a * 10 + k, 34) - 0.5) * 50) / 6;
              ctx.lineTo(x, Math.min(Math.max(y, 6), 250));
            }
            ctx.strokeStyle = "rgba(240, 252, 255, 0.85)";
            ctx.lineWidth = 2.5;
            ctx.stroke();
          }
          ctx.fillStyle = "rgba(255, 255, 255, 0.7)";
          ctx.beginPath();
          ctx.arc(u * 2048, 128, 6 + 30 * Math.min(power * 8, 1), 0, 2 * Math.PI);
          ctx.fill();
        }
      }
      cracks.texture.needsUpdate = true;
      cracks.drawn = count;
    }
  }, [frame, layout, scene, paneMaterial, cracks, p.ax, p.radius, paneWidth]);

  const [backX, backY] = toScene(layout, layout.worldWidth / 2, layout.worldHeight / 2);
  const backdrop = useMemo(backdropTexture, []);
  const paneX = (pax + toScene(layout, p.bx, p.by)[0]) / 2;
  return (
    <>
      <mesh position={[backX, backY, -SLAB_DEPTH / 2 - 0.02]} receiveShadow>
        <planeGeometry args={[layout.worldWidth * 2.4, layout.worldHeight * 2]} />
        <meshStandardMaterial map={backdrop} roughness={0.9} metalness={0} envMapIntensity={0.15} />
      </mesh>
      <Dropper layout={layout} scene={scene} />
      {layout.walls.map((w, i) => {
        const [x, y0] = toScene(layout, w.ax, w.ay);
        const [, y1] = toScene(layout, w.bx, w.by);
        return (
          <group key={i} position={[x, (y0 + y1) / 2, 0]}>
            <mesh material={sideMaterial} castShadow>
              <boxGeometry args={[2 * w.radius, Math.abs(y0 - y1) + paneHeight, SLAB_DEPTH]} />
            </mesh>
            <GlassEdges args={[2 * w.radius, Math.abs(y0 - y1) + paneHeight, SLAB_DEPTH]} color="#9DEBFF" opacity={0.55} />
          </group>
        );
      })}
      <group ref={paneRef} position={[paneX, pay, 0]}>
        <mesh material={paneMaterial} castShadow receiveShadow>
          <boxGeometry args={[paneWidth, paneHeight, SLAB_DEPTH]} />
        </mesh>
        <GlassEdges args={[paneWidth, paneHeight, SLAB_DEPTH]} color="#C8F6FF" opacity={0.75} />
      </group>
      <mesh ref={crackRef} position={[paneX, pay, SLAB_DEPTH / 2 + 0.002]}>
        <planeGeometry args={[paneWidth, paneHeight]} />
        <meshBasicMaterial map={cracks.texture} transparent depthWrite={false} toneMapped={false} />
      </mesh>
    </>
  );
};

/** The rail across the top and the carriage that lets the marbles go, following the spout. */
const Dropper: React.FC<{ layout: GlassCountLayout; scene: Motion }> = ({ layout, scene }) => {
  const frame = useCurrentFrame();
  const carriageRef = useRef<THREE.Mesh>(null);
  const [, railY] = toScene(layout, 0, layout.spoutY - 1.45 * layout.ballRadius);
  const x0 = layout.walls[0]?.ax ?? 0;
  const x1 = layout.walls[1]?.ax ?? layout.worldWidth;
  const r = layout.ballRadius;
  useLayoutEffect(() => {
    carriageRef.current?.position.set(channelValue(scene, frame, "spout"), railY, 0);
  }, [frame, scene, railY]);
  return (
    <>
      <mesh position={[(x0 + x1) / 2, railY, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.05, 0.05, x1 - x0, 16]} />
        <meshPhysicalMaterial color="#9AAAC0" metalness={1} roughness={0.25} />
      </mesh>
      <mesh ref={carriageRef} rotation={[0, 0, Math.PI / 2]} castShadow>
        <capsuleGeometry args={[0.42 * r, 1.4 * r, 8, 24]} />
        <meshPhysicalMaterial color="#0E1B2E" metalness={0.7} roughness={0.25} emissive="#00D6C9" emissiveIntensity={0.35} />
      </mesh>
    </>
  );
};

/** The marbles: glossy spheres wearing their flags, rolling as the physics rolls them. */
const Marbles: React.FC<{ layout: GlassCountLayout; motion: Motion; scene: Motion; flags: Flags }> = ({ layout, motion, scene, flags }) => {
  const frame = useCurrentFrame();
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const ringRef = useRef<THREE.Mesh>(null);
  const materials = useMemo(
    () =>
      layout.entrants.map(
        (e) =>
          new THREE.MeshPhysicalMaterial({
            map: marbleTexture(flags.get(e.code), e.color, e.dark),
            roughness: 0.18,
            metalness: 0,
            clearcoat: 1,
            clearcoatRoughness: 0.04,
            envMapIntensity: 1.1,
          }),
      ),
    [layout, flags],
  );
  useLayoutEffect(() => {
    const slow = channelValue(scene, frame, "slow");
    layout.entrants.forEach((_, e) => {
      const mesh = refs.current[e];
      if (!mesh) return;
      const scale = channelValue(motion, frame, "scale", e);
      mesh.visible = scale > 0.01;
      if (!mesh.visible) return;
      const [x, y] = toScene(layout, channelValue(motion, frame, "x", e), channelValue(motion, frame, "y", e));
      mesh.position.set(x, y, 0);
      mesh.scale.setScalar(layout.ballRadius * scale);
      mesh.rotation.set(0, 0, -channelValue(motion, frame, "roll", e));
      const glow = channelValue(motion, frame, "glow", e);
      const material = materials[e];
      if (material) {
        material.emissive.setRGB(1, 0.85, 0.5);
        material.emissiveIntensity = 0.12 * glow;
      }
      const ring = ringRef.current;
      if (ring && channelValue(motion, frame, "state", e) === BREAKER) {
        ring.visible = slow > 0.02;
        ring.position.set(x, y, 0);
        ring.scale.setScalar(layout.ballRadius * 1.25);
        (ring.material as THREE.MeshBasicMaterial).opacity = slow;
      }
    });
    if (ringRef.current && !layout.entrants.some((_, e) => channelValue(motion, frame, "state", e) === BREAKER)) {
      ringRef.current.visible = false;
    }
  }, [frame, layout, motion, scene, materials]);
  return (
    <>
      {layout.entrants.map((e, i) => (
        <mesh
          key={e.code}
          ref={(m) => {
            refs.current[i] = m;
          }}
          material={materials[i] as THREE.MeshPhysicalMaterial}
          castShadow
          receiveShadow
        >
          <sphereGeometry args={[1, 48, 32]} />
        </mesh>
      ))}
      <mesh ref={ringRef} visible={false}>
        <torusGeometry args={[1, 0.06, 12, 64]} />
        <meshBasicMaterial color="#FFD166" transparent toneMapped={false} />
      </mesh>
    </>
  );
};

/** The floor's pieces after the break: glass shards thrown down and out, tumbling in 3D. */
const Shards: React.FC<{ layout: GlassCountLayout; scene: Motion }> = ({ layout, scene }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const groupRef = useRef<THREE.Group>(null);
  const material = useMemo(() => glassMaterial("#BFF3FF", 0.05), []);
  const geometries = useMemo(
    () =>
      Array.from({ length: SHARDS }, (_, k) => {
        const s = 0.18 + 0.22 * hash01(k, 1, 41);
        const shape = new THREE.Shape();
        shape.moveTo(-s, -0.4 * s);
        shape.lineTo(0.9 * s, -0.25 * s + 0.3 * s * hash01(k, 2, 41));
        shape.lineTo(0.3 * s, 0.55 * s);
        shape.lineTo(-0.5 * s * hash01(k, 3, 41), 0.35 * s);
        shape.closePath();
        return new THREE.ExtrudeGeometry(shape, { depth: 0.07, bevelEnabled: false });
      }),
    [],
  );
  useLayoutEffect(() => {
    const group = groupRef.current;
    if (!group) return;
    const broken = frame >= layout.breakFrame && frame < layout.mendFrame;
    group.visible = broken;
    if (!broken) return;
    let clock = 0;
    for (let f = layout.breakFrame; f < frame; f++) clock += (1 - (1 - SLOW) * channelValue(scene, f, "slow")) / fps;
    const p = layout.pane;
    const origin = layout.impactX[layout.impactX.length - 1] ?? (p.ax + p.bx) / 2;
    group.children.forEach((child, k) => {
      const along = (k + hash01(k, 1, 21)) / SHARDS;
      const x0 = p.ax + (p.bx - p.ax) * along;
      const y0 = p.ay + (hash01(k, 2, 21) - 0.5) * p.radius;
      const away = x0 - origin;
      const vx = 1.6 * Math.sign(away) * Math.min(Math.abs(away), 2.5) * (0.4 + 0.6 * hash01(k, 3, 21)) + 1.2 * (hash01(k, 4, 21) - 0.5);
      const vy = 1.5 * hash01(k, 5, 21) - 1.8 * Math.exp(-Math.abs(away));
      const vz = 2.4 * (hash01(k, 9, 21) - 0.4);
      const [x, y] = toScene(layout, x0 + vx * clock, y0 + vy * clock + 0.5 * GRAVITY * clock * clock);
      child.position.set(x, y, (hash01(k, 10, 21) - 0.5) * SLAB_DEPTH + vz * clock);
      child.rotation.set(clock * 7 * (hash01(k, 6, 21) - 0.5), clock * 9 * (hash01(k, 7, 21) - 0.5), hash01(k, 8, 21) * 6 + clock * 5);
    });
  }, [frame, fps, layout, scene]);
  return (
    <group ref={groupRef} visible={false}>
      {geometries.map((g, k) => (
        <mesh key={k} geometry={g} material={material} castShadow />
      ))}
    </group>
  );
};

const Lights: React.FC<{ layout: GlassCountLayout }> = ({ layout }) => {
  const [cx, cy] = toScene(layout, layout.worldWidth / 2, layout.worldHeight / 2);
  const target = useMemo(() => {
    const o = new THREE.Object3D();
    o.position.set(cx, cy - 2, 0);
    return o;
  }, [cx, cy]);
  return (
    <>
      <ambientLight intensity={0.15} />
      <primitive object={target} />
      <directionalLight
        position={[cx - 4, cy + 9, 12]}
        intensity={2.2}
        castShadow
        target={target}
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-8}
        shadow-camera-right={8}
        shadow-camera-top={8}
        shadow-camera-bottom={-8}
        shadow-camera-near={1}
        shadow-camera-far={40}
        shadow-bias={-0.0004}
        shadow-radius={6}
      />
      <pointLight position={[cx + 3, cy - 3, 5]} intensity={18} color="#00D6C9" distance={14} />
      <directionalLight position={[cx + 6, cy + 4, -6]} intensity={1.4} color="#9DEBFF" />
    </>
  );
};

export const GlassCount3DScene: React.FC<GeneratorSceneProps> = ({ result, motion, scene, layout }) => {
  const fontsReady = useBrandFonts();
  const { width, height } = useVideoConfig();
  if (result.generator.type !== "glass-count") throw new Error(`GlassCount3DScene cannot draw a ${result.generator.type} result`);
  const parsed = useMemo(() => GlassCountLayout.parse(layout), [layout]);
  const flags = useFlags(parsed.entrants.map((e) => e.code));
  return (
    <AbsoluteFill style={{ backgroundColor: colors.midnight }}>
      {fontsReady && flags ? (
        <>
          <ThreeCanvas width={width} height={height} shadows={{ type: THREE.PCFShadowMap }} gl={{ antialias: true }} camera={{ fov: FOV }}>
            <color attach="background" args={["#070C16"]} />
            <Environment />
            <CameraRig layout={parsed} scene={scene} />
            <Lights layout={parsed} />
            <Jar layout={parsed} scene={scene} />
            <Marbles layout={parsed} motion={motion} scene={scene} flags={flags} />
            <Shards layout={parsed} scene={scene} />
          </ThreeCanvas>
          <GlassOverlays layout={parsed} scene={scene} flags={flags} />
        </>
      ) : null}
    </AbsoluteFill>
  );
};
