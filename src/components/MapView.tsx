import { useEffect, useMemo, useRef } from 'react';
import { currentTheme, useTheme } from '../lib/theme.ts';
import L from '../lib/leaflet.ts';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import type { Hackathon } from '../../shared/types.ts';
import { prizeLine, range } from '../lib/format.ts';
import { STATUS_LABEL } from '../lib/labels.ts';

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const TILES = {
  light: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
  dark: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
};

const dot = (status: Hackathon['status']) =>
  L.divIcon({ className: `pin pin-${status}`, iconSize: [14, 14], iconAnchor: [7, 7], popupAnchor: [0, -8] });

export default function MapView({ items, onOpen }: { items: Hackathon[]; onOpen: (h: Hackathon) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.MarkerClusterGroup | null>(null);
  const byId = useRef(new Map<string, Hackathon>());
  const tiles = useRef<L.TileLayer | null>(null);
  const theme = useTheme();

  const placed = useMemo(() => items.filter((h) => h.mode !== 'online' && h.location?.lat !== undefined), [items]);
  const online = items.length - placed.length;

  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, { worldCopyJump: true, minZoom: 2, zoomControl: true }).setView([20, 15], 2);
    tiles.current = L.tileLayer(currentTheme() === 'dark' ? TILES.dark : TILES.light, {
      subdomains: 'abcd',
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
    }).addTo(m);
    layer.current = L.markerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 48 }).addTo(m);
    map.current = m;

    // Popups are plain HTML; their "Details" button is handled here.
    const onClick = (e: MouseEvent) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-open]');
      if (!btn) return;
      const h = byId.current.get(btn.dataset.open!);
      if (h) onOpen(h);
    };
    el.current.addEventListener('click', onClick);
    const node = el.current;
    return () => {
      node.removeEventListener('click', onClick);
      m.remove();
      map.current = null;
    };
  }, [onOpen]);

  // Follow the theme toggle without rebuilding the map.
  useEffect(() => {
    tiles.current?.setUrl(theme === 'dark' ? TILES.dark : TILES.light);
  }, [theme]);

  useEffect(() => {
    const group = layer.current;
    if (!group) return;
    group.clearLayers();
    byId.current = new Map(placed.map((h) => [h.id, h]));
    const markers = placed.map((h) => {
      const prize = prizeLine(h);
      const html = `
        <div class="pop">
          <p class="pop-status status status-${h.status}">${STATUS_LABEL[h.status]}</p>
          <p class="pop-title">${esc(h.title)}</p>
          <p class="pop-meta">${esc(range(h.dates.start, h.dates.end))}${h.location?.city ? ` · ${esc(h.location.city)}` : ''}</p>
          ${prize ? `<p class="pop-meta">${esc(prize)}</p>` : ''}
          <p class="pop-actions">
            <button type="button" class="btn btn-small" data-open="${esc(h.id)}">Details</button>
            <a class="btn btn-small btn-primary" href="${esc(h.registrationUrl)}" target="_blank" rel="noopener noreferrer">Register</a>
          </p>
        </div>`;
      return L.marker([h.location!.lat!, h.location!.lng!], { icon: dot(h.status), title: h.title, keyboard: true }).bindPopup(html, {
        maxWidth: 280,
      });
    });
    group.addLayers(markers);
  }, [placed]);

  return (
    <div className="map-wrap">
      <div ref={el} className="map" role="region" aria-label={`Map of ${placed.length} in-person and hybrid hackathons`} />
      <p className="map-note muted">
        {placed.length.toLocaleString('en')} in-person or hybrid events on the map.
        {online > 0 && ` ${online.toLocaleString('en')} online or unlocated events are in the list view.`}
      </p>
    </div>
  );
}
