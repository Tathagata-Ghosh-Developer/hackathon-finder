import { useMemo } from 'react';
import * as THREE from 'three';

/** A soft rim of light around the globe: a back-facing shell whose alpha rises toward its silhouette. */
// Additive glow suits a dark sky; on a light page it would wash out to white, so the light theme blends normally.
export function Atmosphere({ color, radius = 1.14, strength = 0.55, additive = true }: { color: string; radius?: number; strength?: number; additive?: boolean }) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color(color) }, uStrength: { value: strength } },
        vertexShader: /* glsl */ `
          varying vec3 vNormal;
          varying vec3 vViewDir;
          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vNormal = normalize(normalMatrix * normal);
            vViewDir = normalize(-mv.xyz);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor;
          uniform float uStrength;
          varying vec3 vNormal;
          varying vec3 vViewDir;
          void main() {
            float rim = 1.0 - abs(dot(normalize(vNormal), normalize(vViewDir)));
            float a = pow(clamp(rim, 0.0, 1.0), 5.0) * uStrength;
            a *= smoothstep(1.0, 0.7, rim);
            gl_FragColor = vec4(uColor, a);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `,
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      }),
    [color, strength, additive],
  );

  return (
    <mesh material={material}>
      <sphereGeometry args={[radius, 64, 32]} />
    </mesh>
  );
}
