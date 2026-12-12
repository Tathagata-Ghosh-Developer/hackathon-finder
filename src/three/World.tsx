import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, PerformanceMonitor } from '@react-three/drei';
import { Bloom, EffectComposer, SMAA, Vignette } from '@react-three/postprocessing';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { easing } from 'maath';
import type { Hackathon } from '../../shared/types.ts';
import { Atmosphere } from './Atmosphere.tsx';
import { Beacons, type PickHandlers } from './Beacons.tsx';
import { latLngToVec3 } from './geo.ts';
import { LandDots } from './LandDots.tsx';
import { OrbitGems } from './OrbitGems.tsx';
import { useTheme, type Theme } from '../lib/theme.ts';

/** Scene colours per site theme; the light globe is paper with ink dots, matching the page around it. */
const PALETTE: Record<Theme, { sky: string; sphere: string; land: string; glow: string; glowStrength: number; additive: boolean; ring: { color: string; opacity: number }; vignette: number }> = {
  dark: { sky: '#0d0e12', sphere: '#0e0f12', land: '#b3ad9f', glow: '#e8c98c', glowStrength: 0.28, additive: true, ring: { color: '#e3b55c', opacity: 0.16 }, vignette: 0.55 },
  light: { sky: '#f3f3f0', sphere: '#e6e4dc', land: '#55524a', glow: '#c99a3e', glowStrength: 0.35, additive: false, ring: { color: '#9a6510', opacity: 0.28 }, vignette: 0.12 },
};

export interface WorldProps extends PickHandlers {
  items: Hackathon[];
  /** Hackathon to fly the camera to. */
  focus?: Hackathon | null;
  /** The canvas is on screen; when false the render loop stops. */
  active: boolean;
  reducedMotion: boolean;
  compact: boolean;
  /** The browser dropped the WebGL context (common on phones under memory pressure). */
  onContextLost?: () => void;
}

const BASE = import.meta.env.BASE_URL;

type OrbitControlsImpl = React.ComponentRef<typeof OrbitControls>;

/** Image-based light from three's procedural room, so metals read without downloading an HDR file. */
function RoomLight() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    scene.environmentIntensity = 0.55;
    return () => {
      scene.environment = null;
      env.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);
  return null;
}

/** Eases the camera to face a chosen hackathon; hands control back to the user once it arrives. */
function CameraRig({ focus, distance, controls, snap }: { focus?: Hackathon | null; distance: number; controls: React.RefObject<OrbitControlsImpl | null>; snap: boolean }) {
  const target = useRef<THREE.Vector3 | null>(null);
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const loc = focus?.location;
    const to = loc?.lat !== undefined && loc.lng !== undefined ? latLngToVec3(loc.lat, loc.lng, distance) : null;
    // Reduced motion: jump straight to the event and draw one frame.
    if (snap && to) {
      camera.position.copy(to);
      camera.lookAt(0, 0, 0);
      controls.current?.update();
      invalidate();
      target.current = null;
      return;
    }
    target.current = to;
  }, [focus, distance, snap, camera, controls, invalidate]);

  useFrame((state, delta) => {
    if (!target.current) return;
    const c = controls.current;
    if (c) c.enabled = false;
    easing.damp3(state.camera.position, target.current, 0.35, delta);
    state.camera.lookAt(0, 0, 0);
    if (state.camera.position.distanceTo(target.current) < 0.01) {
      target.current = null;
      if (c) {
        c.enabled = true;
        c.update();
      }
    }
  });
  return null;
}

