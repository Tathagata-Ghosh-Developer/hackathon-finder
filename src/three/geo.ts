import * as THREE from 'three';

export const GLOBE_RADIUS = 1;

/** Latitude and longitude in degrees to a point on a sphere (y up, longitude 0 facing +z). */
export function latLngToVec3(lat: number, lng: number, r = GLOBE_RADIUS, out = new THREE.Vector3()): THREE.Vector3 {
  const phi = THREE.MathUtils.degToRad(90 - lat);
  const theta = THREE.MathUtils.degToRad(lng + 90);
  return out.set(-r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta));
}

/** Small stable offset so events in the same city do not stack on one spot. */
export function jitter(id: string, amount = 0.35): [number, number] {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  const a = ((h >>> 0) % 1000) / 1000;
  const b = (((h >>> 10) >>> 0) % 1000) / 1000;
  return [(a - 0.5) * amount, (b - 0.5) * amount];
}
