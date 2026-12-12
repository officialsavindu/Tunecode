// Song previews using Spotify's official Embed player (iFrame API).
// Spotify no longer returns 30-second preview_url links to new apps, so the
// official Embed is the supported way to play a sample. Visitors who aren't
// logged in to Spotify hear a short preview; logged-in Premium users may hear more.
import { t } from './i18n.js';

const API_SRC = 'https://open.spotify.com/embed/iframe-api/v1';
const EMBED_HEIGHT = 80;
const LOAD_TIMEOUT_MS = 10000;

const dock = document.getElementById('preview-dock');
const host = document.getElementById('preview-embed');

let apiPromise = null;
let controller = null;
let usingFallback = false;
let current = null;        // { id, title }
let paused = true;
let pendingPlay = false;
let playTimer = null;
const listeners = new Set();

/** Subscribe to state changes: fn({ id, playing }) */
export function onPreviewChange(fn) {
  listeners.add(fn);
}

export function previewState() {
  return { id: current?.id || null, playing: Boolean(current && !paused) };
}

function emit() {
  const state = previewState();
  listeners.forEach((fn) => fn(state));
}

function loadApi() {
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), LOAD_TIMEOUT_MS);
    window.onSpotifyIframeApiReady = (api) => {
      clearTimeout(timer);
      resolve(api);
    };
    const script = document.createElement('script');
    script.src = API_SRC;
    script.async = true;
    script.onerror = () => {
      clearTimeout(timer);
      reject(new Error('load'));
    };
    document.head.append(script);
  }).catch((err) => {
    apiPromise = null; // allow a retry next time
    throw err;
  });
  return apiPromise;
}

function showDock() {
  dock.hidden = false;
  document.body.classList.add('has-dock');
}

function setLoading(on) {
  dock.classList.toggle('is-loading', on);
}

function requestPlay() {
  // Play when the embed reports "ready"; also try shortly after in case "ready" already fired.
  pendingPlay = true;
  clearTimeout(playTimer);
  playTimer = setTimeout(() => {
    if (pendingPlay && controller) {
      pendingPlay = false;
      controller.play();
    }
  }, 1500);
}

function createController(api, uri) {
  return new Promise((resolve) => {
    const target = document.createElement('div');
    host.replaceChildren(target);
    api.createController(target, { uri, width: '100%', height: EMBED_HEIGHT }, (ctrl) => {
      ctrl.addListener('ready', () => {
        setLoading(false);
        if (pendingPlay) {
          pendingPlay = false;
          clearTimeout(playTimer);
          ctrl.play();
        }
      });
      ctrl.addListener('playback_update', (event) => {
        const isPaused = Boolean(event?.data?.isPaused);
        if (isPaused !== paused) {
          paused = isPaused;
          emit();
        }
      });
      resolve(ctrl);
    });
  });
}

/** Fallback when the iFrame API script can't load: a plain Spotify embed iframe. */
function showFallbackIframe(id) {
  usingFallback = true;
  controller = null;
  const iframe = document.createElement('iframe');
  iframe.src = `https://open.spotify.com/embed/track/${encodeURIComponent(id)}?utm_source=generator`;
  iframe.width = '100%';
  iframe.height = String(EMBED_HEIGHT);
  iframe.loading = 'lazy';
  iframe.allow = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';
  iframe.title = t('preview_title');
  iframe.addEventListener('load', () => setLoading(false), { once: true });
  host.replaceChildren(iframe);
}

/** Play/pause the preview for a result. Same track → toggle; new track → load and play. */
export async function togglePreview(item) {
  if (!item?.id) return;

  if (current?.id === item.id && !dock.hidden) {
    if (controller) controller.togglePlay();
    return;
  }

  current = { id: item.id, title: item.title };
  paused = true;
  showDock();
  setLoading(true);
  emit();

  const uri = `spotify:track:${item.id}`;
  try {
    const api = await loadApi();
    if (current?.id !== item.id) return; // user picked another song meanwhile
    requestPlay();
    if (!controller || usingFallback) {
      usingFallback = false;
      controller = await createController(api, uri);
    } else {
      controller.loadUri(uri);
    }
  } catch {
    if (current?.id === item.id) showFallbackIframe(item.id);
  }
}

export function closePreview() {
  if (dock.hidden) return;
  pendingPlay = false;
  clearTimeout(playTimer);
  if (controller) {
    try { controller.pause(); } catch { /* ignore */ }
  }
  if (usingFallback) host.replaceChildren(); // removing the iframe stops the audio
  dock.hidden = true;
  document.body.classList.remove('has-dock');
  current = null;
  paused = true;
  emit();
}

document.getElementById('preview-close').addEventListener('click', closePreview);
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !dock.hidden && document.activeElement?.id !== 'q') closePreview();
});