function Scene({ items, focus, reducedMotion, compact, effects, onHover, onPick }: Omit<WorldProps, 'active' | 'onContextLost'> & { effects: boolean }) {
  const controls = useRef<OrbitControlsImpl>(null);
  const placed = useMemo(() => items.filter((h) => h.mode !== 'online' && h.location?.lat !== undefined), [items]);
  const online = useMemo(() => items.filter((h) => h.mode === 'online').slice(0, 260), [items]);
  const distance = compact ? 5.6 : 4.6;
  const [idle, setIdle] = useState(true);
  const idleTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(idleTimer.current), []);
  const P = PALETTE[useTheme()];

  return (
    <>
      <color attach="background" args={[P.sky]} />
      <ambientLight intensity={0.25} />
      <directionalLight position={[-3, 2.5, 4]} intensity={2.2} color="#fff1d6" />
      <directionalLight position={[3, -1, -3]} intensity={0.8} color="#9db0d6" />
      <RoomLight />

      <group rotation={[0.18, 0, 0]}>
        <mesh>
          <sphereGeometry args={[0.995, 64, 48]} />
          <meshBasicMaterial color={P.sphere} />
        </mesh>
        <Suspense fallback={null}>
          <LandDots url={`${BASE}globe/land.bin`} color={P.land} size={compact ? 6.5 : 8} twinkle={!reducedMotion} />
        </Suspense>
        <Beacons items={placed} intro={!reducedMotion} onHover={onHover} onPick={onPick} />
        <OrbitGems items={online} spin={!reducedMotion} ring={P.ring} onHover={onHover} onPick={onPick} />
      </group>
      <Atmosphere color={P.glow} radius={1.1} strength={compact ? 0.5 : P.glowStrength} additive={P.additive} />

      <OrbitControls
        ref={controls}
        // Reduced motion: the globe stops as soon as the drag ends instead of coasting.
        enableDamping={!reducedMotion}
        makeDefault
        enablePan={false}
        enableZoom={!compact}
        minDistance={2.6}
        maxDistance={7}
        enableRotate={!compact}
        rotateSpeed={0.5}
        autoRotate={!reducedMotion && idle && !focus}
        autoRotateSpeed={0.35}
        onStart={() => {
          window.clearTimeout(idleTimer.current);
          setIdle(false);
        }}
        onEnd={() => {
          window.clearTimeout(idleTimer.current);
          idleTimer.current = window.setTimeout(() => setIdle(true), 6000);
        }}
      />
      <CameraRig focus={focus} distance={distance} controls={controls} snap={reducedMotion} />

      {effects && (
        <EffectComposer multisampling={0}>
          <Bloom mipmapBlur intensity={0.75} luminanceThreshold={1} luminanceSmoothing={0.15} />
          <SMAA />
          <Vignette offset={0.28} darkness={P.vignette} />
        </EffectComposer>
      )}
    </>
  );
}

/** Camera starts over India: most listings and most visitors are there. */
const START = latLngToVec3(18, 79, 4.6).toArray();

export default function World(props: WorldProps) {
  const [dpr, setDpr] = useState<number | [number, number]>(props.compact ? [1, 1.5] : [1, 2]);
  const [effects, setEffects] = useState(!props.compact);

  return (
    <Canvas
      dpr={dpr}
      // Nothing moves on its own under reduced motion, so frames are drawn only when something changes.
      frameloop={!props.active ? 'never' : props.reducedMotion ? 'demand' : 'always'}
      camera={{ position: (props.compact ? latLngToVec3(18, 79, 5.6).toArray() : START) as [number, number, number], fov: 38, near: 0.1, far: 50 }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      onCreated={({ gl }) => {
        gl.domElement.addEventListener('webglcontextlost', (e) => {
          e.preventDefault();
          props.onContextLost?.();
        });
      }}
      aria-label="Rotating globe of hackathons: pillars mark in-person events, gems on the ring mark online events"
      role="img"
    >
      <PerformanceMonitor
        onDecline={() => {
          setDpr(1);
          setEffects(false);
        }}
        flipflops={2}
        onFallback={() => {
          setDpr(1);
          setEffects(false);
        }}
      />
      <Scene
        items={props.items}
        focus={props.focus}
        reducedMotion={props.reducedMotion}
        compact={props.compact}
        onHover={props.onHover}
        onPick={props.onPick}
        effects={effects}
      />
    </Canvas>
  );
}
