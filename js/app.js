/*
 * app.js — views, routing, and gym-floor interactions for the workout log.
 */
(function () {
  'use strict';

  const appEl = document.getElementById('app');
  const titleEl = document.getElementById('view-title');
  const toastEl = document.getElementById('toast');

  // ---------------------------------------------------------- helpers ----
  function el(html) {
    const t = document.createElement('template');
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }
  function ico(name, size) {
    return typeof Icons === 'undefined' ? '' : Icons.svg(name, { size: size || 20 });
  }
  // Fill any <span data-icon="name"> written directly in the HTML shell.
  function hydrateIcons(root) {
    (root || document).querySelectorAll('[data-icon]').forEach((n) => {
      if (n.dataset.iconDone) return;
      n.dataset.iconDone = '1';
      n.innerHTML = ico(n.dataset.icon, Number(n.dataset.size) || 22);
    });
  }

  let toastTimer;
  function toast(msg, iconName) {
    toastEl.innerHTML = (iconName ? ico(iconName, 17) : '') + '<span>' + esc(msg) + '</span>';
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2400);
  }
  function buzz(ms) {
    if (navigator.vibrate) { try { navigator.vibrate(ms); } catch (e) { /* not supported */ } }
  }

  function unit() { return DB.getSettings().unit; }
  function trimNum(n) { return (Math.round(n * 100) / 100).toString(); }
  function formatBig(n) {
    if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
    if (n >= 10000) return (n / 1000).toFixed(1) + 'k';
    return Math.round(n).toLocaleString();
  }
  function isoShift(iso, delta) {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() + delta);
    const off = dt.getTimezoneOffset() * 60000;
    return new Date(dt - off).toISOString().slice(0, 10);
  }
  function prettyDate(iso) {
    const today = DB.todayISO();
    if (iso === today) return 'Today';
    if (iso === isoShift(today, -1)) return 'Yesterday';
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(undefined, {
      weekday: 'short', month: 'short', day: 'numeric',
      year: y !== new Date().getFullYear() ? 'numeric' : undefined,
    });
  }
  function longDate(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(undefined, {
      weekday: 'long', month: 'long', day: 'numeric',
    });
  }

  // ------------------------------------------------------------ theme ----
  const THEME_KEY = 'workoutlog.theme';
  function currentTheme() {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
    return matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  function applyTheme(mode) {
    document.documentElement.setAttribute('data-theme', mode);
    localStorage.setItem(THEME_KEY, mode);
    paintThemeButton();
    // Charts read their colors from CSS variables, so redraw after a swap.
    if (currentRoute().path === '/trends') router();
  }
  function paintThemeButton() {
    const b = document.getElementById('theme-btn');
    if (!b) return;
    const dark = currentTheme() === 'dark';
    b.innerHTML = ico(dark ? 'sun' : 'moon', 20);
    b.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
  }
  function cssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  // ----------------------------------------------------------- router ----
  const routes = { '/log': renderLog, '/history': renderHistory, '/trends': renderTrends, '/data': renderData };

  function currentRoute() {
    const hash = location.hash.replace(/^#/, '') || '/log';
    const path = hash.split('?')[0];
    const query = {};
    const qs = hash.split('?')[1];
    if (qs) qs.split('&').forEach((p) => {
      const [k, v] = p.split('=');
      query[decodeURIComponent(k)] = decodeURIComponent(v || '');
    });
    return { path, query };
  }

  function router() {
    const { path, query } = currentRoute();
    const fn = routes[path] || renderLog;
    window.scrollTo(0, 0);
    appEl.innerHTML = '';
    fn(query);
    document.querySelectorAll('.tab').forEach((t) => {
      const on = '#' + path === t.getAttribute('href');
      t.classList.toggle('active', on);
      if (on) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
    });
  }
  window.addEventListener('hashchange', router);

  // Hairline under the app bar only once content scrolls beneath it.
  window.addEventListener('scroll', () => {
    document.getElementById('appbar').classList.toggle('is-stuck', window.scrollY > 4);
  }, { passive: true });

  // ------------------------------------------------------- rest timer ----
  const REST_KEY = 'workoutlog.rest';
  const RING = 2 * Math.PI * 15.5;
  const Rest = (function () {
    const box = document.getElementById('rest');
    const timeEl = document.getElementById('rest-time');
    const labelEl = document.getElementById('rest-label');
    const bar = box.querySelector('.rest-ring .bar');
    let endAt = 0, total = 0, tick = null, hideTimer = null;

    function seconds() {
      const v = parseInt(localStorage.getItem(REST_KEY), 10);
      return isNaN(v) ? 90 : v;
    }
    function setSeconds(v) { localStorage.setItem(REST_KEY, String(v)); }

    function mmss(s) {
      s = Math.max(0, Math.ceil(s));
      return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
    }

    function paint() {
      const left = (endAt - Date.now()) / 1000;
      timeEl.textContent = mmss(left);
      bar.style.strokeDashoffset = String(RING * (1 - Math.max(0, Math.min(1, left / total))));
      if (left <= 0) {
        box.classList.add('is-up');
        labelEl.textContent = 'Ready — next set';
        timeEl.textContent = "Let's go";
        clearInterval(tick); tick = null;
        buzz([120, 60, 120]);
        clearTimeout(hideTimer);
        hideTimer = setTimeout(stop, 9000);
      }
    }

    function start(sec) {
      total = sec || seconds();
      if (total <= 0) return;
      endAt = Date.now() + total * 1000;
      box.hidden = false;
      box.classList.remove('is-up');
      labelEl.textContent = 'Rest';
      bar.style.strokeDasharray = String(RING);
      clearTimeout(hideTimer);
      requestAnimationFrame(() => box.classList.add('show'));
      paint();
      clearInterval(tick);
      tick = setInterval(paint, 250);
    }

    function add(sec) {
      if (!tick && !box.classList.contains('show')) return;
      if (box.classList.contains('is-up')) { start(sec); return; }
      endAt += sec * 1000;
      total += sec;
      paint();
      if (!tick) tick = setInterval(paint, 250);
    }

    function stop() {
      clearInterval(tick); tick = null;
      clearTimeout(hideTimer);
      box.classList.remove('show');
      setTimeout(() => { if (!box.classList.contains('show')) box.hidden = true; }, 340);
    }

    document.getElementById('rest-add').addEventListener('click', () => add(15));
    document.getElementById('rest-skip').addEventListener('click', stop);

    return { start, stop, add, seconds, setSeconds };
  })();

  // =====================================================================
  // LOG
  // =====================================================================
  function renderLog(query) {
    const date = query.date || DB.todayISO();
    titleEl.textContent = date === DB.todayISO() ? 'Today' : prettyDate(date);

    const session = DB.getOrCreateSession(date);
    const view = el('<div class="view"></div>');

    // --- date switcher ---
    const dateBar = el(`
      <div class="datebar">
        <button class="icon-btn" id="prev-day" aria-label="Previous day">${ico('chevronLeft', 20)}</button>
        <label class="date-pick">
          <input type="date" id="log-date" value="${date}" max="${DB.todayISO()}" aria-label="Pick a date" />
          <span class="date-main">${esc(prettyDate(date))}</span>
          <span class="date-sub">${esc(longDate(date))}</span>
        </label>
        <button class="icon-btn" id="next-day" aria-label="Next day">${ico('chevronRight', 20)}</button>
      </div>`);
    view.appendChild(dateBar);

    // --- session summary (only meaningful once something is logged) ---
    const hero = el(`<div class="card hero" id="hero" hidden></div>`);
    view.appendChild(hero);

    // --- exercises ---
    const list = el('<div class="stack" id="ex-list"></div>');
    view.appendChild(list);

    // --- add controls ---
    const actions = el('<div class="stack"></div>');
    if (PROGRAM && PROGRAM.weeks && PROGRAM.weeks.length) {
      const b = el(`<button class="btn btn-dashed btn-block" id="load-program">${ico('clipboard', 19)}<span>Load a day from your program</span></button>`);
      b.addEventListener('click', () => openProgramPicker(date));
      actions.appendChild(b);
    }
    const adder = el(`
      <form class="add-exercise" id="add-ex-form" autocomplete="off">
        <input list="ex-suggestions" id="new-ex-name" placeholder="Add an exercise…" aria-label="Exercise name" />
        <button type="submit" class="btn btn-primary">${ico('plus', 19)}<span>Add</span></button>
        <datalist id="ex-suggestions">
          ${allExerciseNames().slice(0, 400).map((n) => `<option value="${esc(n)}"></option>`).join('')}
        </datalist>
      </form>`);
    actions.appendChild(adder);
    view.appendChild(actions);

    // --- notes ---
    const notes = el(`
      <div class="card">
        <div class="card-hd"><div class="card-title">${ico('note', 15)}<span>Session notes</span></div></div>
        <textarea id="session-notes" rows="2" placeholder="How did it feel?">${esc(session.notes || '')}</textarea>
      </div>`);
    view.appendChild(notes);

    appEl.appendChild(view);
    paintExercises(list, session);
    paintHero(session);

    // --- events ---
    dateBar.querySelector('#log-date').addEventListener('change', (e) => {
      if (e.target.value) location.hash = `#/log?date=${e.target.value}`;
    });
    dateBar.querySelector('#prev-day').addEventListener('click', () => go(isoShift(date, -1)));
    dateBar.querySelector('#next-day').addEventListener('click', () => {
      const next = isoShift(date, 1);
      if (next > DB.todayISO()) { toast("That day hasn't happened yet", 'calendar'); return; }
      go(next);
    });
    function go(iso) { location.hash = `#/log?date=${iso}`; }

    adder.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = adder.querySelector('#new-ex-name');
      const name = input.value.trim();
      if (!name) return;
      DB.addExercise(session.id, name);
      input.value = '';
      input.blur();
      paintExercises(list, DB.getSession(session.id));
      paintHero(DB.getSession(session.id));
      const card = list.querySelector('.exercise:last-child');
      if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });

    notes.querySelector('#session-notes').addEventListener('change', (e) => {
      DB.updateSession(session.id, { notes: e.target.value });
    });
  }

  function paintHero(session) {
    const hero = document.getElementById('hero');
    if (!hero) return;
    const st = DB.sessionStats(session);
    if (!st.sets && !st.exercises) { hero.hidden = true; return; }
    hero.hidden = false;
    const pct = st.sets ? Math.round((st.done / st.sets) * 100) : 0;
    hero.innerHTML = `
      <div class="hero-metrics">
        <div class="hm"><span class="hm-n">${st.exercises}</span><span class="hm-l">Exercises</span></div>
        <div class="hm"><span class="hm-n">${st.done}<span class="muted">/${st.sets}</span></span><span class="hm-l">Sets done</span></div>
        <div class="hm"><span class="hm-n">${formatBig(st.volume)}</span><span class="hm-l">Volume ${esc(unit())}</span></div>
      </div>
      <div class="progress ${pct === 100 ? 'done' : ''}"><i style="width:${pct}%"></i></div>`;
  }

  function paintExercises(container, session) {
    container.innerHTML = '';
    if (!session.exercises.length) {
      container.appendChild(el(`
        <div class="empty">
          <div class="empty-ico">${ico('dumbbell', 26)}</div>
          <div class="empty-t">Nothing logged yet</div>
          <div class="empty-d">Pull in a day from your program, or add an exercise below to start.</div>
        </div>`));
      return;
    }
    session.exercises.forEach((ex) => container.appendChild(buildExerciseCard(session, ex)));
  }

  function replaceCard(oldCard, session, exId) {
    const ex = DB.findExercise(session.id, exId);
    if (!ex) return null;
    const fresh = buildExerciseCard(session, ex);
    oldCard.replaceWith(fresh);
    paintHero(DB.getSession(session.id));
    return fresh;
  }

  function buildExerciseCard(session, ex) {
    const prev = DB.lastPerformance(ex.name, session.date);
    const doneCount = ex.sets.filter((s) => s.done).length;
    const targetSets = ex.target && ex.target.sets ? ex.target.sets : null;
    const complete = ex.sets.length > 0 && doneCount === ex.sets.length;

    const chips = [];
    if (ex.target && (ex.target.scheme || ex.target.sets)) {
      chips.push(`<span class="chip chip-target">${esc(ex.target.scheme || ex.target.sets + ' sets')}</span>`);
    }
    if (ex.target && ex.target.tempo) chips.push(`<span class="chip">tempo ${esc(ex.target.tempo)}</span>`);
    if (prev) {
      const best = prev.sets.reduce((a, s) => (s.weight > a.weight ? s : a), prev.sets[0]);
      chips.push(`<span class="chip">${ico('history', 13)}Last ${esc(trimNum(best.weight))}×${esc(String(best.reps))}</span>`);
    }

    const card = el(`
      <div class="card exercise ${complete ? 'complete' : ''}" data-ex="${ex.id}">
        <div class="ex-head">
          ${ex.target && ex.target.code ? `<span class="ex-id">${esc(ex.target.code)}</span>` : ''}
          <div class="ex-titles">
            <div class="ex-name" role="textbox" tabindex="0" title="Tap to rename">${esc(ex.name)}</div>
            ${chips.length ? `<div class="ex-sub">${chips.join('')}</div>` : ''}
          </div>
          <span class="ex-count">${doneCount}/${ex.sets.length || (targetSets || 0)}</span>
          <button class="icon-btn danger del-ex" aria-label="Remove ${esc(ex.name)}">${ico('trash', 18)}</button>
        </div>
        <div class="sets"></div>
        <button class="add-set">${ico('plus', 17)}<span>Add set</span></button>
      </div>`);

    const sets = card.querySelector('.sets');
    if (ex.sets.length) {
      sets.appendChild(el(`
        <div class="set-row set-head">
          <span>Set</span><span>${esc(unit())}</span><span>Reps</span><span>RPE</span><span></span><span></span>
        </div>`));
      ex.sets.forEach((s, i) => sets.appendChild(buildSetRow(session, ex, s, i, prev)));
    }

    // --- events ---
    card.querySelector('.del-ex').addEventListener('click', () => {
      if (!confirm(`Remove “${ex.name}” and its sets?`)) return;
      const parent = card.parentElement;
      DB.deleteExercise(session.id, ex.id);
      card.remove();
      const s = DB.getSession(session.id);
      if (!s.exercises.length) paintExercises(parent, s);
      paintHero(s);
      toast('Exercise removed', 'trash');
    });

    const nameEl = card.querySelector('.ex-name');
    nameEl.addEventListener('click', () => renameExercise(session, ex, nameEl));
    nameEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); renameExercise(session, ex, nameEl); }
    });

    card.querySelector('.add-set').addEventListener('click', () => {
      const lastSet = ex.sets[ex.sets.length - 1];
      const ref = lastSet || (prev && prev.sets.length ? prev.sets[Math.min(ex.sets.length, prev.sets.length - 1)] : null);
      DB.addSet(session.id, ex.id, { weight: ref ? ref.weight : 0, reps: ref ? ref.reps : 0 });
      const fresh = replaceCard(card, session, ex.id);
      if (fresh) {
        const rows = fresh.querySelectorAll('.set');
        const row = rows[rows.length - 1];
        if (row) row.querySelector('.set-weight').focus();
      }
    });

    return card;
  }

  function renameExercise(session, ex, nameEl) {
    const name = prompt('Rename exercise', ex.name);
    if (name && name.trim()) {
      DB.renameExercise(session.id, ex.id, name);
      nameEl.textContent = name.trim();
    }
  }

  function buildSetRow(session, ex, set, i, prev) {
    const ghost = prev && prev.sets[i] ? `${trimNum(prev.sets[i].weight)}×${prev.sets[i].reps}` : '';
    const row = el(`
      <div class="set-row set ${set.done ? 'is-done' : ''}" data-set="${set.id}">
        <span class="set-num">${i + 1}${ghost ? `<span class="set-prev">${esc(ghost)}</span>` : ''}</span>
        <input class="cell set-weight" type="number" inputmode="decimal" step="0.5" value="${set.weight || ''}" placeholder="0" aria-label="Weight, set ${i + 1}" />
        <input class="cell set-reps" type="number" inputmode="numeric" step="1" value="${set.reps || ''}" placeholder="0" aria-label="Reps, set ${i + 1}" />
        <input class="cell set-rpe" type="number" inputmode="decimal" step="0.5" min="1" max="10" value="${set.rpe == null ? '' : set.rpe}" placeholder="–" aria-label="RPE, set ${i + 1}" />
        <button class="set-check" aria-label="Mark set ${i + 1} complete" aria-pressed="${set.done ? 'true' : 'false'}">${ico('check', 19)}</button>
        <button class="icon-btn danger set-del" aria-label="Delete set ${i + 1}">${ico('close', 15)}</button>
      </div>`);

    const save = (field) => (e) => {
      const patch = {};
      patch[field] = e.target.value;
      DB.updateSet(session.id, ex.id, set.id, patch);
      paintHero(DB.getSession(session.id));
    };
    row.querySelector('.set-weight').addEventListener('change', save('weight'));
    row.querySelector('.set-reps').addEventListener('change', save('reps'));
    row.querySelector('.set-rpe').addEventListener('change', save('rpe'));

    // Completing a set is the core gym gesture: confirm it, then rest.
    row.querySelector('.set-check').addEventListener('click', (e) => {
      const now = !row.classList.contains('is-done');
      DB.updateSet(session.id, ex.id, set.id, { done: now });
      row.classList.toggle('is-done', now);
      e.currentTarget.setAttribute('aria-pressed', now ? 'true' : 'false');
      const card = row.closest('.exercise');
      const fresh = DB.findExercise(session.id, ex.id);
      const doneCount = fresh.sets.filter((s) => s.done).length;
      card.querySelector('.ex-count').textContent = `${doneCount}/${fresh.sets.length}`;
      card.classList.toggle('complete', doneCount === fresh.sets.length && fresh.sets.length > 0);
      paintHero(DB.getSession(session.id));
      if (now) { buzz(18); Rest.start(); } else { Rest.stop(); }
    });

    row.querySelector('.set-del').addEventListener('click', () => {
      const card = row.closest('.exercise');
      DB.deleteSet(session.id, ex.id, set.id);
      replaceCard(card, session, ex.id);
    });

    return row;
  }

  // =====================================================================
  // HISTORY
  // =====================================================================
  function renderHistory() {
    titleEl.textContent = 'History';
    const sessions = DB.getSessions().filter((s) => s.exercises.length);
    const sum = DB.summary();
    const view = el('<div class="view"></div>');

    view.appendChild(el(`
      <div class="stats-row">
        <div class="stat"><span class="stat-n">${sum.sessions}</span><span class="stat-l">Sessions</span></div>
        <div class="stat"><span class="stat-n">${sum.exercises}</span><span class="stat-l">Exercises</span></div>
        <div class="stat"><span class="stat-n">${sum.totalSets}</span><span class="stat-l">Sets</span></div>
        <div class="stat"><span class="stat-n">${formatBig(sum.totalVolume)}</span><span class="stat-l">Volume ${esc(unit())}</span></div>
      </div>`));

    if (!sessions.length) {
      view.appendChild(el(`
        <div class="empty">
          <div class="empty-ico">${ico('history', 26)}</div>
          <div class="empty-t">No sessions yet</div>
          <div class="empty-d">Once you log a workout it will show up here with your totals.</div>
          <a class="btn btn-primary" href="#/log">${ico('plus', 18)}<span>Log a workout</span></a>
        </div>`));
      appEl.appendChild(view);
      return;
    }

    sessions.forEach((s) => {
      const st = DB.sessionStats(s);
      const item = el(`
        <div class="card hist">
          <div class="hist-head">
            <div>
              <div class="hist-date">${esc(prettyDate(s.date))}</div>
              <div class="hist-sub">${st.exercises} exercises · ${st.sets} sets · ${formatBig(st.volume)} ${esc(unit())}</div>
            </div>
            <div class="hist-actions">
              <a class="icon-btn" href="#/log?date=${s.date}" aria-label="Open ${esc(prettyDate(s.date))}">${ico('edit', 18)}</a>
              <button class="icon-btn danger del-session" aria-label="Delete ${esc(prettyDate(s.date))}">${ico('trash', 18)}</button>
            </div>
          </div>
          <div class="hist-body">
            ${s.exercises.map((e) => `
              <div class="hist-ex">
                <span class="hist-ex-name">${esc(e.name)}</span>
                <span class="hist-ex-sets">${e.sets.map((x) => `${trimNum(x.weight)}×${x.reps}`).join(' · ') || '—'}</span>
              </div>`).join('')}
            ${s.notes ? `<div class="hist-notes">${esc(s.notes)}</div>` : ''}
          </div>
        </div>`);
      item.querySelector('.del-session').addEventListener('click', () => {
        if (!confirm(`Delete the workout from ${prettyDate(s.date)}?`)) return;
        DB.deleteSession(s.id);
        item.remove();
        toast('Workout deleted', 'trash');
      });
      view.appendChild(item);
    });

    appEl.appendChild(view);
  }

  // =====================================================================
  // TRENDS
  // =====================================================================
  const METRICS = [
    { key: 'est1RM', label: 'Est. 1RM', title: 'Estimated 1-rep max', v: '--series-1' },
    { key: 'maxWeight', label: 'Top set', title: 'Heaviest set', v: '--series-3' },
    { key: 'volume', label: 'Volume', title: 'Total volume', v: '--series-2' },
  ];

  function renderTrends(query) {
    titleEl.textContent = 'Trends';
    // Only lifts with logged sets can be charted — an exercise added but never
    // performed would otherwise open to an empty chart.
    const names = DB.exerciseNamesWithData();
    const view = el('<div class="view"></div>');

    if (!names.length) {
      view.appendChild(el(`
        <div class="empty">
          <div class="empty-ico">${ico('trend', 26)}</div>
          <div class="empty-t">No trends yet</div>
          <div class="empty-d">Log the same lift a couple of times and your progress charts appear here.</div>
          <a class="btn btn-primary" href="#/log">${ico('plus', 18)}<span>Log a workout</span></a>
        </div>`));
      appEl.appendChild(view);
      return;
    }

    const selected = query.ex && names.includes(query.ex) ? query.ex : names[0];
    const metric = METRICS.some((m) => m.key === query.metric) ? query.metric : 'est1RM';
    const spec = METRICS.find((m) => m.key === metric);
    const hist = DB.exerciseHistory(selected);
    const grid = el('<div class="grid-2"></div>');

    // --- controls ---
    const picker = el(`
      <div class="card span-2">
        <label class="field-label" for="trend-ex">Exercise</label>
        <select id="trend-ex">
          ${names.map((n) => `<option value="${esc(n)}" ${n === selected ? 'selected' : ''}>${esc(n)}</option>`).join('')}
        </select>
        <div class="seg" style="margin-top:10px" role="tablist">
          ${METRICS.map((m) => `<button class="seg-btn ${m.key === metric ? 'active' : ''}" data-metric="${m.key}" role="tab" aria-selected="${m.key === metric}">${m.label}</button>`).join('')}
        </div>
      </div>`);
    grid.appendChild(picker);

    // --- chart ---
    const chartCard = el(`
      <div class="card span-2">
        <div class="card-hd">
          <div class="card-title">${esc(spec.title)} · ${esc(unit())}</div>
          <span class="muted small">${hist.length} session${hist.length === 1 ? '' : 's'}</span>
        </div>
        <div class="chart-plot" id="main-chart"></div>
      </div>`);
    grid.appendChild(chartCard);

    // --- PRs ---
    const pr = DB.personalRecords(selected);
    if (pr) {
      grid.appendChild(el(`
        <div class="card span-2">
          <div class="card-hd"><div class="card-title">${ico('trophy', 15)}<span>Personal records</span></div></div>
          <div class="pr-grid">
            <div class="pr"><span class="pr-n">${trimNum(pr.best1RM.est1RM)}</span><span class="pr-l">Best est. 1RM</span><span class="pr-d">${esc(prettyDate(pr.best1RM.date))}</span></div>
            <div class="pr"><span class="pr-n">${trimNum(pr.maxWeight.maxWeight)}</span><span class="pr-l">Heaviest set</span><span class="pr-d">${esc(prettyDate(pr.maxWeight.date))}</span></div>
            <div class="pr"><span class="pr-n">${formatBig(pr.maxVolume.volume)}</span><span class="pr-l">Most volume</span><span class="pr-d">${esc(prettyDate(pr.maxVolume.date))}</span></div>
            <div class="pr"><span class="pr-n">${pr.totalSessions}</span><span class="pr-l">Sessions</span><span class="pr-d">logged</span></div>
          </div>
        </div>`));

      const recent = hist.slice().reverse().slice(0, 10);
      grid.appendChild(el(`
        <div class="card">
          <div class="card-hd"><div class="card-title">Recent sessions</div></div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Date</th><th>Top</th><th>1RM</th><th>Volume</th><th>Sets</th></tr></thead>
              <tbody>
                ${recent.map((r) => `<tr>
                  <td>${esc(prettyDate(r.date))}</td>
                  <td>${trimNum(r.maxWeight)}</td>
                  <td>${trimNum(r.est1RM)}</td>
                  <td>${formatBig(r.volume)}</td>
                  <td>${r.sets}</td>
                </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>`));
    }

    // --- bodyweight ---
    const bw = DB.getBodyweights();
    if (bw.length > 1) {
      grid.appendChild(el(`
        <div class="card">
          <div class="card-hd"><div class="card-title">Body weight · ${esc(unit())}</div></div>
          <div class="chart-plot" id="bw-chart"></div>
        </div>`));
    }

    view.appendChild(grid);
    appEl.appendChild(view);

    // Charts render after layout so they can measure their real width.
    Charts.render(view.querySelector('#main-chart'), hist.map((r) => ({ date: r.date, value: r[metric] })), {
      color: cssVar(spec.v), unit: unit(), label: spec.title,
    });
    const bwHost = view.querySelector('#bw-chart');
    if (bwHost) {
      Charts.render(bwHost, bw.map((b) => ({ date: b.date, value: b.value })), {
        color: cssVar('--series-4'), unit: unit(), label: 'Body weight',
      });
    }

    picker.querySelector('#trend-ex').addEventListener('change', (e) => {
      location.hash = `#/trends?ex=${encodeURIComponent(e.target.value)}&metric=${metric}`;
    });
    picker.querySelectorAll('.seg-btn').forEach((b) => {
      b.addEventListener('click', () => {
        location.hash = `#/trends?ex=${encodeURIComponent(selected)}&metric=${b.dataset.metric}`;
      });
    });
  }

  // =====================================================================
  // DATA / SETTINGS
  // =====================================================================
  function renderData() {
    titleEl.textContent = 'Data';
    const settings = DB.getSettings();
    const view = el('<div class="view"></div>');
    const theme = currentTheme();
    const rest = Rest.seconds();

    view.appendChild(el(`
      <div class="card">
        <div class="card-hd"><div class="card-title">Appearance</div></div>
        <div class="seg">
          <button class="seg-btn ${theme === 'dark' ? 'active' : ''}" data-theme-set="dark">${ico('moon', 16)} Dark</button>
          <button class="seg-btn ${theme === 'light' ? 'active' : ''}" data-theme-set="light">${ico('sun', 16)} Light</button>
        </div>
      </div>`));

    view.appendChild(el(`
      <div class="card">
        <div class="card-hd"><div class="card-title">Units</div></div>
        <div class="seg">
          <button class="seg-btn ${settings.unit === 'lb' ? 'active' : ''}" data-unit="lb">Pounds (lb)</button>
          <button class="seg-btn ${settings.unit === 'kg' ? 'active' : ''}" data-unit="kg">Kilograms (kg)</button>
        </div>
        <p class="muted small">A display label — your stored numbers aren't converted.</p>
      </div>`));

    view.appendChild(el(`
      <div class="card">
        <div class="card-hd"><div class="card-title">${ico('clock', 15)}<span>Rest timer</span></div></div>
        <div class="seg">
          ${[[0, 'Off'], [60, '60s'], [90, '90s'], [120, '2m'], [180, '3m']]
            .map(([v, l]) => `<button class="seg-btn ${rest === v ? 'active' : ''}" data-rest="${v}">${l}</button>`).join('')}
        </div>
        <p class="muted small">Starts automatically when you check off a set.</p>
      </div>`));

    const bw = DB.getBodyweights();
    const lastBw = bw[bw.length - 1];
    view.appendChild(el(`
      <div class="card">
        <div class="card-hd"><div class="card-title">Body weight</div></div>
        <form id="bw-form" class="bw-form" autocomplete="off">
          <input type="date" id="bw-date" value="${DB.todayISO()}" max="${DB.todayISO()}" aria-label="Date" />
          <input type="number" id="bw-val" inputmode="decimal" step="0.1" placeholder="${lastBw ? trimNum(lastBw.value) : 'weight'}" aria-label="Body weight" />
          <button type="submit" class="btn btn-primary">Save</button>
        </form>
        ${bw.length ? `<p class="muted small">${bw.length} entries · latest ${trimNum(lastBw.value)} ${esc(settings.unit)} on ${esc(prettyDate(lastBw.date))}.</p>` : ''}
      </div>`));

    view.appendChild(el(`
      <div class="card">
        <div class="card-hd"><div class="card-title">Backup &amp; transfer</div></div>
        <p class="muted small">Export a file to back up your log or move it to another device.</p>
        <div class="btn-row" style="margin-top:10px">
          <button class="btn" id="export-btn">${ico('download', 18)}<span>Export</span></button>
          <button class="btn" id="import-btn">${ico('upload', 18)}<span>Import</span></button>
        </div>
        <input type="file" id="import-file" accept="application/json,.json" hidden />
      </div>`));

    view.appendChild(buildSyncCard());

    view.appendChild(el(`
      <div class="card danger">
        <div class="card-hd"><div class="card-title">Danger zone</div></div>
        <button class="btn btn-danger btn-block" id="clear-btn">${ico('trash', 18)}<span>Delete all data</span></button>
      </div>`));

    view.appendChild(el(`<p class="muted small center">Workout Log · works offline · add to your home screen</p>`));

    appEl.appendChild(view);
    wireSyncCard(view);

    view.querySelectorAll('[data-theme-set]').forEach((b) => {
      b.addEventListener('click', () => { applyTheme(b.dataset.themeSet); router(); });
    });
    view.querySelectorAll('[data-unit]').forEach((b) => {
      b.addEventListener('click', () => { DB.setUnit(b.dataset.unit); router(); toast('Units updated', 'settings'); });
    });
    view.querySelectorAll('[data-rest]').forEach((b) => {
      b.addEventListener('click', () => {
        Rest.setSeconds(Number(b.dataset.rest));
        router();
        toast(Number(b.dataset.rest) ? `Rest set to ${b.textContent.trim()}` : 'Rest timer off', 'clock');
      });
    });

    view.querySelector('#bw-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const d = view.querySelector('#bw-date').value;
      const v = view.querySelector('#bw-val').value;
      if (!v) return;
      DB.logBodyweight(d, v);
      toast('Body weight logged', 'check');
      router();
    });

    view.querySelector('#export-btn').addEventListener('click', exportData);
    view.querySelector('#import-btn').addEventListener('click', () => view.querySelector('#import-file').click());
    view.querySelector('#import-file').addEventListener('change', importData);

    view.querySelector('#clear-btn').addEventListener('click', () => {
      if (confirm('Delete ALL workouts and body-weight data? This cannot be undone.') &&
          confirm('Really sure? Consider exporting a backup first.')) {
        DB.clearAll();
        toast('All data deleted', 'trash');
        router();
      }
    });
  }

  // ---------------------------------------------------- cloud sync UI ----
  function buildSyncCard() {
    if (typeof Sync === 'undefined') return el('<div hidden></div>');
    const cfg = Sync.getConfig();
    const st = Sync.getStatus();
    const status = `<div class="sync-status sync-${esc(st.state)}" id="sync-status">${esc(st.message || (Sync.isConfigured() ? 'Ready' : ''))}</div>`;

    if (Sync.isConfigured()) {
      const last = cfg.lastSync ? new Date(cfg.lastSync).toLocaleString() : 'never';
      return el(`
        <div class="card">
          <div class="card-hd"><div class="card-title">${ico('cloud', 15)}<span>Cloud sync</span></div></div>
          <p class="muted small">Connected to a private Gist — your phone and computer stay in step.</p>
          <div class="sync-row">
            <span class="muted small">Gist</span>
            <a class="small" href="https://gist.github.com/${esc(cfg.gistId)}" target="_blank" rel="noopener">${esc(cfg.gistId)}</a>
          </div>
          <label class="sync-toggle">
            <input type="checkbox" id="sync-auto" ${cfg.auto ? 'checked' : ''} />
            <span>Auto-sync on changes &amp; on open</span>
          </label>
          <p class="muted small">Last synced ${esc(last)}</p>
          ${status}
          <div class="btn-row" style="margin-top:6px">
            <button class="btn btn-primary" id="sync-now">${ico('refresh', 18)}<span>Sync now</span></button>
            <button class="btn" id="sync-disconnect">Disconnect</button>
          </div>
        </div>`);
    }

    return el(`
      <div class="card">
        <div class="card-hd"><div class="card-title">${ico('cloud', 15)}<span>Cloud sync</span></div></div>
        <p class="muted small">Sync phone and computer through a private GitHub Gist, so your training data stays out of this public repo. Needs a token with the <code>gist</code> scope.</p>
        <ol class="sync-help muted small">
          <li>Open <a href="https://github.com/settings/tokens/new?scopes=gist&amp;description=Workout%20Log%20sync" target="_blank" rel="noopener">the token page</a> — the scope is pre-checked.</li>
          <li>Generate it, then paste it below.</li>
        </ol>
        <input type="password" id="sync-token" placeholder="ghp_… personal access token" autocomplete="off" aria-label="GitHub token" />
        <div class="btn-row" style="margin-top:10px">
          <button class="btn btn-primary" id="sync-create">Create new sync</button>
          <button class="btn" id="sync-link-existing">Use existing</button>
        </div>
        <div id="sync-existing" class="stack" style="margin-top:10px" hidden>
          <input type="text" id="sync-gistid" placeholder="existing Gist ID" autocomplete="off" aria-label="Gist ID" />
          <button class="btn btn-primary btn-block" id="sync-connect">Connect &amp; merge</button>
        </div>
        ${status}
        <p class="muted small">The token is stored only in this browser and used solely for your gist.</p>
      </div>`);
  }

  function setSyncStatus(view, state, message) {
    const n = view.querySelector('#sync-status');
    if (!n) return;
    n.className = 'sync-status sync-' + state;
    n.textContent = message;
  }

  function wireSyncCard(view) {
    if (typeof Sync === 'undefined') return;

    const auto = view.querySelector('#sync-auto');
    if (auto) auto.addEventListener('change', () => {
      Sync.setConfig({ auto: auto.checked });
      toast(auto.checked ? 'Auto-sync on' : 'Auto-sync off', 'cloud');
    });

    const now = view.querySelector('#sync-now');
    if (now) now.addEventListener('click', async () => {
      setSyncStatus(view, 'working', 'Syncing…');
      try { await Sync.sync({ onChanged: () => router() }); router(); }
      catch (e) { setSyncStatus(view, 'error', e.message); }
    });

    const dis = view.querySelector('#sync-disconnect');
    if (dis) dis.addEventListener('click', () => {
      if (confirm('Disconnect cloud sync on this device? Your data stays here and the gist is untouched.')) {
        Sync.disconnect(); toast('Disconnected', 'cloud'); router();
      }
    });

    const linkExisting = view.querySelector('#sync-link-existing');
    if (linkExisting) linkExisting.addEventListener('click', () => {
      const box = view.querySelector('#sync-existing');
      if (box) box.hidden = !box.hidden;
    });

    async function applyToken() {
      const input = view.querySelector('#sync-token');
      const token = input ? input.value : '';
      if (!token || !token.trim()) { setSyncStatus(view, 'error', 'Paste a token first'); return null; }
      setSyncStatus(view, 'working', 'Checking token…');
      try {
        const login = await Sync.testToken(token.trim());
        Sync.setConfig({ token: token.trim() });
        setSyncStatus(view, 'ok', 'Token OK (' + login + ')');
        return true;
      } catch (e) {
        setSyncStatus(view, 'error', e.message);
        return null;
      }
    }

    const create = view.querySelector('#sync-create');
    if (create) create.addEventListener('click', async () => {
      if (!(await applyToken())) return;
      setSyncStatus(view, 'working', 'Creating gist…');
      try { await Sync.createGist(); toast('Cloud sync enabled', 'cloud'); router(); }
      catch (e) { setSyncStatus(view, 'error', e.message); }
    });

    const connect = view.querySelector('#sync-connect');
    if (connect) connect.addEventListener('click', async () => {
      if (!(await applyToken())) return;
      const g = view.querySelector('#sync-gistid');
      if (!g || !g.value.trim()) { setSyncStatus(view, 'error', 'Enter the Gist ID'); return; }
      Sync.setConfig({ gistId: g.value.trim() });
      setSyncStatus(view, 'working', 'Connecting & merging…');
      try { await Sync.sync({ onChanged: () => {} }); toast('Connected & synced', 'cloud'); router(); }
      catch (e) { setSyncStatus(view, 'error', e.message); }
    });
  }

  function exportData() {
    const blob = new Blob([DB.exportJSON()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `workout-log-${DB.todayISO()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast('Backup exported', 'download');
  }

  function importData(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const mode = confirm('OK = MERGE with current data.\nCancel = REPLACE everything with the file.') ? 'merge' : 'replace';
        DB.importJSON(reader.result, mode);
        toast(`Imported (${mode})`, 'upload');
        router();
      } catch (err) {
        alert('Could not import: ' + err.message);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  }

  // =====================================================================
  // PROGRAM (parsed from the Markdown plan -> data/program.json)
  // =====================================================================
  let PROGRAM = null;

  function allExerciseNames() {
    const fromHistory = DB.exerciseNames();
    const have = new Set(fromHistory);
    const extra = [];
    if (PROGRAM && PROGRAM.exerciseNames) {
      for (const n of PROGRAM.exerciseNames) if (!have.has(n)) { have.add(n); extra.push(n); }
    }
    extra.sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : 1));
    return fromHistory.concat(extra);
  }

  async function loadProgram() {
    try {
      const res = await fetch('data/program.json', { cache: 'force-cache' });
      if (!res.ok) throw new Error('no program');
      PROGRAM = await res.json();
      if (currentRoute().path === '/log') router();
    } catch (e) {
      PROGRAM = null; // still fully usable as a free-form logger
    }
  }

  function openProgramPicker(date) {
    if (!PROGRAM || !PROGRAM.weeks || !PROGRAM.weeks.length) { toast('Program not loaded'); return; }
    const lastWeek = localStorage.getItem('workoutlog.lastWeek');
    let weekIdx = PROGRAM.weeks.findIndex((w) => String(w.week) === lastWeek);
    if (weekIdx < 0) weekIdx = 0;

    const overlay = el('<div class="modal-overlay"></div>');
    const modal = el(`
      <div class="modal" role="dialog" aria-modal="true" aria-label="Load a day from your program">
        <div class="modal-grip"></div>
        <div class="modal-head">
          <h3>Load from program</h3>
          <button class="icon-btn modal-close" aria-label="Close">${ico('close', 19)}</button>
        </div>
        <div>
          <label class="field-label" for="pp-week">Week</label>
          <select id="pp-week"></select>
        </div>
        <div>
          <label class="field-label" for="pp-session">Session</label>
          <select id="pp-session"></select>
        </div>
        <div id="pp-preview" class="pp-preview"></div>
        <button class="btn btn-primary btn-block" id="pp-add">Add to ${esc(prettyDate(date))}</button>
      </div>`);
    overlay.appendChild(modal);
    document.body.appendChild(overlay);

    const weekSel = modal.querySelector('#pp-week');
    const sessSel = modal.querySelector('#pp-session');
    const preview = modal.querySelector('#pp-preview');

    weekSel.innerHTML = PROGRAM.weeks.map((w, i) =>
      `<option value="${i}" ${i === weekIdx ? 'selected' : ''}>Week ${w.week}${w.block ? ' · Block ' + w.block : ''}</option>`).join('');

    function fillSessions() {
      const w = PROGRAM.weeks[Number(weekSel.value)];
      sessSel.innerHTML = w.sessions.map((s, i) => `<option value="${i}">${esc(s.title)}</option>`).join('');
      fillPreview();
    }
    function fillPreview() {
      const w = PROGRAM.weeks[Number(weekSel.value)];
      const s = w.sessions[Number(sessSel.value)];
      preview.innerHTML = s.exercises.map((e) =>
        `<div class="pp-ex"><b>${e.code ? esc(e.code) + ') ' : ''}${esc(e.name)}</b><span>${esc(e.scheme || e.sets + ' sets')}</span></div>`).join('');
    }
    weekSel.addEventListener('change', fillSessions);
    sessSel.addEventListener('change', fillPreview);
    fillSessions();

    function close() { overlay.remove(); document.removeEventListener('keydown', onKey); }
    function onKey(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', onKey);
    modal.querySelector('.modal-close').addEventListener('click', close);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

    modal.querySelector('#pp-add').addEventListener('click', () => {
      const w = PROGRAM.weeks[Number(weekSel.value)];
      const s = w.sessions[Number(sessSel.value)];
      localStorage.setItem('workoutlog.lastWeek', String(w.week));
      const session = DB.getOrCreateSession(date);
      for (const e of s.exercises) {
        DB.addExercise(session.id, e.name, {
          scheme: e.scheme || null, tempo: e.tempo || null, sets: e.sets || null, code: e.code || null,
        });
      }
      close();
      toast(`Added ${s.exercises.length} exercises`, 'check');
      router();
    });
  }

  // ------------------------------------------------- PWA install + SW ----
  let deferredPrompt = null;
  const installBtn = document.getElementById('install-btn');
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    installBtn.hidden = false;
  });
  installBtn.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    installBtn.hidden = true;
  });
  window.addEventListener('appinstalled', () => { installBtn.hidden = true; });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch((err) => console.warn('SW registration failed', err));
    });
  }

  // ------------------------------------------------------------- boot ----
  hydrateIcons();
  paintThemeButton();
  document.getElementById('theme-btn').addEventListener('click', () => {
    applyTheme(currentTheme() === 'dark' ? 'light' : 'dark');
  });

  if (!location.hash) location.hash = '#/log';
  router();
  loadProgram();

  if (typeof Sync !== 'undefined') {
    Sync.onStatus((s) => {
      const n = document.getElementById('sync-status');
      if (n) { n.className = 'sync-status sync-' + s.state; n.textContent = s.message; }
    });
    Sync.init(() => router());
  }
})();
