import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import type { Hackathon } from '../../shared/types.ts';
import { LOOT_COLOR, lootOf } from '../game/loot.ts';
import type { PickHandlers } from './Beacons.tsx';

const RING = 1.62;

/** Online hackathons have no place on the map, so they orbit the globe as cut gems on a tilted ring. */
export function OrbitGems({ items, spin, ring: ringStyle = { color: '#e3b55c', opacity: 0.16 }, onHover, onPick }: { items: Hackathon[]; spin: boolean; ring?: { color: string; opacity: number } } & PickHandlers) {
  const gems = useRef<THREE.InstancedMesh>(null);
  const ring = useRef<THREE.Group>(null);
  const hovered = useRef(-1);

  const slots = useMemo(
    () =>
      items.map((h, i) => {
        const a = (i / Math.max(items.length, 1)) * Math.PI * 2;
        const wobble = Math.sin(i * 7.31) * 0.05;
        return { h, a, y: wobble, r: RING + Math.cos(i * 3.7) * 0.05, size: 0.7 + ((h.prize.usd ?? 0) > 0 ? 0.6 : 0) };
      }),
    [items],
  );

  const geometry = useMemo(() => new THREE.OctahedronGeometry(0.02, 0), []);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useLayoutEffect(() => {
    const c = new THREE.Color();
    slots.forEach((s, i) => gems.current?.setColorAt(i, c.set(LOOT_COLOR[lootOf(s.h)])));
    if (gems.current?.instanceColor) gems.current.instanceColor.needsUpdate = true;
  }, [slots]);

  const time = useRef(0);
  useFrame((_, delta) => {
    if (!gems.current) return;
    if (spin) {
      time.current += delta;
      if (ring.current) ring.current.rotation.y += delta * 0.045;
    }
    slots.forEach((s, i) => {
      const hot = i === hovered.current;
      dummy.position.set(Math.cos(s.a) * s.r, s.y, Math.sin(s.a) * s.r);
      dummy.rotation.set(time.current * 0.6 + i, time.current * 0.9 + i * 0.5, 0);
      dummy.scale.setScalar(s.size * (hot ? 1.8 : 1));
      dummy.updateMatrix();
      gems.current!.setMatrixAt(i, dummy.matrix);
    });
    gems.current.instanceMatrix.needsUpdate = true;
  });

  useLayoutEffect(() => {
    gems.current?.computeBoundingSphere();
  }, [slots]);

  useEffect(() => () => void (document.body.style.cursor = ''), []);

  const ringLine = useMemo(() => {
    const pts = Array.from({ length: 129 }, (_, i) => {
      const a = (i / 128) * Math.PI * 2;
      return new THREE.Vector3(Math.cos(a) * RING, 0, Math.sin(a) * RING);
    });
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, []);

  return (
    <group rotation={[0.38, 0, -0.16]}>
      <lineLoop geometry={ringLine}>
        <lineBasicMaterial color={ringStyle.color} transparent opacity={ringStyle.opacity} />
      </lineLoop>
      <group ref={ring}>
        <instancedMesh
          ref={gems}
          args={[geometry, undefined, slots.length]}
          onPointerMove={(e: ThreeEvent<PointerEvent>) => {
            e.stopPropagation();
            hovered.current = e.instanceId ?? -1;
            document.body.style.cursor = 'pointer';
            const s = slots[hovered.current];
            if (s) onHover(s.h, e.nativeEvent.clientX, e.nativeEvent.clientY);
          }}
          onPointerOut={() => {
            hovered.current = -1;
            document.body.style.cursor = '';
            onHover(null, 0, 0);
          }}
          onClick={(e: ThreeEvent<MouseEvent>) => {
            e.stopPropagation();
            if (e.delta > 6) return;
            const s = slots[e.instanceId ?? -1];
            if (s) onPick(s.h);
          }}
        >
          <meshStandardMaterial metalness={0.85} roughness={0.18} envMapIntensity={1.4} />
        </instancedMesh>
      </group>
    </group>
  );
}
