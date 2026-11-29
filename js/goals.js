/*
 * Daily goals and Shortcake, the strawberry-shortcake mascot whose health depends on them.
 *
 * Rules
 *   - Shortcake has 100 health points (HP), plus a shield of up to 100 extra HP.
 *   - Ticking a goal gives +3 HP right away (unticking the same day takes it back).
 *   - Each goal not done by the end of a day costs -5 HP. Missed days are settled the next time
 *     the app is open (and at midnight while it is open).
 *   - Gains fill health first, then the shield. Losses empty the shield first, then health.
 *   - The fuller the shield, the more powers Shortcake gains: flying, glowing eyes, electric charge,
 *     then godly armour.
 *
 *   - The history calendar can change past days: ticking a goal there gives +3 HP and cancels that
 *     day's -5 miss. Each day's points can also be edited; the difference is kept as that day's
 *     adjustment and applied to Shortcake straight away.
 *
 * Saved separately from portfolios, under localStorage 'hub.goals.v1':
 *   { goals: [{ id, title, createdAt, removedAt? }], log: { 'YYYY-MM-DD': { goalId: hpGained } },
 *     adjust: { 'YYYY-MM-DD': hp }, health, shield, settledThrough: 'YYYY-MM-DD',
 *     history: [{ date, done, missed, change }] }
 * Removed goals are kept (with removedAt) so past days still show them, and their IDs are never reused.
 */
