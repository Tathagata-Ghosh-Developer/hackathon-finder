import { useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark';

/** The theme on <html data-theme>, set before first paint by index.html and changed by the header toggle. */
export function currentTheme(): Theme {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

function subscribe(onChange: () => void) {
  const watch = new MutationObserver(onChange);
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => watch.disconnect();
}

/** Re-renders when the theme changes, so canvases, maps and widgets that draw their own colours can follow it. */
export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, currentTheme, () => 'dark');
}
