/*
 * charts.js — dependency-free SVG line chart with a hover layer.
 *
 * Charts are measured and drawn in real pixels (rather than scaled from a
 * fixed viewBox) so axis text stays crisp and legible at every width, from a
 * 320px phone to a wide desktop column. A ResizeObserver redraws on layout
 * change.
 *
 * Mark specs follow the house data-viz rules: 2px line with round caps, a ~12%
 * area wash, >=8px markers carrying a 2px surface ring, hairline solid grid,
 * one selective end-label rather than a number on every point, and text in
 * text tokens (never the series color). Each chart is a single series, so no
 * legend box is needed — the card title names what is plotted. A visually
 * hidden table mirrors the data for screen readers.
 *
 *   Charts.render(hostEl, points, { color, unit, label, format })
 *   points: [{ date: 'YYYY-MM-DD', value: Number }]
 */
(function (global) {
  'use strict';

  const registry = new WeakMap();

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  function fmtShort(iso) {
    const [, m, d] = iso.split('-');
    return `${parseInt(m, 10)}/${parseInt(d, 10)}`;
  }
  function fmtLong(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(undefined, {
      month: 'short', day: 'numeric', year: 'numeric',
    });
  }
  function fmtNum(n) {
    const r = Math.round(n * 10) / 10;
    return r.toLocaleString(undefined, { maximumFractionDigits: 1 });
  }

  // Round axis bounds to human numbers (0 / 50 / 100 …) instead of raw extents.
  function niceScale(min, max, targetTicks) {
    if (min === max) { min -= 1; max += 1; }
    const raw = (max - min) / targetTicks;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const norm = raw / mag;
    const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
    const lo = Math.floor(min / step) * step;
    const hi = Math.ceil(max / step) * step;
    const ticks = [];
    for (let v = lo; v <= hi + step * 0.5; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
    return { lo, hi, ticks };
  }

  function draw(host, points, opts) {
    const color = opts.color || 'var(--series-1)';
    const unit = opts.unit || '';
    const label = opts.label || 'Chart';
    const format = opts.format || fmtNum;

    host.innerHTML = '';
    if (!points || !points.length) {
      host.innerHTML = '<div class="chart-empty">Not enough data yet</div>';
      return;
    }

    const W = Math.max(240, Math.round(host.clientWidth || 320));
    const H = Math.round(Math.min(300, Math.max(190, W * 0.42)));

    const values = points.map((p) => p.value);
    const dataMin = Math.min(...values);
    const dataMax = Math.max(...values);
    // Headroom so the line never grazes the frame.
    const pad = (dataMax - dataMin || Math.abs(dataMax) || 1) * 0.12;
    const scale = niceScale(dataMin - pad, dataMax + pad, 4);

    // Left gutter is sized to the widest tick label so long numbers never clip.
    const longest = Math.max(...scale.ticks.map((t) => format(t).length));
    const padL = Math.min(76, 16 + longest * 7.5);
    // Reserve the right gutter for the end label up front, so it can always sit
    // beside the final point instead of being pushed back over the line.
    const endText = format(points[points.length - 1].value);
    const endW = endText.length * 7.4 + 14;
    const padR = Math.min(Math.max(16, endW + 14), Math.round(W * 0.3));
    const padT = 18;
    const padB = 30;
    const plotW = Math.max(10, W - padL - padR);
    const plotH = Math.max(10, H - padT - padB);

    const n = points.length;
    const x = (i) => padL + (n === 1 ? plotW / 2 : (plotW * i) / (n - 1));
    const y = (v) => padT + plotH - ((v - scale.lo) / (scale.hi - scale.lo || 1)) * plotH;

    const parts = [];

    // --- grid + y ticks (recessive: hairline, solid, one step off surface) ---
    scale.ticks.forEach((t) => {
      const gy = y(t);
      parts.push(`<line class="c-grid" x1="${padL}" y1="${gy.toFixed(1)}" x2="${W - padR}" y2="${gy.toFixed(1)}"/>`);
      parts.push(`<text class="c-axis" x="${padL - 10}" y="${(gy + 4).toFixed(1)}" text-anchor="end">${esc(format(t))}</text>`);
    });

    // --- x ticks: a handful, evenly spaced, always including the last ---
    const maxLabels = Math.max(2, Math.min(6, Math.floor(plotW / 62)));
    const stepI = Math.max(1, Math.ceil(n / maxLabels));
    const shown = new Set();
    for (let i = 0; i < n; i += stepI) shown.add(i);
    shown.add(n - 1);
    Array.from(shown).sort((a, b) => a - b).forEach((i) => {
      // Drop a label that would collide with the final one.
      if (i !== n - 1 && n > 1 && x(n - 1) - x(i) < 34) return;
      parts.push(`<text class="c-axis" x="${x(i).toFixed(1)}" y="${H - 9}" text-anchor="middle">${esc(fmtShort(points[i].date))}</text>`);
    });

    // --- area wash + line ---
    let line = '';
    points.forEach((p, i) => { line += (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p.value).toFixed(1) + ' '; });
    const base = (padT + plotH).toFixed(1);
    const area = `M${x(0).toFixed(1)} ${base} ` + line.slice(1) + `L${x(n - 1).toFixed(1)} ${base} Z`;
    const gid = 'cg' + Math.random().toString(36).slice(2, 8);

    parts.push(
      `<defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">` +
      `<stop offset="0%" stop-color="${color}" stop-opacity="0.14"/>` +
      `<stop offset="100%" stop-color="${color}" stop-opacity="0"/>` +
      `</linearGradient></defs>`
    );
    parts.push(`<path d="${area}" fill="url(#${gid})"/>`);
    parts.push(`<path class="c-line" d="${line.trim()}" fill="none" stroke="${color}"/>`);

    // --- markers: every point when sparse, otherwise just the ends ---
    const showAll = n <= 26;
    points.forEach((p, i) => {
      if (!showAll && i !== 0 && i !== n - 1) return;
      parts.push(
        `<circle class="c-dot" cx="${x(i).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="4" fill="${color}"/>`
      );
    });

    // --- selective end label (never a number on every point) ---
    const lx = x(n - 1);
    const ly = y(points[n - 1].value);
    // Right of the point when the reserved gutter allows it, otherwise directly
    // above it — either way it is clamped inside the frame and clear of the line.
    const fitsRight = lx + 9 + endW <= W - 2;
    const lxPos = fitsRight
      ? lx + 9
      : Math.max(2, Math.min(W - endW - 2, lx - endW / 2));
    const lyPos = fitsRight
      ? Math.min(Math.max(ly - 11, padT - 6), padT + plotH - 22)
      : Math.max(2, ly - 30);
    parts.push(
      `<g class="c-endlabel" transform="translate(${lxPos.toFixed(1)}, ${lyPos.toFixed(1)})">` +
      `<rect width="${endW.toFixed(1)}" height="22" rx="7"/>` +
      `<text x="${(endW / 2).toFixed(1)}" y="15" text-anchor="middle">${esc(endText)}</text></g>`
    );

    // --- hover layer (crosshair + focus dot), driven by pointer events ---
    parts.push(`<line class="c-cross" x1="0" y1="${padT}" x2="0" y2="${padT + plotH}" opacity="0"/>`);
    parts.push(`<circle class="c-focus" r="5.5" fill="${color}" opacity="0"/>`);

    const svg =
      `<svg class="chart" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" ` +
      `aria-label="${esc(label)}: ${esc(format(dataMin))} to ${esc(format(dataMax))} ${esc(unit)} across ${n} sessions">` +
      parts.join('') + '</svg>';

    const rows = points.map((p) => `<tr><td>${esc(fmtLong(p.date))}</td><td>${esc(format(p.value))}</td></tr>`).join('');
    host.innerHTML =
      svg +
      '<div class="chart-tip" hidden><span class="tip-d"></span><span class="tip-v"></span></div>' +
      `<table class="sr-only"><caption>${esc(label)}</caption><thead><tr><th>Date</th><th>${esc(label)}${unit ? ' (' + esc(unit) + ')' : ''}</th></tr></thead><tbody>${rows}</tbody></table>`;

    // ---- interaction ----
    const svgEl = host.querySelector('svg');
    const cross = host.querySelector('.c-cross');
    const focus = host.querySelector('.c-focus');
    const tip = host.querySelector('.chart-tip');
    const tipD = tip.querySelector('.tip-d');
    const tipV = tip.querySelector('.tip-v');

    function nearest(clientX) {
      const r = svgEl.getBoundingClientRect();
      const px = (clientX - r.left) * (W / r.width);
      let best = 0, bestD = Infinity;
      for (let i = 0; i < n; i++) {
        const d = Math.abs(x(i) - px);
        if (d < bestD) { bestD = d; best = i; }
      }
      return best;
    }

    function show(e) {
      const i = nearest(e.clientX);
      const p = points[i];
      const px = x(i), py = y(p.value);
      cross.setAttribute('x1', px); cross.setAttribute('x2', px); cross.setAttribute('opacity', '1');
      focus.setAttribute('cx', px); focus.setAttribute('cy', py); focus.setAttribute('opacity', '1');
      tipD.textContent = fmtLong(p.date);
      tipV.textContent = format(p.value) + (unit ? ' ' + unit : '');
      tip.hidden = false;
      // Keep the tooltip inside the plot instead of letting it overflow.
      const tw = tip.offsetWidth || 120;
      let left = (px / W) * host.clientWidth - tw / 2;
      left = Math.max(4, Math.min(host.clientWidth - tw - 4, left));
      tip.style.left = left + 'px';
      tip.style.top = Math.max(2, (py / H) * host.clientHeight - tip.offsetHeight - 12) + 'px';
    }
    function hide() {
      cross.setAttribute('opacity', '0');
      focus.setAttribute('opacity', '0');
      tip.hidden = true;
    }

    svgEl.addEventListener('pointermove', show);
    svgEl.addEventListener('pointerdown', show);
    svgEl.addEventListener('pointerleave', hide);
    svgEl.addEventListener('pointercancel', hide);
  }

  function render(host, points, opts) {
    opts = opts || {};
    registry.set(host, { points, opts });
    draw(host, points, opts);

    if (!host._chartObserved && typeof ResizeObserver !== 'undefined') {
      host._chartObserved = true;
      let w = host.clientWidth;
      let t = null;
      const ro = new ResizeObserver(() => {
        if (Math.abs(host.clientWidth - w) < 2) return; // ignore sub-pixel noise
        w = host.clientWidth;
        clearTimeout(t);
        t = setTimeout(() => {
          const st = registry.get(host);
          if (st && host.isConnected) draw(host, st.points, st.opts);
        }, 90);
      });
      ro.observe(host);
    }
  }

  global.Charts = { render };
})(window);
