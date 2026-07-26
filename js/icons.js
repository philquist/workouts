/*
 * icons.js — inline SVG icon set.
 *
 * Emoji render differently on every platform and can't inherit color or
 * stroke weight, so the UI uses a single hand-tuned line set instead:
 * 24x24 grid, 1.75 stroke, round caps/joins, `currentColor`.
 *
 * Usage:  Icons.svg('check')            -> markup string
 *         Icons.svg('check', {size:20}) -> sized
 */
(function (global) {
  'use strict';

  // Path bodies only — the wrapper supplies the shared attributes.
  const P = {
    // Plates read as plates only when they have real length — keep them tall
    // and the handle short.
    dumbbell:
      '<path d="M7 6.5v11M17 6.5v11M4 9.5v5M20 9.5v5M7 12h10"/>',
    // A bulleted log, not a clock face — stays legible at 20px.
    history:
      '<path d="M9 6.5h11M9 12h11M9 17.5h7"/><circle cx="5" cy="6.5" r="1.3"/><circle cx="5" cy="12" r="1.3"/><circle cx="5" cy="17.5" r="1.3"/>',
    trend:
      '<path d="M4 19V5"/><path d="M4 19h16"/><path d="M7.5 15l3.5-4 3 2.5L20 7"/>',
    // Sliders rather than a gear: a gear's teeth turn to mush at this size,
    // and a rayed circle is indistinguishable from the sun icon.
    settings:
      '<path d="M4 8h9M17.5 8H20M4 16h3.5M12 16h8"/><circle cx="15" cy="8" r="2.5"/><circle cx="9.5" cy="16" r="2.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    trash:
      '<path d="M4.5 7h15M9.5 7V5.5A1.5 1.5 0 0 1 11 4h2a1.5 1.5 0 0 1 1.5 1.5V7"/><path d="M6.5 7l.8 11.2A1.8 1.8 0 0 0 9.1 20h5.8a1.8 1.8 0 0 0 1.8-1.8L17.5 7"/>',
    edit:
      '<path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17v3Z"/><path d="m14.5 7.5 2 2"/>',
    chevronLeft: '<path d="m14.5 5-7 7 7 7"/>',
    chevronRight: '<path d="m9.5 5 7 7-7 7"/>',
    calendar:
      '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 9.5h17M8 3.5V6M16 3.5V6"/>',
    clock: '<circle cx="12" cy="12" r="8.2"/><path d="M12 7.5V12l3 1.8"/>',
    cloud:
      '<path d="M7 18.5a3.75 3.75 0 0 1-.4-7.48 5.25 5.25 0 0 1 10.16-1.02A3.9 3.9 0 0 1 17.4 18.5H7Z"/>',
    download: '<path d="M12 4v10.5M8 11l4 3.5 3.5-3.5"/><path d="M5 16.5V19a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-2.5"/>',
    upload: '<path d="M12 20V9.5M8 13l4-3.5 3.5 3.5"/><path d="M5 7.5V5a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v2.5"/>',
    refresh:
      '<path d="M19.5 12a7.5 7.5 0 0 1-12.9 5.2M4.5 12a7.5 7.5 0 0 1 12.9-5.2"/><path d="M17.4 3.6v3.4H14M6.6 20.4V17H10"/>',
    clipboard:
      '<path d="M9 4.5h6M8.5 6H7a1.5 1.5 0 0 0-1.5 1.5v11A1.5 1.5 0 0 0 7 20h10a1.5 1.5 0 0 0 1.5-1.5v-11A1.5 1.5 0 0 0 17 6h-1.5"/><rect x="9" y="3" width="6" height="3" rx="1.2"/>',
    trophy:
      '<path d="M8 4.5h8v4a4 4 0 0 1-8 0v-4Z"/><path d="M8 6H5.5v1A3.5 3.5 0 0 0 8 10.3M16 6h2.5v1a3.5 3.5 0 0 1-2.5 3.3"/><path d="M12 12.5V16M9 20h6M10 20l.5-4h3l.5 4"/>',
    note: '<path d="M6 4.5h9.5L19 8v11.5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-14a1 1 0 0 1 1-1Z"/><path d="M15 4.5V8h3.5M8.5 12.5h7M8.5 16h4.5"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M21 12h-2M5 12H3M18.4 5.6 17 7M7 17l-1.4 1.4M18.4 18.4 17 17M7 7 5.6 5.6"/>',
    moon: '<path d="M20 14.2A8.2 8.2 0 0 1 9.8 4 8.2 8.2 0 1 0 20 14.2Z"/>',
    skip: '<path d="M6 5.5 15 12l-9 6.5V5.5Z"/><path d="M18.5 5.5v13"/>',
    flame:
      '<path d="M12 3.5s5 3.7 5 8.3a5 5 0 0 1-10 0c0-1.7.9-3.2 1.8-4.2.2 1.2.9 2.1 1.8 2.1 1.2 0 1.6-1.3 1.4-6.2Z"/>',
    search: '<circle cx="11" cy="11" r="6.3"/><path d="m15.6 15.6 4 4"/>',
    barbellSmall: '<path d="M5 9v6M8 10.5v3M16 10.5v3M19 9v6M8 12h8"/>',
  };

  function svg(name, opts) {
    opts = opts || {};
    const size = opts.size || 24;
    const cls = opts.class ? ` ${opts.class}` : '';
    const body = P[name];
    if (!body) return '';
    return (
      `<svg class="ico${cls}" viewBox="0 0 24 24" width="${size}" height="${size}" ` +
      `fill="none" stroke="currentColor" stroke-width="1.75" ` +
      `stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`
    );
  }

  global.Icons = { svg, names: Object.keys(P) };
})(window);
