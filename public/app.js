import { t, applyTranslations } from './i18n.js';
import { togglePreview, onPreviewChange, previewState } from './preview.js';

const DEBOUNCE_MS = 400;
const CLIENT_TIMEOUT_MS = 12000;
const COPIED_RESET_MS = 2000;
const HISTORY_KEY = 'isrc-copy-history';
const HISTORY_MAX = 20;
const DEFAULT_HERO = '#1f6b3a';
// Header gradient colours (picked per top result, like a music app's colourful headers).
const HERO_COLORS = ['#1e3264', '#e8115b', '#148a08', '#8d67ab', '#e13300', '#27856a', '#509bf5', '#af2896', '#ba5d07', '#477d95', '#7358ff', '#d84000'];

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const form = $('#search-form');
const input = $('#q');
const clearBtn = $('#clear');
const statusEl = $('#status');
const resultsEl = $('#results');
const topResultEl = $('#top-result');
const topTitleEl = $('#top-title');
const versionsEl = $('#versions');
const versionsTitleEl = $('#versions-title');
const mainEl = $('#main');
const topbar = $('.topbar');
const sentinel = $('#scroll-sentinel');
const player = $('#player');
const spotifyLogo = $('#spotify-logo');

let debounceTimer = null;
let controller = null;
let lastQuery = '';
let currentResults = [];
let playerItem = null;
let history = loadHistory();
const cache = new Map(); // in-memory cache for this visit: query -> response data

// Same rule as the server: is this a Spotify track link / URI?
const TRACK_LINK_RE =
  /^(?:https?:\/\/)?(?:open|play)\.spotify\.com\/(?:intl-[a-z]{2}(?:-[a-z]{2})?\/)?(?:embed\/)?track\/[A-Za-z0-9]{22}/i;
const isTrackLink = (s) => TRACK_LINK_RE.test(s) || /^spotify:track:[A-Za-z0-9]{22}$/.test(s);

/* ================================================================== */
/* Setup                                                               */
/* ================================================================== */

applyTranslations();
renderHistory();
if (history[0]) showPlayer(history[0]);

// Hide the logo slot until the official Spotify logo file is added (see README).
const hideLogo = () => { spotifyLogo.hidden = true; };
spotifyLogo.addEventListener('error', hideLogo);
if (spotifyLogo.complete && spotifyLogo.naturalWidth === 0) hideLogo();

// Solid top bar once the user scrolls (works for page scroll and the desktop panel scroll).
new IntersectionObserver(([entry]) => {
  topbar.classList.toggle('scrolled', !entry.isIntersecting);
}).observe(sentinel);

input.addEventListener('input', () => {
  updateClearButton();
  const value = input.value.trim();
  clearTimeout(debounceTimer);

  if (isTrackLink(value)) return runSearch(value); // pasted link: no need to wait
  if (value.length < 2) {
    if (value.length === 0) goIdle();
    return;
  }
  debounceTimer = setTimeout(() => runSearch(value), DEBOUNCE_MS);
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  clearTimeout(debounceTimer);
  const value = input.value.trim();
  if (value.length < 2) return showError('query_too_short');
  input.blur(); // hides the keyboard on phones so the results are visible
  runSearch(value, { force: true });
});

clearBtn.addEventListener('click', () => {
  input.value = '';
  updateClearButton();
  goIdle();
  input.focus();
});

$('#player-close').addEventListener('click', hidePlayer);

