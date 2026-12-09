import { useMemo } from 'react';
import * as THREE from 'three';
import { useFrame, useLoader } from '@react-three/fiber';
import { latLngToVec3 } from './geo.ts';

const vertexShader = /* glsl */ `
  attribute float aSeed;
  uniform float uTime;
  uniform float uSize;
  uniform float uPixelRatio;
  uniform float uTwinkle;
  varying float vAlpha;

  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec3 n = normalize(normalMatrix * normalize(position));
    float facing = dot(n, normalize(-mv.xyz));
    vAlpha = smoothstep(-0.05, 0.45, facing);
    vAlpha *= 1.0 - uTwinkle * 0.35 * (0.5 + 0.5 * sin(uTime * 1.1 + aSeed * 6.2831));
    gl_PointSize = uSize * uPixelRatio / -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uColor;
  varying float vAlpha;

  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    gl_FragColor = vec4(uColor, smoothstep(0.5, 0.3, d) * vAlpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** Land as a field of dots, read from the Int16 lat/lng pairs that scripts/build-globe.ts writes. */
export function LandDots({ url, color, size, twinkle, stride = 1 }: {
  url: string;
  color: string;
  size: number;
  twinkle: boolean;
  stride?: number;
}) {
  const buffer = useLoader(THREE.FileLoader, url, (loader) => loader.setResponseType('arraybuffer')) as unknown as ArrayBuffer;

  const geometry = useMemo(() => {
    const pairs = new Int16Array(buffer);
    const count = Math.floor(pairs.length / 2 / stride);
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    const v = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      const k = i * stride * 2;
      latLngToVec3(pairs[k] / 100, pairs[k + 1] / 100, 1.001, v);
      positions.set([v.x, v.y, v.z], i * 3);
      seeds[i] = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    g.computeBoundingSphere();
    return g;
  }, [buffer, stride]);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uSize: { value: size },
          uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
          uTwinkle: { value: twinkle ? 1 : 0 },
          uColor: { value: new THREE.Color(color) },
        },
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
      }),
    [color, size, twinkle],
  );

  useFrame((state) => {
    material.uniforms.uTime.value = state.clock.elapsedTime;
  });

  return <points geometry={geometry} material={material} />;
}
