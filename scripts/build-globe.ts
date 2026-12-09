// Builds public/globe/land.bin: evenly spread points on the sphere that fall on land.
// Each point is two Int16 values, latitude and longitude in hundredths of a degree.
// Land outlines: Natural Earth 1:50m via the world-atlas package (public domain).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { geoContains } from 'd3-geo';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';

const require = createRequire(import.meta.url);
const topo = JSON.parse(readFileSync(require.resolve('world-atlas/land-50m.json'), 'utf8')) as Topology<{
  land: GeometryCollection;
}>;
const land = feature(topo, topo.objects.land);

const SAMPLES = Number(process.argv[2] ?? 42_000);
const golden = Math.PI * (3 - Math.sqrt(5));
const out: number[] = [];

for (let i = 0; i < SAMPLES; i++) {
  const y = 1 - (i / (SAMPLES - 1)) * 2; // 1 to -1
  const lat = (Math.asin(y) * 180) / Math.PI;
  const lng = ((((i * golden * 180) / Math.PI) % 360) + 540) % 360 - 180;
  if (lat < -60) continue; // Antarctica adds dots but no hackathons
  if (geoContains(land, [lng, lat])) out.push(Math.round(lat * 100), Math.round(lng * 100));
}

mkdirSync('public/globe', { recursive: true });
writeFileSync('public/globe/land.bin', Buffer.from(new Int16Array(out).buffer));
console.log(`land points: ${out.length / 2} of ${SAMPLES} samples, ${(out.length * 2 / 1024).toFixed(0)} KB`);