// One click handler for every button in the app.
document.addEventListener('click', (event) => {
  const playBtn = event.target.closest('[data-play-key]');
  if (playBtn) {
    togglePreview(resolveItem(playBtn.dataset.playKey));
    return;
  }
  const copyBtn = event.target.closest('[data-copy-key]');
  if (copyBtn && !copyBtn.disabled) {
    handleCopy(copyBtn);
    return;
  }
  const tryChip = event.target.closest('[data-try]');
  if (tryChip) {
    input.value = tryChip.dataset.try;
    updateClearButton();
    runSearch(input.value, { force: true });
    return;
  }
  if (event.target.closest('[data-go-home]')) {
    event.preventDefault();
    input.value = '';
    updateClearButton();
    goIdle();
    return;
  }
  if (event.target.closest('[data-focus-search]')) {
    input.focus();
    input.select();
    return;
  }
  if (event.target.closest('[data-clear-history]')) {
    history = [];
    saveHistory();
    renderHistory();
    hidePlayer();
    return;
  }
  if (event.target.closest('.retry-btn')) runSearch(input.value.trim(), { force: true });
});

// Keyboard shortcut: "/" or Ctrl/Cmd+K focuses the search bar.
document.addEventListener('keydown', (event) => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName);
  if ((event.key === '/' && !typing) || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k')) {
    event.preventDefault();
    input.focus();
    input.select();
  }
});

// Start from ?q= if the page was shared with a search.
const initialQuery = new URLSearchParams(location.search).get('q');
if (initialQuery) {
  input.value = initialQuery;
  updateClearButton();
  runSearch(initialQuery.trim());
}

/* ================================================================== */
/* Search                                                              */
/* ================================================================== */

function cancelInFlight() {
  if (controller) controller.abort();
  controller = null;
}

function goIdle() {
  clearTimeout(debounceTimer);
  cancelInFlight();
  lastQuery = '';
  currentResults = [];
  document.body.classList.remove('has-results');
  resultsEl.hidden = true;
  setStatus('');
  setHeroColor(DEFAULT_HERO);
  syncUrl('');
}

