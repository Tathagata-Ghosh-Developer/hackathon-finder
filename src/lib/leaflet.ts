// leaflet.markercluster reads the global `L`; this module sets it before the plugin is evaluated.
import L from 'leaflet';

(globalThis as unknown as { L: typeof L }).L = L;

export default L;
