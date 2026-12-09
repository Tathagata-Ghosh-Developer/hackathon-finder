/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** MapTiler key, restricted by HTTP origin. Set as the MAPTILER_KEY repository secret. */
  readonly VITE_MAPTILER_KEY?: string;
  /** Base URL of the ratings API (Cloudflare Worker). */
  readonly VITE_RATINGS_API?: string;
  /** Cloudflare Turnstile site key for anonymous rating submissions. */
  readonly VITE_TURNSTILE_SITE_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
