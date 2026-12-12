// All user-facing text lives here so Sinhala (si) and Tamil (ta) can be added later.
// To add a language: fill in the `si` or `ta` object with the same keys as `en`.
// Any missing key falls back to English automatically.
// Choose a language with ?lang=si or ?lang=ta (remembered on this device).

export const STRINGS = {
  en: {
    app_name: 'ISRC Copy',
    nav_home: 'Home',
    nav_search: 'Search',

    eyebrow: 'Instagram music · Sri Lanka',
    hero_1: 'Find the song.',
    hero_2: 'Copy the code.',
    tagline: "Search any song or paste a Spotify link. Tap Copy, then paste it into Instagram's music search.",
    try_label: 'Try',
    step1_title: 'Search',
    step1_text: 'Type a song or artist, or paste a Spotify track link.',
    step2_title: 'Copy',
    step2_text: 'Tap Copy. You get isrc:CODE, ready to paste.',
    step3_title: 'Paste in Instagram',
    step3_text: 'Open music search in a Story, Reel or post and paste.',

    search_label: 'Song, artist or Spotify link',
    search_placeholder: 'Song, artist or Spotify link',
    clear: 'Clear search',
    note: 'Not every song is available on Instagram. If one code does not work, try another version.',

    recent_title: 'Recently copied',
    recent_clear: 'Clear',
    recent_empty_title: 'Nothing copied yet',
    recent_empty: 'Songs you copy will show up here, so you can copy them again fast.',

    top_result: 'Top result',
    from_link_title: 'From your link',
    other_versions: 'Other versions',
    no_other_versions: 'No other versions found for this song.',
    col_title: 'Title',
    col_album: 'Album',
    col_isrc: 'ISRC code',

    loading: 'Searching…',
    empty_title: 'No songs found for "{q}"',
    empty: 'Check the spelling, try fewer words, or search the artist name.',
    retry: 'Try again',

    error_query_too_short: 'Type at least 2 characters.',
    error_unsupported_link: 'That link is not a Spotify track link. Open the song in Spotify, tap Share → Copy link, and paste it here.',
    error_not_found: 'We could not find that track on Spotify. Check the link and try again.',
    error_rate_limited: 'Too many searches right now. Please wait about {s} seconds and try again.',
    error_timeout: 'Spotify is taking too long to respond. Please try again.',
    error_spotify_down: 'We could not reach Spotify right now. Please try again in a moment.',
    error_offline: 'You seem to be offline. Check your connection and try again.',
    error_config: 'The site is not set up correctly yet. Please try again later.',
    error_generic: 'Something went wrong. Please try again.',

    isrc_label: 'ISRC',
    no_isrc: 'No ISRC',
    copy: 'Copy',
    copy_again: 'Copy again',
    copied: 'Copied!',
    copy_failed: 'Could not copy automatically. Press and hold the code to copy it.',
    copy_aria: 'Copy {code} for {title}',
    copied_announce: 'Copied {code} — now paste it in Instagram',
    open_spotify: 'Open in Spotify',
    play_preview: 'Play preview of {title}',
    pause_preview: 'Pause preview of {title}',
    preview_title: 'Preview',
    preview_hint: "Short preview · full song if you're logged in to Spotify",
    close_preview: 'Close preview',
    player_hint: "Paste it in Instagram's music search",
    dismiss: 'Dismiss',

    label_best_match: 'Best match',
    label_from_link: 'From your link',
    label_single: 'Single',
    label_album: 'Album',
    label_compilation: 'Compilation',
    label_remaster: 'Remaster',
    label_live: 'Live',
    label_remix: 'Remix',
    label_acoustic: 'Acoustic',
    label_instrumental: 'Instrumental',
    label_sped_up: 'Sped up',
    label_slowed: 'Slowed',
    label_radio_edit: 'Radio edit',
    label_extended: 'Extended',
    label_deluxe: 'Deluxe',
    label_karaoke: 'Karaoke / cover',
    label_explicit: 'E',

    attribution: 'Song data and cover art provided by Spotify.',
    disclaimer: 'ISRC Copy is not affiliated with Spotify or Instagram.',
  },
  si: {
    // සිංහල — add translations here, using the same keys as `en`.
  },
  ta: {
    // தமிழ் — add translations here, using the same keys as `en`.
  },
};

function detectLanguage() {
  const fromUrl = new URLSearchParams(location.search).get('lang');
  let saved = null;
  try {
    if (fromUrl && STRINGS[fromUrl]) localStorage.setItem('isrc-copy-lang', fromUrl);
    saved = localStorage.getItem('isrc-copy-lang');
  } catch { /* storage blocked: ignore */ }
  const choice = fromUrl || saved || 'en';
  return STRINGS[choice] ? choice : 'en';
}

export const lang = detectLanguage();

/** t('empty_title', { q: 'abc' }) → 'No songs found for "abc"' */
export function t(key, vars = {}) {
  const template = STRINGS[lang]?.[key] ?? STRINGS.en[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (_, name) => (vars[name] ?? '').toString());
}

/** Fills elements marked with data-i18n, data-i18n-placeholder and data-i18n-aria-label. */
export function applyTranslations(root = document) {
  if (root === document) document.documentElement.lang = lang;
  root.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => { el.placeholder = t(el.dataset.i18nPlaceholder); });
  root.querySelectorAll('[data-i18n-aria-label]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.i18nAriaLabel)); });
}
