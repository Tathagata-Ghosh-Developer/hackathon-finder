import { useEffect, useMemo, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, MapLayerMouseEvent } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
// MapLibre 6 looks for its worker beside its own script; the bundle moves that script, so point it at the
// worker file Vite copies into the build. Without this the worker 404s and no tiles or markers draw.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import type { Hackathon } from '../../shared/types.ts';
import { LOOT_COLOR, lootOf } from '../game/loot.ts';
import { prizeLine, range } from '../lib/format.ts';
import { currentTheme, useTheme, type Theme } from '../lib/theme.ts';

const KEY = import.meta.env.VITE_MAPTILER_KEY;
maplibregl.setWorkerUrl(workerUrl);

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function styleUrl(theme: Theme) {
  return `https://api.maptiler.com/maps/${theme === 'dark' ? 'dataviz-dark' : 'dataviz'}/style.json?key=${KEY}`;
}

/** MapTiler vector map on a 3D globe: clustered events coloured by loot tier; a click opens the details. */
export default function MapLibreView({ items, onOpen }: { items: Hackathon[]; onOpen: (h: Hackathon) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const byId = useRef(new Map<string, Hackathon>());
  const ready = useRef(false);
  const data = useRef<GeoJSON.FeatureCollection>({ type: 'FeatureCollection', features: [] });
  const openRef = useRef(onOpen);
  openRef.current = onOpen;
  const theme = useTheme();
  const shown = useRef<Theme>(currentTheme());

  const placed = useMemo(() => items.filter((h) => h.mode !== 'online' && h.location?.lat !== undefined), [items]);
  const geojson = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: placed.map((h) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [h.location!.lng!, h.location!.lat!] },
        properties: { id: h.id, color: LOOT_COLOR[lootOf(h)] },
      })),
    }),
    [placed],
  );

  useEffect(() => {
    if (!el.current || map.current) return;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const m = new maplibregl.Map({
      container: el.current,
      style: styleUrl(shown.current),
      center: [79, 20],
      zoom: 1.6,
      attributionControl: { compact: true },
      cooperativeGestures: matchMedia('(pointer: coarse)').matches,
    });
    map.current = m;
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');

    // Runs for the first style and again after every theme swap, which replaces all layers.
    m.on('style.load', () => {
      m.setProjection({ type: 'globe' });
      m.addSource('events', { type: 'geojson', data: data.current, cluster: true, clusterRadius: 44, clusterMaxZoom: 9 });
      m.addLayer({
        id: 'clusters',
        type: 'circle',
        source: 'events',
        filter: ['has', 'point_count'],
        paint: {
          'circle-color': '#e3b55c',
          'circle-opacity': 0.9,
          'circle-radius': ['step', ['get', 'point_count'], 13, 10, 17, 50, 23],
          'circle-stroke-width': 6,
          'circle-stroke-color': 'rgba(227, 181, 92, 0.25)',
        },
      });
      m.addLayer({
        id: 'cluster-count',
        type: 'symbol',
        source: 'events',
        filter: ['has', 'point_count'],
        layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-size': 12 },
        paint: { 'text-color': '#17120a' },
      });
      m.addLayer({
        id: 'points',
        type: 'circle',
        source: 'events',
        filter: ['!', ['has', 'point_count']],
        paint: {
          'circle-color': ['get', 'color'],
          'circle-radius': 6,
          'circle-stroke-width': 2,
          'circle-stroke-color': '#0c0d0f',
        },
      });

      ready.current = true;
    });

    m.on('load', () => {
      // Face the globe toward where most events are (the median point), so the biggest cluster is in front;
      // a bounding box across both hemispheres would centre on the empty Atlantic.
      const pts = data.current.features.map((f) => (f.geometry as GeoJSON.Point).coordinates as [number, number]);
      if (pts.length > 2) {
        const median = (v: number[]) => v.sort((a, b) => a - b)[Math.floor(v.length / 2)];
        m.jumpTo({ center: [median(pts.map((p) => p[0])), median(pts.map((p) => p[1]))], zoom: matchMedia('(max-width: 720px)').matches ? 1.2 : 1.5 });
      }
      m.on('click', 'clusters', async (e: MapLayerMouseEvent) => {
        const f = e.features?.[0];
        if (!f) return;
        const src = m.getSource('events') as GeoJSONSource;
        const zoom = await src.getClusterExpansionZoom(f.properties!.cluster_id as number);
        m.easeTo({ center: (f.geometry as GeoJSON.Point).coordinates as [number, number], zoom, duration: reduce ? 0 : 700 });
      });

      const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 12, className: 'ml-pop' });
      m.on('mouseenter', 'points', (e: MapLayerMouseEvent) => {
        m.getCanvas().style.cursor = 'pointer';
        const h = byId.current.get(e.features?.[0]?.properties?.id as string);
        if (!h) return;
        const prize = prizeLine(h);
        popup
          .setLngLat([h.location!.lng!, h.location!.lat!])
          .setHTML(`<p class="pop-title">${esc(h.title)}</p><p class="pop-meta">${esc(range(h.dates.start, h.dates.end))}${prize ? ` · ${esc(prize)}` : ''}</p>`)
          .addTo(m);
      });
      m.on('mouseleave', 'points', () => {
        m.getCanvas().style.cursor = '';
        popup.remove();
      });
      m.on('click', 'points', (e: MapLayerMouseEvent) => {
        const h = byId.current.get(e.features?.[0]?.properties?.id as string);
        if (h) openRef.current(h);
      });
      m.on('mouseenter', 'clusters', () => (m.getCanvas().style.cursor = 'pointer'));
      m.on('mouseleave', 'clusters', () => (m.getCanvas().style.cursor = ''));
    });

    return () => {
      ready.current = false;
      m.remove();
      map.current = null;
    };
    // The map is created once; data updates go through setData below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Swap the basemap when the visitor toggles the theme; style.load then re-adds the event layers.
  useEffect(() => {
    const m = map.current;
    if (!m || theme === shown.current) return;
    shown.current = theme;
    ready.current = false;
    m.setStyle(styleUrl(theme), { diff: false });
  }, [theme]);

  useEffect(() => {
    data.current = geojson;
    byId.current = new Map(placed.map((h) => [h.id, h]));
    const m = map.current;
    if (m && ready.current) (m.getSource('events') as GeoJSONSource | undefined)?.setData(geojson);
  }, [placed, geojson]);

  const online = items.length - placed.length;
  return (
    <div className="map-wrap">
      <div ref={el} className="map" role="region" aria-label={`3D map of ${placed.length} in-person and hybrid hackathons`} />
      <p className="map-note muted">
        {placed.length.toLocaleString('en')} in-person or hybrid events on the map.
        {online > 0 && ` ${online.toLocaleString('en')} online or unlocated events are in the list view.`}
      </p>
    </div>
  );
}
