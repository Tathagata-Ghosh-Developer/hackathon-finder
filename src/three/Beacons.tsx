import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import type { Hackathon } from '../../shared/types.ts';
import { LOOT_COLOR, lootOf } from '../game/loot.ts';
import { jitter, latLngToVec3 } from './geo.ts';

export interface PickHandlers {
  onHover: (h: Hackathon | null, x: number, y: number) => void;
  onPick: (h: Hackathon) => void;
}

const UP = new THREE.Vector3(0, 1, 0);
const CAP_GLOW: Record<string, number> = { gold: 2.6, silver: 1.9, bronze: 1.5, none: 0.9 };

/** Height grows with the log of the prize pool, so a $100k quest stands tall without dwarfing the rest. */
function heightOf(h: Hackathon): number {
  const usd = h.prize.usd ?? 0;
  return 0.035 + Math.min(Math.log10(1 + usd) / 6, 1) * 0.17;
}

/**
 * In-person and hybrid hackathons as pillars rising from the globe, capped by a lit marker coloured by loot tier.
 * Shafts and caps are two InstancedMeshes: two draw calls for every located event.
 */
export function Beacons({ items, intro, onHover, onPick }: { items: Hackathon[]; intro: boolean } & PickHandlers) {
  const shafts = useRef<THREE.InstancedMesh>(null);
  const caps = useRef<THREE.InstancedMesh>(null);
  const hovered = useRef(-1);
  const progress = useRef(intro ? 0 : 1);

  const placed = useMemo(
    () =>
      items.map((h) => {
        const [dLat, dLng] = jitter(h.id);
        const normal = latLngToVec3(h.location!.lat! + dLat, h.location!.lng! + dLng, 1).normalize();
        return { h, normal, height: heightOf(h), loot: lootOf(h), delay: Math.random() * 0.6 };
      }),
    [items],
  );

  const shaftGeometry = useMemo(() => new THREE.CylinderGeometry(0.0022, 0.0036, 1, 6).translate(0, 0.5, 0), []);
  const capGeometry = useMemo(() => new THREE.OctahedronGeometry(0.0085, 0), []);

  // Per-instance colours: shafts in the loot colour, caps brighter than 1.0 so bloom picks them up.
  useLayoutEffect(() => {
    const color = new THREE.Color();
    placed.forEach((p, i) => {
      color.set(LOOT_COLOR[p.loot]);
      shafts.current?.setColorAt(i, color);
      caps.current?.setColorAt(i, color.multiplyScalar(CAP_GLOW[p.loot]));
    });
    if (shafts.current?.instanceColor) shafts.current.instanceColor.needsUpdate = true;
    if (caps.current?.instanceColor) caps.current.instanceColor.needsUpdate = true;
  }, [placed]);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const quat = useMemo(() => new THREE.Quaternion(), []);

  const write = (t: number) => {
    if (!shafts.current || !caps.current) return;
    placed.forEach((p, i) => {
      const local = THREE.MathUtils.clamp((t - p.delay) / 0.9, 0, 1);
      const grow = 1 - Math.pow(1 - local, 3); // ease-out cubic
      const lift = p.height * grow;
      const hot = i === hovered.current;
      quat.setFromUnitVectors(UP, p.normal);

      dummy.position.copy(p.normal);
      dummy.quaternion.copy(quat);
      dummy.scale.set(hot ? 1.8 : 1, Math.max(lift, 0.0001), hot ? 1.8 : 1);
      dummy.updateMatrix();
      shafts.current!.setMatrixAt(i, dummy.matrix);

      dummy.position.copy(p.normal).multiplyScalar(1 + lift);
      const s = (hot ? 1.9 : 1) * grow;
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      caps.current!.setMatrixAt(i, dummy.matrix);
    });
    shafts.current.instanceMatrix.needsUpdate = true;
    caps.current.instanceMatrix.needsUpdate = true;
  };

  useLayoutEffect(() => {
    write(progress.current * 1.6);
    shafts.current?.computeBoundingSphere();
    caps.current?.computeBoundingSphere();
  });

  const dirty = useRef(false);
  useFrame((_, delta) => {
    if (progress.current < 1) {
      progress.current = Math.min(1, progress.current + delta / 1.6);
      write(progress.current * 1.6);
    } else if (dirty.current) {
      dirty.current = false;
      write(1.6);
    }
  });

  useEffect(() => () => void (document.body.style.cursor = ''), []);

  const over = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    const i = e.instanceId ?? -1;
    if (i !== hovered.current) {
      hovered.current = i;
      dirty.current = true;
    }
    document.body.style.cursor = 'pointer';
    if (placed[i]) onHover(placed[i].h, e.nativeEvent.clientX, e.nativeEvent.clientY);
  };
  const out = () => {
    hovered.current = -1;
    dirty.current = true;
    document.body.style.cursor = '';
    onHover(null, 0, 0);
  };
  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > 6) return; // a drag that ended on a beacon is not a click
    const p = placed[e.instanceId ?? -1];
    if (p) onPick(p.h);
  };

  return (
    <group>
      <instancedMesh
        ref={shafts}
        args={[shaftGeometry, undefined, placed.length]}
        onPointerMove={over}
        onPointerOut={out}
        onClick={click}
      >
        <meshStandardMaterial metalness={0.6} roughness={0.35} />
      </instancedMesh>
      <instancedMesh
        ref={caps}
        args={[capGeometry, undefined, placed.length]}
        onPointerMove={over}
        onPointerOut={out}
        onClick={click}
      >
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
    </group>
  );
}
