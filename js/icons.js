/**
 * SLR Harvester Web — SVG Icon Library
 * All icons are inline SVG strings.
 * Access via: SLRIcons.logo, SLRIcons.folder, etc.
 *
 * Stroke icons use: viewBox="0 0 24 24", fill="none",
 *   stroke="currentColor", stroke-width="1.8",
 *   stroke-linecap="round", stroke-linejoin="round"
 * Some paths come from Feather (MIT) and Lucide (ISC), see ATTRIBUTIONS.md.
 */

window.SLRIcons = (() => {

  const base = (path, extra) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${extra || ''}>${path}</svg>`;

  // Country flags for the visualisation legends, drawn from js/card-flags.js. That file
  // is large (1.7 MB) and therefore loaded once the first flag is shown; until then,
  // and offline without it, the country name stands alone. Windows has no flag emoji,
  // so an emoji fallback would show two letters there.
  let flagsWanted = false;
  const flagSvg = c => `<svg viewBox="0 0 20 15" width="20" height="15" aria-hidden="true">${window.SLRFlaggen.zeichne(c, 0, 0, 15)}</svg>`;
  const fillFlags = () => document.querySelectorAll('.flag[data-flag]').forEach(e => {
    const c = e.dataset.flag; e.removeAttribute('data-flag');
    if (window.SLRFlaggen.gibt(c)) e.innerHTML = flagSvg(c); else e.remove();
  });
  function loadFlags() {
    if (flagsWanted) return; flagsWanted = true;
    const s = document.createElement('script'); s.src = 'js/card-flags.js?v=20261224v';
    s.onload = fillFlags; s.onerror = () => { flagsWanted = false; s.remove(); };
    document.head.appendChild(s);
  }
  window.SLRFlag = function (code) {
    const c = String(code || '').trim().toLowerCase();
    if (!/^[a-z]{2}$/.test(c)) return '';
    if (window.SLRFlaggen) return window.SLRFlaggen.gibt(c) ? `<span class="flag">${flagSvg(c)}</span>` : '';
    loadFlags();
    return `<span class="flag" data-flag="${c}"></span>`;
  };

  return {

    // App logo — six curved "petal" facets in a woven checkerboard of gold
    // and teal. Gold is a fixed brand color (matches the favicon exactly);
    // teal uses currentColor so it still tracks whatever accent shade the
    // container sets, same as the old book logo and every other icon here.
    logo: `<svg viewBox="0 0 216 298" xmlns="http://www.w3.org/2000/svg">
      <path d="M 44.44 30.03 Q 40.00 26.00 40.00 32.00 L 40.00 80.00 L 99.50 134.00 L 99.50 88.00 Q 99.50 80.00 93.58 74.62 L 44.44 30.03 Z" fill="#e8a317"/>
      <path d="M 171.56 30.03 Q 176.00 26.00 176.00 32.00 L 176.00 80.00 L 116.50 134.00 L 116.50 88.00 Q 116.50 80.00 122.42 74.62 L 171.56 30.03 Z" fill="currentColor"/>
      <path d="M 44.44 101.03 Q 40.00 97.00 40.00 103.00 L 40.00 151.00 L 99.50 205.00 L 99.50 159.00 Q 99.50 151.00 93.58 145.62 L 44.44 101.03 Z" fill="currentColor"/>
      <path d="M 171.56 101.03 Q 176.00 97.00 176.00 103.00 L 176.00 151.00 L 116.50 205.00 L 116.50 159.00 Q 116.50 151.00 122.42 145.62 L 171.56 101.03 Z" fill="#e8a317"/>
      <path d="M 44.44 172.03 Q 40.00 168.00 40.00 174.00 L 40.00 222.00 Q 40.00 276.00 99.50 276.00 L 99.50 230.00 Q 99.50 222.00 93.58 216.62 L 44.44 172.03 Z" fill="#e8a317"/>
      <path d="M 171.56 172.03 Q 176.00 168.00 176.00 174.00 L 176.00 222.00 Q 176.00 276.00 116.50 276.00 L 116.50 230.00 Q 116.50 222.00 122.42 216.62 L 171.56 172.03 Z" fill="currentColor"/>
    </svg>`,

    // Home — house
    home: base(
      `<path d="M3 11.5L12 4l9 7.5"/>
       <path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/>`
    ),

    // Projects — grid of squares
    projects: base(
      `<rect x="3" y="3" width="7" height="7" rx="1"/>
       <rect x="14" y="3" width="7" height="7" rx="1"/>
       <rect x="3" y="14" width="7" height="7" rx="1"/>
       <rect x="14" y="14" width="7" height="7" rx="1"/>`
    ),

    // Articles — list with lines
    articles: base(
      `<path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/>
       <rect x="9" y="3" width="6" height="4" rx="1"/>
       <path d="M9 12h6M9 16h4"/>`
    ),

    // History — clock
    history: base(
      `<circle cx="12" cy="12" r="9"/>
       <path d="M12 7v5l3.5 2"/>`
    ),

    // Project — info / clipboard
    project: base(
      `<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
       <path d="M14 2v6h6M12 12v5M9.5 14.5h5"/>`
    ),

    // Merge — combine several entries into one
    merge: base(
      `<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M6 21V9a9 9 0 0 0 9 9"/>`
    ),

    // Folder — closed
    folder: base(
      `<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>`
    ),

    // Folder open
    folderOpen: base(
      `<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
       <path d="M2 10h20"/>`
    ),

    // Sun — light mode
    sun: base(
      `<circle cx="12" cy="12" r="4"/>
       <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41
                M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>`
    ),

    // Moon — dark mode
    moon: base(
      `<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>`
    ),

    // Fullscreen enter
    fullscreen: base(
      `<path d="M8 3H3v5M16 3h5v5M8 21H3v-5M21 16v5h-5"/>`
    ),

    // Fullscreen exit
    fullscreenExit: base(
      `<path d="M9 3v5H4M15 3v5h5M9 21v-5H4M20 16v5h-5"/>`
    ),

    // Menu / hamburger (3 lines)
    menu: base(
      `<path d="M3 12h18M3 6h18M3 18h18"/>`
    ),

    // Document types (article cards): one glyph per type, readable at a glance
    docArticle: base(`<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>`),
    docReview: base(`<path d="M3 6h11M3 12h7M3 18h7"/><path d="m14 15 2.5 2.5L21 13"/>`),
    docBook: base(`<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5M9 8h6"/>`),
    docChapter: base(`<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M9 4v8l2.5-2L14 12V4"/>`),
    docPreprint: base(`<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h4"/><path d="M14 3v5h5"/><circle cx="17" cy="17" r="4"/><path d="M17 15v2l1.5 1"/>`),
    docDataset: base(`<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>`),
    docThesis: base(`<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c0 1 2.7 3 6 3s6-2 6-3v-5M22 9v6"/>`),
    docReport: base(`<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 17v-3M12 17v-5M15 17v-2"/>`),
    docIssue: base(`<path d="M12 3 3 8l9 5 9-5z"/><path d="M3 13l9 5 9-5"/>`),
    docOther: base(`<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>`),

    // More glyphs
    eraser: base(`<path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/>`),
    micplus: base(`<rect x="8" y="2" width="6" height="12" rx="3"/><path d="M4 11a6.5 6.5 0 0 0 10 5.5M11 18v4"/><path d="M19 4v6M16 7h6"/>`),
    micoff: base(`<path d="m2 2 20 20"/><path d="M9 9v3a3 3 0 0 0 5.1 2.1M15 9.3V5a3 3 0 0 0-5.7-1.3"/><path d="M19 11a7 7 0 0 1-.8 3.2M5 11a7 7 0 0 0 11.1 5.7M12 18v4"/>`),
    play: base(`<polygon points="6 3 20 12 6 21 6 3"/>`),
    grid: base(`<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>`),
    rows: base(`<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>`),

    // Microphone
    mic: base(
      `<rect x="9" y="2" width="6" height="12" rx="3"/>
       <path d="M5 11a7 7 0 0 0 14 0M12 18v4"/>`
    ),

    // Stop (filled square)
    stop: base(
      `<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/>`
    ),

    // Chevron left
    chevronLeft: base(
      `<path d="M15 18l-6-6 6-6"/>`
    ),

    // Chevron right
    chevronRight: base(
      `<path d="M9 18l6-6-6-6"/>`
    ),

    // Chevron down
    chevronDown: base(
      `<path d="M6 9l6 6 6-6"/>`
    ),

    // Chevron up
    chevronUp: base(
      `<path d="M18 15l-6-6-6 6"/>`
    ),

    // Selected — check in a circle (same symbol in the library tree)
    selected: base(
      `<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>`
    ),

    // Corpus — star (same symbol in the library tree)
    corpus: base(
      `<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.2 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/>`
    ),

    // Filter / funnel
    filter: base(
      `<polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/>`
    ),

    // Wand — Auto-Tag Rules nav item
    wand: base(
      `<path d="m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72Z"/>
       <path d="m14 7 3 3"/>
       <path d="M5 6v4"/>
       <path d="M19 14v4"/>
       <path d="M10 2v2"/>
       <path d="M7 8H3"/>
       <path d="M21 16h-4"/>
       <path d="M11 3H9"/>`
    ),

    // Sort / arrows up-down
    sort: base(
      `<path d="M3 6h18M7 12h10M11 18h2"/>`
    ),

    // Search / magnifying glass
    search: base(
      `<circle cx="11" cy="11" r="8"/>
       <path d="M21 21l-4.35-4.35"/>`
    ),

    // Close / X
    close: base(
      `<path d="M18 6L6 18M6 6l12 12"/>`
    ),

    // External link
    externalLink: base(
      `<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
       <path d="M15 3h6v6M10 14L21 3"/>`
    ),

    // DOI / link
    link: base(
      `<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>
       <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>`
    ),

    // Copy to clipboard
    copy: base(
      `<rect x="9" y="9" width="13" height="13" rx="2"/>
       <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>`
    ),

    check: base(
      `<polyline points="20 6 9 17 4 12"/>`
    ),

    // Tag label
    tag: base(
      `<path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/>
       <circle cx="7" cy="7" r="1.5" fill="currentColor" stroke="none"/>`
    ),

    // Calendar
    calendar: base(
      `<rect x="3" y="4" width="18" height="18" rx="2"/>
       <path d="M16 2v4M8 2v4M3 10h18"/>`
    ),

    // Zitatzeichen — steht in den Artikelkarten vor der Zitationszahl.
    // `cited` daneben ist trotz seines Namens ein Personensymbol und dort
    // missverstaendlich; es bleibt, weil andere Stellen darauf zeigen.
    quote: base(
      `<path d="M9 7H5.5A2.5 2.5 0 0 0 3 9.5V12a2 2 0 0 0 2 2h2a2 2 0 0 1 2 2v1a3 3 0 0 1-3 3"/>
       <path d="M21 7h-3.5A2.5 2.5 0 0 0 15 9.5V12a2 2 0 0 0 2 2h2a2 2 0 0 1 2 2v1a3 3 0 0 1-3 3"/>`
    ),

    // Cited by / citations
    cited: base(
      `<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
       <circle cx="9" cy="7" r="4"/>
       <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>`
    ),

    // Warning / alert triangle
    warning: base(
      `<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
       <path d="M12 9v4M12 17h.01"/>`
    ),

    // Layers / dedup
    layers: base(
      `<polygon points="12 2 2 7 12 12 22 7 12 2"/>
       <polyline points="2 17 12 22 22 17"/>
       <polyline points="2 12 12 17 22 12"/>`
    ),

    // Refresh
    refresh: base(
      `<polyline points="1 4 1 10 7 10"/>
       <path d="M3.51 15a9 9 0 1 0 .49-4.5"/>`
    ),

    // Settings / gear
    settings: base(
      `<circle cx="12" cy="12" r="3"/>
       <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06
                a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09
                A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83
                l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09
                A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83
                l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09
                a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83
                l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09
                a1.65 1.65 0 0 0-1.51 1z"/>`
    ),

    // Plus / add
    plus: base(
      `<line x1="12" y1="5" x2="12" y2="19"/>
       <line x1="5" y1="12" x2="19" y2="12"/>`
    ),

    // Star
    star: base(
      `<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>`
    ),

    // Chart / bar chart — Visualizations
    chart: base(
      `<rect x="18" y="3" width="4" height="18"/>
       <rect x="10" y="8" width="4" height="13"/>
       <rect x="2" y="13" width="4" height="8"/>`
    ),

    // Globe / world map
    globe: base(
      `<circle cx="12" cy="12" r="9"/>
       <path d="M3 12h18"/>
       <path d="M12 3a15 15 0 0 1 0 18"/>
       <path d="M12 3a15 15 0 0 0 0 18"/>`
    ),

    // Citation network — three connected nodes
    network: base(
      `<circle cx="12" cy="5" r="2.5"/>
       <circle cx="5" cy="18" r="2.5"/>
       <circle cx="19" cy="18" r="2.5"/>
       <path d="M10.3 6.8 6.7 15.7"/>
       <path d="M13.7 6.8 17.3 15.7"/>
       <path d="M7.5 18h9"/>`
    ),

    // Supabase mark — a bolt/flash glyph, used on the "Continue with
    // Supabase" button and the About page's Cloud Sync note. Not the
    // literal trademarked asset (original geometry, not traced from
    // Supabase's brand SVG), just evocative of it via shape — filled with
    // currentColor like the rest of this set (unlike Supabase's own asset,
    // which is always brand green) so it reads correctly in every context:
    // ink-colored for contrast on the turquoise button, accent-turquoise
    // inline with the rest of the About page's icon list.
    supabaseLogo:
      `<svg viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
         <path d="M13.4 21.6c-.5.7-1.7.3-1.6-.6l.4-9.5h6.9c1.3 0 2.1 1.5 1.3 2.6l-7 7.5z"/>
         <path d="M10.6 2.4c.5-.7 1.7-.3 1.6.6l-.4 9.5H4.9c-1.3 0-2.1-1.5-1.3-2.6l7-7.5z"/>
       </svg>`,

    // GitHub octicon "mark-github" — GitHub's own MIT-licensed icon mark
    // (github.com/primer/octicons), used on the "Hosted on GitHub Pages"
    // About bullet. Filled, currentColor.
    githubLogo:
      `<svg viewBox="0 0 16 16" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
         <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8z"/>
       </svg>`,

    // Databases — cylinder stack
    databases: base(
      `<ellipse cx="12" cy="5" rx="9" ry="3"/>
       <path d="M21 5v4c0 1.66-4.03 3-9 3S3 10.66 3 9V5"/>
       <path d="M21 9v4c0 1.66-4.03 3-9 3S3 14.66 3 13V9"/>
       <path d="M21 13v4c0 1.66-4.03 3-9 3S3 18.66 3 17v-4"/>`
    ),

    // Mail / contact
    mail: base(
      `<rect x="2" y="4" width="20" height="16" rx="2"/>
       <path d="m2 7 10 7 10-7"/>`
    ),

    // Three nodes joined by two lines — the same shape Android, WhatsApp and
    // Telegram use for "share", so it needs no label to be understood.
    share: base(
      `<circle cx="18" cy="5" r="3"/>
       <circle cx="6" cy="12" r="3"/>
       <circle cx="18" cy="19" r="3"/>
       <path d="m8.59 13.51 6.83 3.98"/>
       <path d="m15.41 6.51-6.82 3.98"/>`
    ),

    whatsapp: base(
      `<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>`
    ),

    telegram: base(
      `<path d="M21.5 4.5 2.8 11.7a.5.5 0 0 0 .04.94l4.66 1.4 1.76 5.3a.5.5 0 0 0 .87.16l2.5-2.86 4.6 3.38a.5.5 0 0 0 .78-.3l3.2-14.6a.5.5 0 0 0-.71-.56z"/>
       <path d="m7.5 14.04 10.4-6.9-7.9 8.3"/>`
    ),

    // Pencil / rename
    pencil: base(
      `<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
       <path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4z"/>`
    ),

    // Trash / delete
    trash: base(
      `<polyline points="3 6 5 6 21 6"/>
       <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>
       <path d="M10 11v6M14 11v6"/>
       <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>`
    ),

    // Archive box — Query History archive tab / archive action
    archive: base(
      `<rect x="2" y="3" width="20" height="5" rx="1"/>
       <path d="M4 8v10a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/>
       <path d="M10 12h4"/>`
    ),

    // Restore / undo — move an archived or trashed query back to active
    restore: base(
      `<polyline points="1 4 1 10 7 10"/>
       <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>`
    ),

    // PRISMA flow chart icon (3 decreasing bars = screening funnel)
    prisma: base(
      `<rect x="3" y="3" width="18" height="3.5" rx="1.5"/>
       <rect x="6" y="9.5" width="12" height="3.5" rx="1.5"/>
       <rect x="9" y="16" width="6" height="3.5" rx="1.5"/>`
    ),

    // User / authors icon
    user: base(
      `<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
       <circle cx="12" cy="7" r="4"/>`
    ),

    // Info circle — About view
    info: base(
      `<circle cx="12" cy="12" r="10"/>
       <path d="M12 16v-4M12 8h.01"/>`
    ),

    // Eye — abstract available
    eye: base(
      `<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
       <circle cx="12" cy="12" r="3"/>`
    ),

    // Eye-off — no abstract
    eyeOff: base(
      `<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/>
       <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/>
       <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/>
       <line x1="1" y1="1" x2="23" y2="23"/>`
    ),

    // Download / export
    download: base(
      `<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
       <polyline points="7 10 12 15 17 10"/>
       <line x1="12" y1="15" x2="12" y2="3"/>`
    ),

    // Upload — deliberately the same tray with the arrow reversed, so import
    // and export read as one pair rather than two unrelated buttons.
    upload: base(
      `<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
       <polyline points="7 8 12 3 17 8"/>
       <line x1="12" y1="3" x2="12" y2="15"/>`
    ),

    // Speaker — read aloud
    speaker: base(
      `<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
       <path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>
       <path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>`
    ),

    // Speaker with a cross — stop reading
    speakerOff: base(
      `<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
       <line x1="23" y1="9" x2="17" y2="15"/>
       <line x1="17" y1="9" x2="23" y2="15"/>`
    ),

    // Palette — color schemes
    palette: base(
      `<circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/>
       <circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/>
       <circle cx="8.5"  cy="7.5"  r=".5" fill="currentColor"/>
       <circle cx="6.5"  cy="12.5" r=".5" fill="currentColor"/>
       <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10c1.1 0 2-.9 2-2v-.5c0-.55-.22-1.05-.59-1.41a.996.996 0 0 1 .01-1.42c.37-.36.59-.86.59-1.41 0-1.1-.9-2-2-2h-2c-2.76 0-5-2.24-5-5 0-3.87 3.13-7 7-7s7 3.13 7 7v1.5c0 .83-.67 1.5-1.5 1.5S16 13.33 16 12.5V12c0-2.21-1.79-4-4-4z"/>`
    ),

  };


})();