(() => {
  'use strict';
  const KEY = 'hub.goals.v1';
  const MAX = 100;
  const DONE_HP = 3;
  const MISSED_HP = -5;
  const KEEP_DAYS = 371; // how long the daily log is kept (53 weeks)
  const WEEKS_BACK = 52; // how far back the history calendar goes
  const esc = window.Hub.escapeHtml;
  const root = document.getElementById('goals-panel');
  if (!root) return;

  /* ---------- Dates ---------- */
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => iso(new Date());
  const addDays = (s, n) => {
    const [y, m, d] = s.split('-').map(Number);
    return iso(new Date(y, m - 1, d + n));
  };
  const isISO = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

  /* ---------- State ---------- */
  function fresh() {
    const t = today();
    return {
      goals: ['Meditate', 'Workout', 'Lumosity'].map((title, i) => ({ id: 'g' + (i + 1), title, createdAt: t })),
      log: {},
      adjust: {},
      health: MAX,
      shield: 0,
      settledThrough: addDays(t, -1),
      trackedFrom: t,
      history: [],
    };
  }

  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (s && Array.isArray(s.goals)) {
        s.log = s.log && typeof s.log === 'object' ? s.log : {};
        s.adjust = s.adjust && typeof s.adjust === 'object' ? s.adjust : {};
        s.health = clamp(Number(s.health), 0, MAX);
        s.shield = clamp(Number(s.shield), 0, MAX);
        if (!isISO(s.settledThrough)) s.settledThrough = addDays(today(), -1);
        s.history = Array.isArray(s.history) ? s.history : [];
        if (!isISO(s.trackedFrom)) {
          // Saved before the history calendar existed: only the last 30 days of the log were kept,
          // so earlier days can't be shown or edited reliably.
          const created = s.goals.map((g) => g && g.createdAt).filter(isISO).sort()[0] || today();
          const kept = addDays(today(), -30);
          s.trackedFrom = created > kept ? created : kept;
        }
        return s;
      }
    } catch (e) { /* fall through to a fresh start */ }
    return fresh();
  }
  const clamp = (n, lo, hi) => (isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : hi);

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* storage unavailable */ }
  }

  let state = load();

  // Gains fill health, then the shield. Losses come off the shield, then health.
  // Returns the change actually applied (it can be smaller at the limits).
  function applyHP(n) {
    if (n >= 0) {
      const toHealth = Math.min(n, MAX - state.health);
      const toShield = Math.min(n - toHealth, MAX - state.shield);
      state.health += toHealth;
      state.shield += toShield;
      return toHealth + toShield;
    }
    let loss = -n;
    const fromShield = Math.min(loss, state.shield);
    state.shield -= fromShield;
    loss -= fromShield;
    const fromHealth = Math.min(loss, state.health);
    state.health -= fromHealth;
    return -(fromShield + fromHealth);
  }

  /* ---------- Days ---------- */

  // A goal counts on a day from the day it was added until the day it was removed.
  const isActive = (g, d) => (!g.createdAt || g.createdAt <= d) && (!g.removedAt || d < g.removedAt);
  const activeGoals = () => state.goals.filter((g) => !g.removedAt);

  function dayStats(d) {
    const log = state.log[d] || {};
    return {
      done: Object.keys(log).length,
      missed: state.goals.filter((g) => isActive(g, d) && !(g.id in log)).length,
      gained: Object.values(log).reduce((a, b) => a + (Number(b) || 0), 0),
      adjust: Number(state.adjust[d]) || 0,
    };
  }

  // The HP a day has given Shortcake. Misses only count once the day is over.
  function dayTotal(d) {
    const s = dayStats(d);
    return s.gained + s.adjust + (d < today() ? s.missed * MISSED_HP : 0);
  }

  function recordDay(d) {
    const s = dayStats(d);
    const entry = { date: d, done: s.done, missed: s.missed, change: dayTotal(d) };
    const i = state.history.findIndex((h) => h.date === d);
    if (i >= 0) state.history[i] = entry;
    else state.history.push(entry);
    state.history.sort((a, b) => a.date.localeCompare(b.date));
  }

  function prune() {
    const cutoff = addDays(today(), -KEEP_DAYS);
    state.history = state.history.filter((h) => h.date >= cutoff);
    [state.log, state.adjust].forEach((o) => Object.keys(o).forEach((d) => { if (d < cutoff) delete o[d]; }));
  }

  // Apply the -5 HP for each goal missed on every finished day not yet counted.
  function settle() {
    const t = today();
    let total = 0;
    let changed = false;
    for (let d = addDays(state.settledThrough, 1); d < t; d = addDays(d, 1)) {
      const s = dayStats(d);
      const lost = applyHP(s.missed * MISSED_HP);
      total += lost;
      state.history.push({ date: d, done: s.done, missed: s.missed, change: s.gained + s.adjust + lost });
      state.settledThrough = d;
      changed = true;
    }
    if (!changed) return 0;
    prune();
    save();
    return total;
  }

  // Change a day (today or a past day) and apply the difference in its HP to Shortcake.
  function editDay(d, fn) {
    settle(); // count any day that just ended first, so its misses are never applied twice
    const before = dayTotal(d);
    fn();
    const n = applyHP(dayTotal(d) - before);
    if (d < today()) recordDay(d);
    return n;
  }

  // Tick or untick a goal on a day. Returns the HP change applied.
  function setDone(d, id, on) {
    const t = today();
    if (d > t || d < oldestDay()) return 0;
    const log = state.log[d] || (state.log[d] = {});
    if (on === (id in log)) return 0;
    let n;
    if (d === t) {
      // Today: +3 straight away (less at the limits); unticking takes back exactly what was given.
      if (on) { n = applyHP(DONE_HP); log[id] = n; } else { n = applyHP(-(Number(log[id]) || 0)); delete log[id]; }
    } else {
      n = editDay(d, () => { if (on) log[id] = DONE_HP; else delete log[id]; });
    }
    if (!Object.keys(log).length) delete state.log[d];
    return n;
  }

  // Set a day's total points; the difference is kept as that day's adjustment.
  function setPoints(d, value) {
    if (d > today() || d < oldestDay()) return 0;
    return editDay(d, () => {
      const adj = (Number(state.adjust[d]) || 0) + (value - dayTotal(d));
      if (adj) state.adjust[d] = adj;
      else delete state.adjust[d];
    });
  }

  /* ---------- Mascot ---------- */

  // Shortcake is a slice of strawberry shortcake with a birthday candle. Its mood follows health.
  const MOODS = {
    happy: { label: 'Thriving', sponge: '#f7cd7f', line: '#c98d3a', cream: '#fffaf2', berry: '#ff4d6d', cheek: '#ff7fa3', flame: 1.15 },
    okay: { label: 'Doing fine', sponge: '#f2c983', line: '#c48d45', cream: '#fff8ef', berry: '#f5546f', cheek: '#ff9d86', flame: 1 },
    tired: { label: 'A bit tired', sponge: '#e8cb97', line: '#b8955a', cream: '#f8f2e6', berry: '#de6276', cheek: '#e9b98a', flame: 0.7 },
    sick: { label: 'Feeling sick', sponge: '#d9d39c', line: '#9a9a5e', cream: '#eef0da', berry: '#b9606c', cheek: '#c9cf95', flame: 0.45 },
    fainted: { label: 'Fainted. Tick a goal to revive Shortcake!', sponge: '#d8d2c6', line: '#8f8a80', cream: '#ecebe7', berry: '#a3868b', cheek: '#d8d2c6', flame: 0 },
  };
  const moodOf = (hp) => (hp <= 0 ? 'fainted' : hp < 25 ? 'sick' : hp < 50 ? 'tired' : hp < 80 ? 'okay' : 'happy');

  // Shield powers, unlocked as the shield fills (each one keeps the ones before it).
  const TIERS = [
    { at: 100, name: 'Godly', note: 'Godly armour and cloak' },
    { at: 75, name: 'Electric', note: 'Electric charge' },
    { at: 50, name: 'Glowing eyes', note: 'Glowing eyes' },
    { at: 25, name: 'Flying', note: 'Wings: Shortcake flies' },
    { at: 1, name: 'Shielded', note: 'Shield bubble' },
  ];
  const tierOf = (shield) => TIERS.find((t) => shield >= t.at) || null;

  const r1 = (n) => Math.round(n * 10) / 10;

  function mascotSvg(hp, shield) {
    const mood = moodOf(hp);
    const c = MOODS[mood];
    const droop = mood === 'sick' || mood === 'fainted';
    const flying = shield >= 25;
    const glowing = shield >= 50;
    const electric = shield >= 75;
    const godly = shield >= 100;
    const ink = '#3b2a26';
    const eye = glowing ? '#22d8ff' : ink;
    const gold = '#f2b81c';

    // Face, on the bottom sponge layer
    const eyes = {
      happy: `<path d="M82 149 Q90 138 98 149 M122 149 Q130 138 138 149" fill="none" stroke="${eye}" stroke-width="4.5" stroke-linecap="round"/>`,
      okay: `<circle cx="90" cy="147" r="6.5" fill="${eye}"/><circle cx="130" cy="147" r="6.5" fill="${eye}"/>
             <circle cx="88" cy="144.5" r="2.2" fill="#fff"/><circle cx="128" cy="144.5" r="2.2" fill="#fff"/>`,
      tired: `<ellipse cx="90" cy="150" rx="6" ry="3.5" fill="${eye}"/><ellipse cx="130" cy="150" rx="6" ry="3.5" fill="${eye}"/>
              <path d="M82 145 H98 M122 145 H138" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>`,
      sick: `<circle cx="90" cy="149" r="4.5" fill="${eye}"/><circle cx="130" cy="149" r="4.5" fill="${eye}"/>
             <path d="M81 138 L97 142 M139 138 L123 142" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>`,
      fainted: `<path d="M84 142 L96 154 M96 142 L84 154 M124 142 L136 154 M136 142 L124 154" stroke="${eye}" stroke-width="4" stroke-linecap="round"/>`,
    }[mood];
    const mouth = {
      happy: `<path d="M99 160 Q110 176 121 160 Z" fill="${ink}"/><path d="M104 167 Q110 172 116 167 Q110 164 104 167Z" fill="#ff8aa8"/>`,
      okay: `<path d="M101 162 Q110 170 119 162" fill="none" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>`,
      tired: `<path d="M103 166 H117" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>`,
      sick: `<path d="M98 167 q4 -5 8 0 q4 5 8 0 q4 -5 8 0" fill="none" stroke="${ink}" stroke-width="3.5" stroke-linecap="round"/>`,
      fainted: `<ellipse cx="110" cy="166" rx="4.5" ry="5.5" fill="none" stroke="${ink}" stroke-width="3.5"/>`,
    }[mood];
    const cheeks = mood === 'happy' || mood === 'okay'
      ? `<ellipse cx="72" cy="160" rx="9" ry="5" fill="${c.cheek}" opacity=".55"/><ellipse cx="148" cy="160" rx="9" ry="5" fill="${c.cheek}" opacity=".55"/>`
      : '';
    const eyeGlow = glowing
      ? '<g class="m-eyeglow"><circle cx="90" cy="147" r="15" fill="url(#m-glow)"/><circle cx="130" cy="147" r="15" fill="url(#m-glow)"/></g>'
      : '';
    const sweat = mood === 'sick'
      ? '<path class="m-sweat" d="M164 112 C157 123 157 130 164 130 C171 130 171 123 164 112Z" fill="#9fd3f2" stroke="#6bb2dd" stroke-width="1.5"/>'
      : '';

    // Cake: a cylinder seen from the front; the layers are clipped to it.
    const bodyPath = 'M46 96 V168 A64 14 0 0 0 174 168 V96 Z';
    const slices = [62, 86, 110, 134, 158].map((x) =>
      `<ellipse cx="${x}" cy="130" rx="8" ry="5" fill="${c.berry}"/><ellipse cx="${x}" cy="130" rx="4" ry="2.4" fill="#ffc2cf" opacity=".8"/>`).join('');
    // Frosting drips down the front; they run longer when Shortcake is unwell.
    let drips = 'M46 94 V106';
    for (let i = 0; i < 8; i++) {
      const x = 46 + i * 16;
      const depth = (i % 2 ? 9 : 6) + (droop ? 6 : 0);
      drips += ` Q${x + 8} ${106 + depth * 2} ${x + 16} 106`;
    }
    drips += ' V94 Z';

    const berryTop = `<g class="m-berry" transform="rotate(${droop ? 28 : -8} 84 92)">
        <path d="M84 96 C71 88 70 75 76 70 C80 67 88 67 92 70 C98 75 97 88 84 96Z" fill="${c.berry}" stroke="${c.line}" stroke-opacity=".4" stroke-width="1.5"/>
        <g fill="#ffe08a">${[[80, 77], [88, 77], [84, 83], [79, 86], [89, 85], [84, 90]].map(([x, y]) =>
          `<ellipse cx="${x}" cy="${y}" rx="1.1" ry="1.7"/>`).join('')}</g>
        <path d="M74 71 L80 68 L84 62 L88 68 L94 71 L87 72 L84 75 L81 72Z" fill="${droop ? '#9c9a5c' : '#4fb56b'}"/>
      </g>`;

    // Candle: the flame is bright when Shortcake is healthy, shrinks when unwell and goes out when it faints.
    const f = c.flame;
    const flameColor = mood === 'sick' ? '#8fb7ff' : '#ffaa3b';
    const flame = f
      ? `<g transform="translate(128 48) scale(${f}) translate(-128 -48)"><g class="m-flame">
          <circle cx="128" cy="36" r="20" fill="url(#m-flame-glow)"/>
          <path d="M128 18 C137 29 139 38 128 48 C117 38 119 29 128 18Z" fill="${flameColor}"/>
          <path d="M128 28 C132.5 34 133.5 40 128 45 C122.5 40 123.5 34 128 28Z" fill="#fff3ad"/>
        </g></g>`
      : '<path class="m-smoke" d="M128 46 c-6 -6 6 -10 0 -16 c-6 -6 6 -10 0 -16" fill="none" stroke="#a7a3a0" stroke-width="3" stroke-linecap="round"/>';
    const candle = `<g class="m-candle">
        <rect x="122" y="54" width="12" height="40" rx="3" fill="url(#m-stripes)" stroke="#d9789f" stroke-width="1.5"/>
        <path d="M128 54 V47" stroke="${ink}" stroke-width="2" stroke-linecap="round"/>
        ${flame}
      </g>`;

    // Shield powers
    const bubble = shield > 0
      ? `<circle class="m-bubble" cx="110" cy="116" r="98" fill="url(#m-bubble-fill)" stroke="#7aa7ff" stroke-width="2" opacity="${r1(0.2 + 0.45 * shield / MAX)}"/>`
      : '';
    const wingPath = 'M52 112 C40 92 20 82 4 86 C8 94 13 98 19 100 C10 104 8 111 10 116 C18 117 24 117 29 115 C24 121 24 128 28 133 C37 130 46 124 52 120 Z';
    const wings = flying
      ? `<g class="m-wings">
          <path class="m-wing" d="${wingPath}" fill="#fff" stroke="#a9c6f5" stroke-width="2.5" stroke-linejoin="round"/>
          <g transform="matrix(-1 0 0 1 220 0)"><path class="m-wing m-wing-r" d="${wingPath}" fill="#fff" stroke="#a9c6f5" stroke-width="2.5" stroke-linejoin="round"/></g>
        </g>`
      : '';
    const bolt = (d, cls) => `<g class="m-bolt ${cls}"><path d="${d}" fill="none" stroke="#7df9ff" stroke-width="7" stroke-linejoin="round" stroke-linecap="round" opacity=".45"/>
        <path d="${d}" fill="none" stroke="#fff27a" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/></g>`;
    const bolts = electric
      ? bolt('M20 150 L32 140 L26 134 L40 120', 'b1') + bolt('M200 150 L188 140 L194 134 L180 120', 'b2') +
        bolt('M42 46 L52 56 L46 60 L60 70', 'b3') + bolt('M186 52 L176 60 L182 64 L168 74', 'b4')
      : '';
    const aura = godly
      ? `<g class="m-aura">${Array.from({ length: 12 }, (_, i) => {
          const a = (d) => (i * 30 + d) * Math.PI / 180;
          return `<path d="M110 116 L${r1(110 + 108 * Math.cos(a(-4)))} ${r1(116 + 108 * Math.sin(a(-4)))} L${r1(110 + 108 * Math.cos(a(4)))} ${r1(116 + 108 * Math.sin(a(4)))}Z" fill="#ffd34d" opacity=".3"/>`;
        }).join('')}</g>`
      : '';
    const cloak = godly
      ? `<path class="m-cloak" d="M54 98 C34 136 28 170 20 198 Q110 210 200 198 C192 170 186 136 166 98 Z" fill="#5b2a86" stroke="${gold}" stroke-width="3"/>`
      : '';
    const armour = godly
      ? `<g class="m-armour">
          <rect x="40" y="168" width="140" height="10" fill="${gold}" clip-path="url(#m-cake-clip)"/>
          <path d="M110 166 L116 173 L110 180 L104 173Z" fill="#e8344e" stroke="#9e1c30" stroke-width="1"/>
          <path d="M34 112 C34 96 50 90 62 100 L58 114 Z" fill="${gold}" stroke="#b88200" stroke-width="2"/>
          <path d="M186 112 C186 96 170 90 158 100 L162 114 Z" fill="${gold}" stroke="#b88200" stroke-width="2"/>
          <ellipse cx="110" cy="96" rx="64" ry="14" fill="none" stroke="${gold}" stroke-width="4"/>
          <path d="M110 104 L115 110 L110 116 L105 110Z" fill="#3fb7ff" stroke="#1f6fa8" stroke-width="1"/>
        </g>`
      : '';

    return `<svg class="mascot-svg" viewBox="0 0 220 210" role="img" aria-label="Shortcake the strawberry shortcake, ${esc(c.label.toLowerCase())}">
      <defs>
        <radialGradient id="m-bubble-fill" cx="40%" cy="35%" r="70%">
          <stop offset="0" stop-color="#ffffff" stop-opacity=".7"/>
          <stop offset=".6" stop-color="#bcd4ff" stop-opacity=".25"/>
          <stop offset="1" stop-color="#7aa7ff" stop-opacity=".35"/>
        </radialGradient>
        <radialGradient id="m-flame-glow"><stop offset="0" stop-color="#ffd76a" stop-opacity=".55"/><stop offset="1" stop-color="#ffd76a" stop-opacity="0"/></radialGradient>
        <radialGradient id="m-glow"><stop offset="0" stop-color="#7df4ff" stop-opacity=".9"/><stop offset="1" stop-color="#22d8ff" stop-opacity="0"/></radialGradient>
        <pattern id="m-stripes" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
          <rect width="9" height="9" fill="#ff9ec4"/><rect width="4.5" height="9" fill="#fff"/>
        </pattern>
        <clipPath id="m-cake-clip"><path d="${bodyPath}"/></clipPath>
      </defs>
      ${aura}
      <ellipse cx="110" cy="198" rx="${flying ? 38 : 56}" ry="${flying ? 5 : 7}" fill="#000" opacity="${flying ? 0.07 : 0.1}"/>
      <g class="m-fly${flying ? ' is-flying' : ''}">
        ${cloak}${wings}
        <g class="m-body">
          ${candle}
          <g clip-path="url(#m-cake-clip)">
            <rect x="40" y="90" width="140" height="100" fill="${c.sponge}"/>
            <rect x="40" y="124" width="140" height="12" fill="${c.cream}"/>
            ${slices}
            <rect x="40" y="136" width="140" height="2" fill="${c.line}" opacity=".18"/>
            <ellipse cx="74" cy="176" rx="3" ry="1.6" fill="${c.line}" opacity=".25"/>
            <ellipse cx="152" cy="140" rx="2.5" ry="1.4" fill="${c.line}" opacity=".25"/>
          </g>
          <path d="${bodyPath}" fill="none" stroke="${godly ? gold : c.line}" stroke-width="${godly ? 3.5 : 2.5}"/>
          <path d="${drips}" fill="${c.cream}" stroke="${c.line}" stroke-opacity=".35" stroke-width="1.5"/>
          <ellipse cx="110" cy="96" rx="64" ry="14" fill="${c.cream}" stroke="${c.line}" stroke-opacity=".45" stroke-width="2"/>
          ${berryTop}
          ${eyeGlow}${eyes}${mouth}${cheeks}${sweat}
          ${armour}
        </g>
      </g>
      ${bolts}${bubble}
    </svg>`;
  }

  /* ---------- Render ---------- */

  let confirmRemove = null; // goal id waiting for a second press
  let lastDelta = null; // { n } shown as a floating number after a change

  function goalsHtml() {
    const t = today();
    const doneToday = state.log[t] || {};
    const goals = activeGoals();
    const done = goals.filter((g) => g.id in doneToday).length;
    const date = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
    const items = goals.map((g) => {
      const isDone = g.id in doneToday;
      const confirming = confirmRemove === g.id;
      return `<li class="goal${isDone ? ' is-done' : ''}">
        <label class="goal-label">
          <input type="checkbox" class="check" data-goal="${esc(g.id)}" data-key="goal-${esc(g.id)}"${isDone ? ' checked' : ''}>
          <span class="goal-title">${esc(g.title)}</span>
        </label>
        <span class="goal-hp" aria-hidden="true">${isDone ? `+${doneToday[g.id]} HP` : `+${DONE_HP}`}</span>
        <button class="goal-remove${confirming ? ' is-confirm' : ''}" type="button" data-remove-goal="${esc(g.id)}"
          data-key="goal-rm-${esc(g.id)}" aria-label="${confirming ? 'Confirm remove' : 'Remove'} ${esc(g.title)}">${confirming ? 'Remove?' : '×'}</button>
      </li>`;
    }).join('');
    return `<section class="goals-card" aria-labelledby="goals-title">
      <div class="goals-head">
        <div>
          <h2 id="goals-title">Daily goals</h2>
          <p class="goals-date">${esc(date)}</p>
        </div>
        <div class="goals-head-side">
          <span class="goals-count${goals.length && done === goals.length ? ' is-all' : ''}">${done}/${goals.length}</span>
          <button class="icon-btn goals-cal-btn" type="button" data-open-cal data-key="goal-cal"
            aria-label="Goal history: see and edit past days" title="Goal history">${CAL_ICON}</button>
        </div>
      </div>
      ${goals.length ? `<ul class="goals-list">${items}</ul>` : '<p class="muted goals-empty">No goals yet. Add one below.</p>'}
      <form class="goal-add" id="goal-add" autocomplete="off">
        <input class="text-input" name="title" maxlength="40" placeholder="Add a daily goal…" aria-label="New daily goal" data-key="goal-new" required>
        <button class="btn btn-small" type="submit" data-key="goal-add">Add</button>
      </form>
    </section>`;
  }

  function barColor(hp) {
    return hp >= 60 ? 'var(--hp-good)' : hp >= 30 ? 'var(--hp-mid)' : 'var(--hp-low)';
  }

  function mascotHtml() {
    const { health, shield } = state;
    const mood = moodOf(health);
    const tier = tierOf(shield);
    const next = TIERS.slice().reverse().find((t) => shield < t.at);
    const last = state.history[state.history.length - 1];
    const yesterday = last && last.date === addDays(today(), -1) ? last : null;
    return `<section class="mascot-card" aria-labelledby="mascot-name">
      <div class="mascot-figure mood-${mood}${shield >= 100 ? ' is-godly' : ''}" id="mascot-figure">
        ${mascotSvg(health, shield)}
        <span class="hp-float" id="hp-float" aria-hidden="true"></span>
      </div>
      <div class="mascot-title">
        <h2 id="mascot-name">Shortcake</h2>
        ${tier ? `<span class="tier-badge" title="${esc(tier.note)}">${esc(tier.name)}</span>` : ''}
      </div>
      <p class="mascot-mood">${esc(MOODS[mood].label)}</p>

      <div class="hp-row">
        <span class="hp-label">Health</span>
        <span class="hp-num">${health}/${MAX}</span>
      </div>
      <div class="hp-bar" role="progressbar" aria-label="Shortcake's health" aria-valuemin="0" aria-valuemax="${MAX}" aria-valuenow="${health}">
        <span style="width:${health}%;background:${barColor(health)}"></span>
      </div>
      <div class="hp-row">
        <span class="hp-label">Shield</span>
        <span class="hp-num">${shield}/${MAX}</span>
      </div>
      <div class="hp-bar shield-bar" role="progressbar" aria-label="Shortcake's shield" aria-valuemin="0" aria-valuemax="${MAX}" aria-valuenow="${shield}">
        <span style="width:${shield}%"></span>
        ${[25, 50, 75].map((m) => `<i style="left:${m}%"></i>`).join('')}
      </div>
      <p class="shield-next">${next
        ? (health < MAX ? `Fill health to start a shield.` : `${next.at - shield} HP to unlock: ${esc(next.note)}.`)
        : 'Every upgrade unlocked!'}</p>

      ${yesterday ? `<p class="mascot-yesterday">Yesterday: ${yesterday.done} done, ${yesterday.missed} missed
        (<span class="${yesterday.change >= 0 ? 'up' : 'down'}">${yesterday.change >= 0 ? '+' : '−'}${Math.abs(yesterday.change)} HP</span>)</p>` : ''}
      <p class="mascot-rules">+${DONE_HP} HP for each goal done · −${-MISSED_HP} HP for each goal missed at the end of the day</p>

      <div class="hp-test" role="group" aria-label="Test Shortcake's health">
        <span>Test</span>
        <button class="btn btn-small" type="button" data-hp="-5" data-key="hp-minus">−5 HP</button>
        <button class="btn btn-small" type="button" data-hp="5" data-key="hp-plus">+5 HP</button>
      </div>
      <p class="visually-hidden" aria-live="polite" id="mascot-status"></p>
    </section>`;
  }

  function render() {
    const active = document.activeElement;
    const key = active && root.contains(active) ? active.getAttribute('data-key') : null;
    const draft = root.querySelector('[data-key="goal-new"]');
    const draftValue = draft ? draft.value : '';
    root.innerHTML = goalsHtml() + mascotHtml();
    if (draftValue) root.querySelector('[data-key="goal-new"]').value = draftValue;
    if (key) {
      const el = root.querySelector(`[data-key="${CSS.escape(key)}"]`);
      if (el) el.focus();
    }
    if (lastDelta) {
      showDelta(lastDelta.n);
      lastDelta = null;
    }
  }

  function showDelta(n) {
    const fig = root.querySelector('#mascot-figure');
    const float = root.querySelector('#hp-float');
    fig.classList.add(n > 0 ? 'is-gain' : n < 0 ? 'is-hurt' : 'is-max');
    float.textContent = n === 0 ? 'Max!' : `${n > 0 ? '+' : '−'}${Math.abs(n)} HP`;
    float.className = 'hp-float show ' + (n >= 0 ? 'up' : 'down');
    setTimeout(() => float.classList.remove('show'), 1300); // also when animations are turned off
    root.querySelector('#mascot-status').textContent =
      `${float.textContent}. Shortcake has ${state.health} health${state.shield ? ` and ${state.shield} shield` : ''}.`;
  }

  /* ---------- History calendar ---------- */

  const CAL_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>';
  const CLOSE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
  let cal = null;
  let weekOffset = 0; // 0 = the 7 days ending today, 1 = the 7 days before that, and so on

  const parseISO = (s) => {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d);
  };
  const fmtDay = (d, opts) => parseISO(d).toLocaleDateString(undefined, opts);
  const longDay = (d) => fmtDay(d, { weekday: 'long', month: 'short', day: 'numeric' });
  const fmtHP = (n) => (n === 0 ? 'Shortcake’s HP is unchanged' : `${n > 0 ? '+' : '−'}${Math.abs(n)} HP`);
  // The earliest day the calendar can change: a year back, and never before goals were tracked.
  const oldestDay = () => {
    const yearBack = addDays(today(), -(7 * WEEKS_BACK + 6));
    return state.trackedFrom > yearBack ? state.trackedFrom : yearBack;
  };
  const canGoBack = () => weekOffset < WEEKS_BACK && weekDays()[0] > oldestDay();

  function weekDays() {
    const end = addDays(today(), -7 * weekOffset);
    return Array.from({ length: 7 }, (_, i) => addDays(end, i - 6));
  }

  function weekRange(days) {
    return `${fmtDay(days[0], { month: 'short', day: 'numeric' })} – ${fmtDay(days[6], { month: 'short', day: 'numeric', year: 'numeric' })}`;
  }

  // Goals to show for these days: any goal that counted, or was ticked, on one of them.
  function calRows(days) {
    const ticked = (id, d) => !!(state.log[d] && id in state.log[d]);
    const rows = state.goals
      .filter((g) => days.some((d) => isActive(g, d) || ticked(g.id, d)))
      .map((g) => ({ id: g.id, title: g.title, removed: !!g.removedAt, g }));
    // Entries left by goals deleted before removed goals were kept.
    const known = new Set(state.goals.map((g) => g.id));
    const orphans = new Set();
    days.forEach((d) => Object.keys(state.log[d] || {}).forEach((id) => { if (!known.has(id)) orphans.add(id); }));
    return rows.concat([...orphans].map((id) => ({ id, title: 'Removed goal', removed: true, g: null })));
  }

  function calHtml() {
    const t = today();
    const days = weekDays();
    const min = oldestDay();
    const range = weekRange(days);
    const rows = calRows(days);

    const head = days.map((d) => `<th scope="col"${d === t ? ' class="is-today"' : ''}>
        <span class="gcal-wd">${d === t ? 'Today' : fmtDay(d, { weekday: 'short' })}</span>
        <span class="gcal-dn">${parseISO(d).getDate()}</span></th>`).join('');

    const body = rows.map((r) => `<tr${r.removed ? ' class="is-removed"' : ''}>
        <th scope="row"><span class="gcal-goal">${esc(r.title)}</span>${r.removed ? '<span class="gcal-tag">Removed</span>' : ''}</th>
        ${days.map((d) => {
          const done = !!(state.log[d] && r.id in state.log[d]);
          const counts = r.g ? isActive(r.g, d) : false;
          // Goals deleted in older versions can be unticked but not ticked again.
          const locked = d < min || (!r.g && !done);
          const note = d < min ? 'Before your goal history starts.'
            : !counts && !done
              ? (r.g && r.g.createdAt > d ? 'Not added yet on this day. Tick it to count it as done.' : 'Not a goal on this day.')
              : '';
          const cls = [d === t ? 'is-today' : '', note ? 'is-off' : ''].filter(Boolean).join(' ');
          return `<td${cls ? ` class="${cls}"` : ''}${note ? ` title="${esc(note)}"` : ''}>
            <input type="checkbox" class="check" data-cal-day="${d}" data-cal-goal="${esc(r.id)}" data-key="cal-${esc(r.id)}-${d}"
              aria-label="${esc(r.title)}, ${esc(longDay(d))}"${done ? ' checked' : ''}${locked ? ' disabled' : ''}></td>`;
        }).join('')}
      </tr>`).join('');

    const points = days.map((d) => {
      if (d < min) {
        return `<td title="Before your goal history starts."><input class="gcal-points" type="text" value="–" disabled
          aria-label="HP for ${esc(longDay(d))}: before your goal history starts"></td>`;
      }
      const v = dayTotal(d);
      return `<td${d === t ? ' class="is-today"' : ''}>
        <input class="gcal-points${v > 0 ? ' up' : v < 0 ? ' down' : ''}" type="number" step="1" min="-999" max="999"
          inputmode="numeric" value="${v}" data-points="${d}" data-key="pts-${d}"
          aria-label="HP for ${esc(longDay(d))}"></td>`;
    }).join('');

    return `<div class="gcal-top">
        <h2 id="gcal-title">Goal history</h2>
        <button class="icon-btn" type="button" data-cal-close data-key="cal-close" aria-label="Close">${CLOSE_ICON}</button>
      </div>
      <div class="gcal-nav">
        <button class="btn btn-small" type="button" data-week="prev" data-key="cal-prev"${canGoBack() ? '' : ' disabled'}>‹ Previous week</button>
        <span class="gcal-range">${range}</span>
        <button class="btn btn-small" type="button" data-week="next" data-key="cal-next"${weekOffset === 0 ? ' disabled' : ''}>Next week ›</button>
      </div>
      ${rows.length ? `<div class="gcal-scroll">
        <table class="gcal-table">
          <caption class="visually-hidden">Goals done each day, ${range}</caption>
          <thead><tr><td></td>${head}</tr></thead>
          <tbody>${body}</tbody>
          <tfoot><tr><th scope="row">Points <span class="gcal-unit">HP</span></th>${points}</tr></tfoot>
        </table>
      </div>` : '<p class="muted gcal-empty">No goals in this week.</p>'}
      <p class="gcal-note">Tick a past day to count a goal as done: +${DONE_HP} HP, and that day’s −${-MISSED_HP} miss is cancelled.
        Change a day’s points to give a bonus or penalty. Today’s misses are counted at the end of the day.</p>`;
  }

  function renderCal() {
    if (!cal || !cal.open) return;
    const body = cal.querySelector('#gcal-body');
    const active = document.activeElement;
    const key = active && body.contains(active) ? active.getAttribute('data-key') : null;
    const oldScroll = body.querySelector('.gcal-scroll');
    const scrollLeft = oldScroll ? oldScroll.scrollLeft : 0;
    body.innerHTML = calHtml();
    const sc = body.querySelector('.gcal-scroll');
    if (sc) sc.scrollLeft = scrollLeft;
    if (!key) return;
    let el = body.querySelector(`[data-key="${CSS.escape(key)}"]`);
    // A week button that just became disabled can't keep focus: move to the other one.
    if (!el || el.disabled) el = body.querySelector('[data-week]:not(:disabled)') || body.querySelector('[data-cal-close]');
    el.focus();
  }

  function buildCal() {
    cal = document.createElement('dialog');
    cal.className = 'modal gcal-dialog';
    cal.id = 'goals-cal';
    cal.setAttribute('aria-labelledby', 'gcal-title');
    cal.innerHTML = '<div class="gcal" id="gcal-body"></div><p class="visually-hidden" aria-live="polite" id="gcal-status"></p>';
    document.body.appendChild(cal);
    const announce = (msg) => { cal.querySelector('#gcal-status').textContent = msg; };

    cal.addEventListener('click', (e) => {
      if (e.target.closest('[data-cal-close]')) { cal.close(); return; }
      const nav = e.target.closest('[data-week]');
      if (!nav) return;
      if (nav.dataset.week === 'prev' && !canGoBack()) return;
      weekOffset = Math.max(0, weekOffset + (nav.dataset.week === 'prev' ? 1 : -1));
      renderCal();
      announce(`Showing ${weekRange(weekDays())}`);
    });

    cal.addEventListener('change', (e) => {
      const el = e.target;
      if (el.dataset.calDay) {
        const d = el.dataset.calDay;
        const id = el.dataset.calGoal;
        const g = state.goals.find((x) => x.id === id);
        const n = setDone(d, id, el.checked);
        lastDelta = { n };
        save();
        render();
        renderCal();
        announce(`${g ? g.title : 'Goal'} ${el.checked ? 'done' : 'not done'} on ${longDay(d)}. ${fmtHP(n)}.`);
      } else if (el.dataset.points) {
        const d = el.dataset.points;
        const v = Math.round(Number(el.value));
        if (el.value.trim() === '' || !Number.isFinite(v)) { el.value = dayTotal(d); return; }
        const n = setPoints(d, Math.max(-999, Math.min(999, v)));
        lastDelta = { n };
        save();
        render();
        // After Tab has moved focus on, so the re-render doesn't pull focus back into this field.
        setTimeout(renderCal, 0);
        announce(`Points for ${longDay(d)} set to ${dayTotal(d)}. ${fmtHP(n)}.`);
      }
    });

    let downOnBackdrop = false;
    cal.addEventListener('pointerdown', (e) => { downOnBackdrop = e.target === cal; });
    cal.addEventListener('click', (e) => {
      if (downOnBackdrop && e.target === cal) cal.close();
      downOnBackdrop = false;
    });
    cal.addEventListener('close', () => {
      const btn = root.querySelector('[data-key="goal-cal"]');
      if (btn) btn.focus();
    });
  }

  function openCal() {
    if (!cal) buildCal();
    weekOffset = 0;
    cal.querySelector('#gcal-status').textContent = '';
    cal.showModal();
    renderCal();
    cal.querySelector('[data-cal-close]').focus();
  }

  function change(n) {
    lastDelta = { n };
    save();
    render();
    renderCal();
  }

  /* ---------- Events ---------- */

  root.addEventListener('change', (e) => {
    const id = e.target.dataset.goal;
    if (!id) return;
    change(setDone(today(), id, e.target.checked));
  });

  root.addEventListener('click', (e) => {
    const hp = e.target.closest('[data-hp]');
    if (hp) { change(applyHP(Number(hp.dataset.hp))); return; }

    if (e.target.closest('[data-open-cal]')) { confirmRemove = null; openCal(); return; }

    const rm = e.target.closest('[data-remove-goal]');
    if (rm) {
      const id = rm.dataset.removeGoal;
      if (confirmRemove !== id) { confirmRemove = id; render(); return; }
      confirmRemove = null;
      // Kept with a removal date so past days still show it. HP already earned today is kept.
      const g = state.goals.find((x) => x.id === id);
      if (g) g.removedAt = today();
      save();
      render();
      renderCal();
      const next = root.querySelector('.goals-list .check') || root.querySelector('[data-key="goal-new"]');
      next.focus();
      return;
    }
    if (confirmRemove) { confirmRemove = null; render(); }
  });

  root.addEventListener('submit', (e) => {
    if (e.target.id !== 'goal-add') return;
    e.preventDefault();
    const input = e.target.title;
    const title = input.value.trim();
    if (!title) { input.value = ''; input.reportValidity(); return; }
    // Never reuse an ID: removed goals and old log entries may still refer to it.
    const ids = state.goals.map((g) => g.id).concat(...Object.values(state.log).map((l) => Object.keys(l)));
    const n = ids.reduce((m, id) => Math.max(m, Number(String(id).slice(1)) || 0), 0) + 1;
    state.goals.push({ id: 'g' + n, title, createdAt: today() });
    input.value = '';
    save();
    render();
    renderCal();
  });

  root.addEventListener('animationend', (e) => {
    if (e.target.id === 'mascot-figure') e.target.classList.remove('is-gain', 'is-hurt', 'is-max');
    if (e.target.id === 'hp-float') e.target.classList.remove('show');
  });

  // Other tabs, the Back button, and midnight.
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) { state = load(); render(); renderCal(); }
  });
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) { state = load(); tick(); }
  });
  let day = today();
  function tick() {
    const lost = settle();
    if (lost) lastDelta = { n: lost };
    day = today();
    render();
    renderCal();
  }
  setInterval(() => { if (today() !== day) tick(); }, 60 * 1000);

  tick();
  try { if (!localStorage.getItem(KEY)) save(); } catch (e) { /* storage unavailable */ }

  window.Goals = { state: () => state, settle, applyHP, setDone, setPoints, dayTotal, mascotSvg, render, KEY }; // for testing
})();