async function runSearch(query, { force = false } = {}) {
  if (!query || query.length < 2) return;
  if (!force && query === lastQuery) return;
  lastQuery = query;
  syncUrl(query);

  if (cache.has(query)) return render(cache.get(query), query);
  if (!navigator.onLine) return showError('offline');

  cancelInFlight();
  const thisController = new AbortController();
  controller = thisController;
  const timeout = setTimeout(() => thisController.abort('timeout'), CLIENT_TIMEOUT_MS);

  showLoading();

  try {
    const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`, {
      signal: thisController.signal,
      headers: { Accept: 'application/json' },
    });
    let data = null;
    try { data = await res.json(); } catch { /* non-JSON error page */ }

    if (thisController !== controller) return; // a newer search has started

    if (!res.ok || !data) return showError(data?.error || 'generic', data?.retryAfter);
    cache.set(query, data);
    render(data, query);
  } catch {
    if (thisController !== controller) return; // aborted because the user kept typing
    if (thisController.signal.reason === 'timeout') return showError('timeout');
    showError(navigator.onLine ? 'generic' : 'offline');
  } finally {
    clearTimeout(timeout);
    if (controller === thisController) controller = null;
  }
}

/* ================================================================== */
/* Rendering                                                           */
/* ================================================================== */

function setStatus(message, kind = 'info', { title = '', retry = false } = {}) {
  statusEl.className = `status status-${kind}`;
  statusEl.replaceChildren();
  if (!message && !title) return;
  if (title) {
    const h = document.createElement('p');
    h.className = 'status-title';
    h.textContent = title;
    statusEl.append(h);
  }
  if (message) {
    const p = document.createElement('p');
    p.textContent = message;
    statusEl.append(p);
  }
  if (retry) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'retry-btn';
    b.textContent = t('retry');
    statusEl.append(b);
  }
}

function setHeroColor(color) {
  mainEl.style.setProperty('--hero', color);
}

function colorFor(seed) {
  let h = 0;
  for (const ch of String(seed)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return HERO_COLORS[h % HERO_COLORS.length];
}

function showLoading() {
  document.body.classList.add('has-results');
  setStatus('');
  statusEl.textContent = t('loading');
  statusEl.className = 'status visually-hidden';
  resultsEl.hidden = false;
  resultsEl.setAttribute('aria-busy', 'true');
  topTitleEl.textContent = t('top_result');
  versionsTitleEl.textContent = t('other_versions');

  const sk = document.createElement('div');
  sk.className = 'top-card skeleton';
  sk.setAttribute('aria-hidden', 'true');
  sk.innerHTML = '<div class="sk sk-cover-lg"></div><div class="sk sk-line wide"></div><div class="sk sk-line short"></div><div class="sk sk-btn"></div>';
  topResultEl.replaceChildren(sk);

  versionsEl.replaceChildren(...Array.from({ length: 4 }, () => {
    const li = document.createElement('li');
    li.className = 'row skeleton';
    li.setAttribute('aria-hidden', 'true');
    li.innerHTML = '<span></span><div class="sk sk-cover"></div><div class="sk-lines"><div class="sk sk-line"></div><div class="sk sk-line short"></div></div>';
    return li;
  }));
}

function showError(code, retryAfter) {
  document.body.classList.add('has-results');
  resultsEl.hidden = true;
  resultsEl.removeAttribute('aria-busy');
  const key = `error_${code}`;
  const known = t(key) !== key;
  const message = known ? t(key, { s: Math.min(Number(retryAfter) || 30, 600) }) : t('error_generic');
  const canRetry = !['query_too_short', 'unsupported_link', 'not_found', 'config'].includes(code);
  setStatus(message, 'error', { retry: canRetry });
}

function render(data, query) {
  document.body.classList.add('has-results');
  resultsEl.removeAttribute('aria-busy');
  currentResults = Array.isArray(data.results) ? data.results : [];

  if (currentResults.length === 0) {
    resultsEl.hidden = true;
    setHeroColor(DEFAULT_HERO);
    return setStatus(t('empty'), 'empty', { title: t('empty_title', { q: query }) });
  }

  setStatus('');
  resultsEl.hidden = false;
  const [top, ...others] = currentResults;
  setHeroColor(colorFor(top.id || top.title));

  topTitleEl.textContent = data.mode === 'link' ? t('from_link_title') : t('top_result');
  topResultEl.replaceChildren(buildTopCard(top));
  queueMicrotask(syncPlayButtons);

  versionsTitleEl.textContent = t('other_versions');
  if (others.length) {
    versionsEl.replaceChildren(...others.map((item, i) => buildRow(item, i + 1)));
  } else {
    const li = document.createElement('li');
    li.className = 'list-empty';
    li.textContent = t('no_other_versions');
    versionsEl.replaceChildren(li);
  }
}

function fromTemplate(id) {
  const node = document.getElementById(id).content.firstElementChild.cloneNode(true);
  applyTranslations(node);
  return node;
}

function setCover(cover, img, item, key) {
  if (item.image) img.src = item.image;
  else img.remove();
  const play = cover.querySelector('.play-btn');
  if (play) {
    play.dataset.playKey = key;
    play.dataset.trackId = item.id;
    play.dataset.title = item.title;
  }
}

function addChips(container, labels, { skip = [] } = {}) {
  for (const key of labels || []) {
    if (skip.includes(key)) continue;
    const text = t(`label_${key}`);
    if (text === `label_${key}`) continue; // unknown label key
    const el = document.createElement(container.tagName === 'UL' ? 'li' : 'span');
    el.className = `chip chip-${key}`;
    el.textContent = text;
    container.append(el);
  }
}

function setupCopyButton(btn, item, key, codeEls) {
  const label = btn.querySelector('.copy-label');
  if (item.copyText) {
    codeEls.forEach((el) => { el.textContent = item.copyText; });
    label.textContent = t('copy');
    btn.dataset.copyKey = key;
    btn.setAttribute('aria-label', t('copy_aria', { code: item.copyText, title: item.title }));
  } else {
    codeEls.forEach((el) => { el.textContent = '—'; });
    label.textContent = t('no_isrc');
    btn.disabled = true;
  }
}

function buildTopCard(item) {
  const node = fromTemplate('top-template');
  setCover(node.querySelector('.top-cover'), node.querySelector('.top-cover img'), item, 'r:0');

  const titleLink = node.querySelector('.title-link');
  titleLink.href = item.url;
  titleLink.textContent = item.title;

  node.querySelector('.artist').textContent = item.artists;
  node.querySelector('.album').textContent = [item.album, item.year].filter(Boolean).join(' • ');
  addChips(node.querySelector('.chips'), item.labels);

  setupCopyButton(node.querySelector('.copy-btn'), item, 'r:0', [node.querySelector('.code')]);

  const link = node.querySelector('.spotify-link');
  link.href = item.url;
  link.textContent = `${t('open_spotify')} ↗`;
  return node;
}

function buildRow(item, index) {
  const node = fromTemplate('row-template');
  node.style.setProperty('--i', index);
  node.querySelector('.row-num').textContent = index + 1;
  setCover(node.querySelector('.row-cover'), node.querySelector('.row-cover img'), item, `r:${index}`);

  const titleLink = node.querySelector('.row-title');
  titleLink.href = item.url;
  titleLink.textContent = item.title;
  titleLink.title = `${t('open_spotify')}: ${item.title}`;

  addChips(node.querySelector('.row-tags'), item.labels, { skip: ['album'] });
  node.querySelector('.artist').textContent = item.artists;
  node.querySelector('.row-album').textContent = [item.album, item.year].filter(Boolean).join(' • ');

  setupCopyButton(node.querySelector('.copy-btn'), item, `r:${index}`, $$('.code', node));
  return node;
}

function updateClearButton() {
  clearBtn.hidden = input.value.length === 0;
  form.classList.toggle('has-value', input.value.length > 0);
}

/* Keep every play button in sync with the preview player. */
function syncPlayButtons(state = previewState()) {
  $$('.play-btn[data-track-id]').forEach((btn) => {
    const active = btn.dataset.trackId === state.id;
    const playing = active && state.playing;
    btn.classList.toggle('is-active', active);
    btn.classList.toggle('is-playing', playing);
    btn.setAttribute('aria-pressed', String(playing));
    btn.setAttribute('aria-label', t(playing ? 'pause_preview' : 'play_preview', { title: btn.dataset.title }));
    btn.closest('[data-card]')?.classList.toggle('is-previewing', active);
  });
}
onPreviewChange(syncPlayButtons);

function syncUrl(query) {
  const url = new URL(location.href);
  if (query) url.searchParams.set('q', query);
  else url.searchParams.delete('q');
  history_replace(url);
}
function history_replace(url) {
  try { window.history.replaceState(null, '', url); } catch { /* ignore */ }
}

/* ================================================================== */
/* Recently copied (stored only on this device)                        */
/* ================================================================== */

function loadHistory() {
  try {
    const list = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    return Array.isArray(list) ? list.filter((x) => x && typeof x.copyText === 'string').slice(0, HISTORY_MAX) : [];
  } catch {
    return [];
  }
}

function saveHistory() {
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(history)); } catch { /* storage full/blocked */ }
}

function addToHistory(item) {
  const entry = {
    id: item.id, title: item.title, artists: item.artists,
    image: item.image, url: item.url, copyText: item.copyText,
  };
  history = [entry, ...history.filter((h) => h.copyText !== entry.copyText)].slice(0, HISTORY_MAX);
  saveHistory();
  renderHistory();
}

function renderHistory() {
  const has = history.length > 0;
  $$('[data-history-list]').forEach((list) => {
    list.replaceChildren(...history.map((h, i) => {
      const li = fromTemplate('history-template');
      const btn = li.querySelector('.history-item');
      btn.dataset.copyKey = `h:${i}`;
      btn.setAttribute('aria-label', t('copy_aria', { code: h.copyText, title: h.title }));
      const img = li.querySelector('img');
      if (h.image) img.src = h.image; else img.remove();
      li.querySelector('.history-title').textContent = h.title;
      li.querySelector('.history-sub').textContent = `${h.artists} · ${h.copyText}`;
      return li;
    }));
  });
  $$('[data-history-empty]').forEach((el) => { el.hidden = has; });
  $$('[data-clear-history]').forEach((el) => { el.hidden = !has; });
  document.body.classList.toggle('has-history', has);
}

/* ================================================================== */
/* "Now copied" bar                                                    */
/* ================================================================== */

function showPlayer(item) {
  playerItem = item;
  const img = $('.player-cover img', player);
  if (item.image) { img.src = item.image; img.hidden = false; } else { img.hidden = true; }
  $('.player-title', player).textContent = item.title;
  $('.player-artist', player).textContent = item.artists;
  $('.player-code', player).textContent = item.copyText;
  player.hidden = false;
  document.body.classList.add('has-player');
}

function hidePlayer() {
  player.hidden = true;
  playerItem = null;
  document.body.classList.remove('has-player');
}

/* ================================================================== */
/* Copy to clipboard (modern API + fallback for older mobile browsers) */
/* ================================================================== */

function resolveItem(key) {
  if (key === 'p') return playerItem;
  const [type, n] = String(key).split(':');
  if (type === 'r') return currentResults[Number(n)];
  if (type === 'h') return history[Number(n)];
  return null;
}

async function handleCopy(btn) {
  const item = resolveItem(btn.dataset.copyKey);
  if (!item?.copyText) return;

  const ok = await copyText(item.copyText);
  if (!ok) {
    selectElementText(btn.closest('[data-card]')?.querySelector('.code'));
    showToast(t('copy_failed'), true);
    return;
  }

  flashCopied(btn);
  $$('.is-copied').forEach((el) => el.classList.remove('is-copied'));
  btn.closest('[data-card]')?.classList.add('is-copied');
  showToast(t('copied_announce', { code: item.copyText }));
  if (navigator.vibrate) navigator.vibrate(30);

  addToHistory(item);
  showPlayer(item);
}

function flashCopied(btn) {
  const label = btn.querySelector('.copy-label');
  if (label && !btn.dataset.label) btn.dataset.label = label.textContent;
  btn.classList.add('copied');
  if (label) label.textContent = t('copied');
  clearTimeout(btn._resetTimer);
  btn._resetTimer = setTimeout(() => {
    btn.classList.remove('copied');
    if (label) label.textContent = btn.dataset.label;
  }, COPIED_RESET_MS);
}

let toastEl = null;
let toastTimer = null;
function showToast(message, isError = false) {
  if (!toastEl) {
    toastEl = document.createElement('div');
    toastEl.className = 'toast';
    toastEl.setAttribute('role', 'status');
    toastEl.setAttribute('aria-live', 'polite');
    document.body.append(toastEl);
  }
  toastEl.textContent = message;
  toastEl.classList.toggle('toast-error', isError);
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), isError ? 4000 : 2400);
}

async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch { /* permission denied or unsupported: fall through */ }
  }
  return legacyCopy(text);
}

function legacyCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  // 16px font stops iOS from zooming; fixed + transparent keeps the page from jumping.
  Object.assign(ta.style, { position: 'fixed', top: '0', left: '0', opacity: '0', fontSize: '16px', pointerEvents: 'none' });
  ta.setAttribute('aria-hidden', 'true');
  document.body.append(ta);

  const selection = document.getSelection();
  const previous = selection && selection.rangeCount ? selection.getRangeAt(0) : null;

  // iOS Safari needs contentEditable + an explicit range to select text in a textarea.
  ta.contentEditable = 'true';
  ta.readOnly = false;
  const range = document.createRange();
  range.selectNodeContents(ta);
  selection?.removeAllRanges();
  selection?.addRange(range);
  ta.focus({ preventScroll: true });
  ta.select();
  ta.setSelectionRange(0, text.length);

  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }

  ta.remove();
  if (previous && selection) {
    selection.removeAllRanges();
    selection.addRange(previous);
  }
  return ok;
}

function selectElementText(el) {
  if (!el) return;
  const range = document.createRange();
  range.selectNodeContents(el);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}
