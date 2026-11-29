/*
 * Home page: the work-in-progress banner, plus a Kanban board and Gantt chart of every project
 * in every portfolio.
 *
 * Changes are saved through PM.data, loaded for one portfolio at a time with that portfolio's own
 * settings, so the same rules apply as on the portfolio's page (automatic actions, IDs, dates).
 */
(() => {
  'use strict';
  const Hub = window.Hub;
  const W = Hub.wip;
  const data = PM.data;
  const D = data.dates;
  const esc = Hub.escapeHtml;

  /* ---------- Portfolio settings ---------- */

  // Each portfolio's columns and automatic actions come from projects-config.js (Finance: finance-config.js).
  const cfgFor = (id) => Hub.projectSettings(id);
  const STAGE_KEYS = Hub.STANDARD_STATUSES.map((s) => s.key); // colours for the columns

  const safeColor = (c) => (/^#[0-9a-f]{3,8}$/i.test(c || '') ? c : '#727a8c');

  // Load one portfolio into PM.data, run a change, then refresh the whole home page.
  function edit(pfId, fn) {
    if (!data.init([pfId], cfgFor(pfId))) return undefined;
    const result = fn(data);
    window.dispatchEvent(new Event('hub:changed'));
    return result;
  }

  /* ---------- Read-only view of every project ---------- */

  let portfolios = [];

  function load() {
    portfolios = Hub.load();
    portfolios.forEach((pf) => {
      pf.projects = Array.isArray(pf.projects) ? pf.projects : [];
      pf.projects.forEach((p) => {
        p.actions = Array.isArray(p.actions) ? p.actions.filter((a) => a && D.isISO(a.start) && D.isISO(a.end)) : [];
        p.name = p.name || p.id;
      });
    });
  }

  function stageOf(pf, p) {
    const i = cfgFor(pf.id).statuses.findIndex((s) => s.key === p.status);
    return i < 0 ? 0 : i;
  }
  const isComplete = (it) => it.stage === cfgFor(it.pf.id).statuses.length - 1;
  const statusLabel = (it) => cfgFor(it.pf.id).statuses[it.stage].label;

  function items() {
    const out = [];
    portfolios.forEach((pf, order) => pf.projects.forEach((p) => out.push({ pf, p, order, stage: stageOf(pf, p) })));
    return out;
  }

  const find = (pfId, id) => items().find((it) => it.pf.id === pfId && it.p.id === id) || null;

  function projectHref(pf, p) {
    const page = Hub.pageFor(pf);
    return page + (page.includes('?') ? '&' : '?') + 'open=' + encodeURIComponent(p.id);
  }

  // Column titles: one per stage, combining each portfolio's name for it (e.g. "Deployment / Delivery").
  function stageLabels() {
    const cfgs = [...new Set((portfolios.length ? portfolios : [{ id: 'project-management-career' }]).map((pf) => cfgFor(pf.id)))];
    const n = Math.max(...cfgs.map((c) => c.statuses.length));
    const labels = [];
    for (let i = 0; i < n; i++) {
      labels.push([...new Set(cfgs.map((c) => c.statuses[i] && c.statuses[i].label).filter(Boolean))].join(' / '));
    }
    return labels;
  }

  /* ---------- Filters (shared by Kanban and Gantt) ---------- */

  const filter = { pf: 'all', wip: false };

  function visible() {
    if (filter.pf !== 'all' && !portfolios.some((pf) => pf.id === filter.pf)) filter.pf = 'all';
    return items()
      .filter((it) => (filter.pf === 'all' || it.pf.id === filter.pf) && (!filter.wip || W.isFlagged(it.p)));
  }

  function filterHtml() {
    const all = items();
    const chip = (attr, pressed, label, count, color) =>
      `<button type="button" class="chip" ${attr} aria-pressed="${pressed}">${color ? `<i class="pf-dot" style="--pf:${color}" aria-hidden="true"></i>` : ''}${label} <span class="count">${count}</span></button>`;
    const pfChips = portfolios
      .filter((pf) => pf.projects.length || filter.pf === pf.id)
      .map((pf) => chip(`data-filter-pf="${esc(pf.id)}" data-key="f-${esc(pf.id)}"`, filter.pf === pf.id,
        esc(pf.name), pf.projects.length, safeColor(pf.color)))
      .join('');
    const flaggedCount = all.filter((it) => W.isFlagged(it.p)).length;
    return `<div class="view-toolbar hb-filters">
      <div class="chips" role="group" aria-label="Show portfolio">
        ${chip('data-filter-pf="all" data-key="f-all"', filter.pf === 'all', 'All portfolios', all.length)}
        ${pfChips}
      </div>
      <div class="hb-filter-end">
        <button type="button" class="chip chip-wip" data-filter-wip data-key="f-wip" aria-pressed="${filter.wip}">${W.ICON}WIP only <span class="count">${flaggedCount}</span></button>
        ${fsBtnHtml()}
      </div>
    </div>`;
  }

  /* ---------- Full screen (Gantt and Kanban) ---------- */

  // Uses the browser's full screen mode; where that isn't allowed, the view fills the window instead.
  const FS_ENTER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
  const FS_EXIT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>';
  let windowFull = null; // view filling the window (fallback)
  const viewRoot = () => document.getElementById('view-' + currentView());
  const fullView = () => document.fullscreenElement || windowFull;
  const isFull = () => !!fullView() && fullView() === viewRoot();

  function fsBtnHtml() {
    const on = isFull();
    return `<button type="button" class="btn btn-small fs-btn" data-fs data-key="fs" aria-pressed="${on}"
      title="${on ? 'Exit full screen (Esc)' : 'Full screen'}">${on ? FS_EXIT : FS_ENTER}${on ? 'Exit full screen' : 'Full screen'}</button>`;
  }

  function setWindowFull(el) {
    if (windowFull) windowFull.classList.remove('is-fullscreen');
    windowFull = el;
    if (el) el.classList.add('is-fullscreen');
    document.documentElement.classList.toggle('has-fullscreen-view', !!el);
    renderView();
  }

  function toggleFull() {
    if (isFull()) {
      if (windowFull) setWindowFull(null);
      else document.exitFullscreen().catch(() => {});
      return;
    }
    const el = viewRoot();
    if (el.requestFullscreen && document.fullscreenEnabled) el.requestFullscreen().catch(() => setWindowFull(el));
    else setWindowFull(el);
  }

  function exitFull() {
    if (windowFull) setWindowFull(null);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }

  document.addEventListener('fullscreenchange', () => {
    renderView();
    const btn = fullView() ? fullView().querySelector('[data-fs]') : viewRoot().querySelector('[data-fs]');
    if (btn) btn.focus();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && windowFull && !document.querySelector('dialog[open]')) {
      setWindowFull(null);
      const btn = viewRoot().querySelector('[data-fs]');
      if (btn) btn.focus();
    }
  });

  function flagBtnHtml(it, prefix) {
    const on = W.isFlagged(it.p);
    const label = on ? `Remove WIP flag ${it.p.wip.slot} from ${it.p.name}` : `Flag ${it.p.name} as work in progress`;
    return `<button class="wip-toggle${on ? ' is-on' : ''}" type="button" data-flag="${esc(it.pf.id)}|${esc(it.p.id)}"
      data-key="${esc(`${prefix}-${it.pf.id}-${it.p.id}`)}" aria-label="${esc(label)}" title="${esc(on ? `WIP flag ${it.p.wip.slot}. Click to remove.` : 'Flag as work in progress')}">${W.ICON}${on ? `<span>${it.p.wip.slot}</span>` : ''}</button>`;
  }

  // Flagged projects first (in flag order), then by portfolio, then by ID.
  const byWipThenPortfolio = (a, b) =>
    (W.isFlagged(b.p) - W.isFlagged(a.p)) ||
    ((a.p.wip ? a.p.wip.slot : 0) - (b.p.wip ? b.p.wip.slot : 0)) ||
    a.order - b.order || a.p.id.localeCompare(b.p.id);

  /* ---------- Toast ---------- */

  const toastEl = document.getElementById('toast');
  let toastTimer = null;
  const hideToast = () => toastEl.classList.remove('show');

  function toast(message, action) {
    // An open modal makes the rest of the page inert, so the toast goes inside it.
    const host = document.querySelector('dialog[open]') || document.fullscreenElement || document.body;
    if (toastEl.parentNode !== host) host.appendChild(toastEl);
    toastEl.innerHTML = `<span>${esc(message)}</span>` +
      (action ? `<button class="toast-btn" type="button">${esc(action.label)}</button>` : '');
    if (action) {
      toastEl.querySelector('button').addEventListener('click', () => { action.run(); hideToast(); });
    }
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, action ? 8000 : 5000);
  }

  /* ---------- WIP flags ---------- */

  function toggleFlag(pfId, id, fallbackFocus) {
    const it = find(pfId, id);
    if (!it) return;
    if (W.isFlagged(it.p)) {
      W.askReason({
        project: it.p,
        portfolioName: it.pf.name,
        fallbackFocus,
        onConfirm: (reason) => {
          const ok = edit(pfId, (d) => {
            const p = d.getProject(id);
            if (!p || !W.unflag(p, reason)) return false;
            d.save('project');
            return true;
          });
          if (ok) toast(`Removed the WIP flag from ${it.p.name}`);
        },
      });
      return;
    }
    const slot = edit(pfId, (d) => {
      const p = d.getProject(id);
      const s = p && W.flag(p, Hub.load());
      if (s) d.save('project');
      return s;
    });
    toast(slot
      ? `${it.p.name} is now work in progress (flag ${slot} of ${W.MAX})`
      : `All ${W.MAX} WIP flags are in use. Remove one first.`);
  }

  /* ---------- Banner: next 3 actions on flagged projects ---------- */

  const banner = document.getElementById('wip-banner');
  let historyOpen = false;

  // The 3 earliest deadlines across open actions on flagged projects and the action log
  // (js/action-log.js). On the same day, project actions come first.
  function nextActions() {
    const project = W.flagged(portfolios)
      .flatMap(({ portfolio: pf, project: p }) => p.actions.filter((a) => !a.done)
        .map((a) => ({ kind: 'project', due: a.end, start: a.start, rank: p.wip.slot, pf, p, a })));
    const log = (window.ActionLog ? window.ActionLog.open() : [])
      .map((item) => ({ kind: 'log', due: item.due, start: item.due, rank: W.MAX + 1, item }));
    return project.concat(log)
      .sort((x, y) => x.due.localeCompare(y.due) || x.rank - y.rank || x.start.localeCompare(y.start))
      .slice(0, 3);
  }

  function logItemHtml({ item }, t) {
    const due = data.dueLabel(item.due);
    return `<li class="wip-item is-log${item.due < t ? ' is-overdue' : ''}">
      <input type="checkbox" class="check" data-log-next="${esc(item.id)}" data-key="${esc(`wl-${item.id}`)}"
        aria-label="Mark ${esc(item.title)} done">
      <div class="wip-item-main">
        <span class="wip-item-title">${esc(item.title)}</span>
        <span class="wip-item-meta">
          <span class="log-src"><i class="pf-dot" aria-hidden="true"></i>Action log</span>
          ${item.description ? `<span class="wip-item-desc">${esc(item.description)}</span>` : ''}
          <span class="mono">${esc(item.id)}</span>
        </span>
      </div>
      <div class="wip-item-due">
        <span class="due ${due.tone}">${due.text}</span>
        <span class="muted">${D.fmtDate(item.due, true)}</span>
      </div>
    </li>`;
  }

  function bannerHtml() {
    const flags = W.flagged(portfolios);
    const next = nextActions();
    const t = D.today();

    let main;
    if (!next.length && !flags.length) {
      main = `<div class="wip-empty">
        <p>Flag up to ${W.MAX} projects as work in progress and their next ${W.MAX} actions show up here, earliest deadline first, together with your action log.</p>
        <p class="muted">Use the ${W.ICON} flag on any project in the <a href="#kanban">Kanban</a> or <a href="#gantt">Gantt chart</a>, or in a project's panel.</p>
      </div>`;
    } else if (!next.length) {
      main = `<div class="wip-empty"><p>Your flagged projects have no open actions. Add the next steps to them, or remove a flag.</p></div>`;
    } else {
      main = `<ol class="wip-next">${next.map((n) => {
        if (n.kind === 'log') return logItemHtml(n, t);
        const { pf, p, a } = n;
        const due = data.dueLabel(a.end);
        const overdue = a.end < t;
        return `<li class="wip-item${overdue ? ' is-overdue' : ''}" style="--pf:${safeColor(pf.color)}">
          <input type="checkbox" class="check" data-done="${esc(pf.id)}|${esc(p.id)}|${esc(a.id)}"
            data-key="${esc(`wd-${pf.id}-${p.id}-${a.id}`)}" aria-label="Mark ${esc(a.title)} done">
          <div class="wip-item-main">
            <span class="wip-item-title">${esc(a.title)}</span>
            <span class="wip-item-meta">
              <a href="${esc(projectHref(pf, p))}">${esc(p.name)}</a>
              <span><i class="pf-dot" aria-hidden="true"></i>${esc(pf.name)}</span>
              <span class="mono">${esc(a.id)}</span>
            </span>
          </div>
          <div class="wip-item-due">
            <span class="due ${due.tone}">${due.text}</span>
            <span class="muted">${D.fmtDate(a.end, true)}</span>
          </div>
        </li>`;
      }).join('')}</ol>`;
    }

    const slots = [];
    for (let slot = 1; slot <= W.MAX; slot++) {
      const f = flags.find((x) => x.project.wip.slot === slot);
      if (!f) {
        slots.push(`<li class="wip-flag is-free"><span class="wip-flag-n">${W.ICON}${slot}</span><span class="muted">Free flag</span></li>`);
        continue;
      }
      const { portfolio: pf, project: p } = f;
      const days = W.daysSince(p.wip.since);
      slots.push(`<li class="wip-flag" style="--pf:${safeColor(pf.color)}">
        <span class="wip-flag-n">${W.ICON}${slot}</span>
        <div class="wip-flag-main">
          <a href="${esc(projectHref(pf, p))}">${esc(p.name)}</a>
          <span class="muted">${esc(pf.name)} · ${days === 0 ? 'flagged today' : `${days} day${days === 1 ? '' : 's'}`}</span>
        </div>
        <button class="icon-btn wip-remove" type="button" data-flag="${esc(pf.id)}|${esc(p.id)}" data-key="wr-${slot}"
          aria-label="Remove WIP flag ${slot} from ${esc(p.name)}" title="Remove flag">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      </li>`);
    }

    const hist = W.history(portfolios);
    const histHtml = hist.length ? `<details class="wip-history"${historyOpen ? ' open' : ''}>
        <summary data-key="wip-history">Flag history (${hist.length})</summary>
        <ul>${hist.slice(0, 12).map(({ portfolio: pf, project: p, entry }) => `<li>
          <div><strong>${esc(p.name)}</strong> <span class="muted">· ${esc(pf.name)} · flag ${entry.slot}, ${W.fmt(entry.since)} – ${W.fmt(entry.removed)}</span></div>
          <q>${esc(entry.reason)}</q>
        </li>`).join('')}</ul>
      </details>` : '';

    return `<div class="wip-head">
        <h2 id="wip-heading" tabindex="-1" data-key="wip-heading">${W.ICON}Next up on your work in progress</h2>
        <span class="wip-count">${flags.length} of ${W.MAX} flags in use</span>
      </div>
      <div class="wip-body">
        <div class="wip-main">${main}</div>
        <aside class="wip-side" aria-label="WIP flags">
          <ul class="wip-flags">${slots.join('')}</ul>
          ${histHtml}
        </aside>
      </div>`;
  }

  function renderBanner() {
    const kept = PM.util.renderKeepFocus(banner, bannerHtml());
    if (!kept) {
      // The focused item is gone (e.g. an action was just ticked off): move to the next one.
      (banner.querySelector('.wip-next .check') || banner.querySelector('#wip-heading')).focus();
    }
  }

  banner.addEventListener('toggle', (e) => {
    if (e.target.classList.contains('wip-history')) historyOpen = e.target.open;
  }, true);

  banner.addEventListener('change', (e) => {
    const logCb = e.target.closest('[data-log-next]');
    if (logCb && window.ActionLog) {
      const id = logCb.dataset.logNext;
      const it = window.ActionLog.setDone(id, true);
      if (it) toast(`Done: ${it.title}`, { label: 'Undo', run: () => window.ActionLog.setDone(id, false) });
      return;
    }
    const cb = e.target.closest('[data-done]');
    if (!cb) return;
    const [pfId, pid, aid] = cb.dataset.done.split('|');
    const a = edit(pfId, (d) => d.updateAction(pid, aid, { done: true }));
    if (a) {
      toast(`Done: ${a.title}`, {
        label: 'Undo',
        run: () => edit(pfId, (d) => d.updateAction(pid, aid, { done: false })),
      });
    }
  });

  /* ---------- Kanban ---------- */

  const kanbanRoot = document.getElementById('view-kanban');
  let drag = null; // { pf, id }

  function kcardHtml(it) {
    const { pf, p } = it;
    const s = data.projectStats(p);
    const due = s.next ? data.dueLabel(s.next.end) : null;
    const key = `hk-${pf.id}-${p.id}`;
    return `<article class="kcard hcard${W.isFlagged(p) ? ' is-wip' : ''}" draggable="true" tabindex="0"
        data-pf="${esc(pf.id)}" data-project="${esc(p.id)}" data-key="${esc(key)}"
        style="--pf:${safeColor(pf.color)}" aria-describedby="hk-hint">
      <div class="kcard-top">
        <span class="hcard-pf"><i class="pf-dot" aria-hidden="true"></i>${esc(pf.name)}</span>
        ${flagBtnHtml(it, 'hkf')}
      </div>
      <h3 class="kcard-title"><a class="hcard-link" href="${esc(projectHref(pf, p))}" draggable="false">${esc(p.name)}</a></h3>
      <div class="pcard-progress">
        <div class="progress" aria-hidden="true"><span style="width:${s.progress}%"></span></div>
        <span>${s.closed}/${s.total}</span>
      </div>
      <div class="kcard-meta">
        <span><span class="mono">${esc(p.id)}</span> · ${s.open} open</span>
        ${due ? `<span class="due ${due.tone}">${due.text}</span>` : ''}
      </div>
    </article>`;
  }

  function hintHtml() {
    const seen = new Set();
    const rules = [];
    portfolios.forEach((pf) => {
      const cfg = cfgFor(pf.id);
      if (seen.has(cfg)) return;
      seen.add(cfg);
      const parts = Object.keys(cfg.autoActions).map((key) => {
        const st = cfg.statuses.find((s) => s.key === key);
        if (!st) return '';
        return `<strong>${esc(st.label)}</strong> adds ${cfg.autoActions[key].map((a) => esc(a.title)).join(', ')}`;
      }).filter(Boolean);
      if (parts.length) rules.push(`${esc(pf.name)}: ${parts.join('; ')}.`);
    });
    return `<p class="view-hint">Every project from every portfolio, colour-coded by portfolio. Drag a project to another column to change its status; each portfolio keeps its own automatic actions. ${rules.join(' ')}</p>`;
  }

  function renderKanban() {
    const list = visible().sort(byWipThenPortfolio);
    const labels = stageLabels();
    const cols = labels.map((label, i) => {
      const its = list.filter((it) => it.stage === i);
      return `<section class="kcol" data-stage="${i}" data-status="${STAGE_KEYS[i] || ''}" aria-label="${esc(label)}">
        <header class="kcol-head">
          <span class="dot" aria-hidden="true"></span>
          <h3>${esc(label)}</h3>
          <span class="count">${its.length}</span>
        </header>
        <div class="kcol-list">
          ${its.length ? its.map(kcardHtml).join('') : '<p class="kcol-empty">Drop projects here</p>'}
        </div>
      </section>`;
    }).join('');
    const empty = !items().length
      ? '<div class="empty"><h2>No projects yet</h2><p>Projects you add in any portfolio show up here.</p></div>'
      : '';
    PM.util.renderKeepFocus(kanbanRoot, `
      ${filterHtml()}
      ${hintHtml()}
      <p class="visually-hidden" id="hk-hint">Press Enter to open the project. Press Shift with the Left or Right arrow key to move it to another column.</p>
      ${empty || `<div class="kanban">${cols}</div>`}`);
  }

  function move(pfId, id, stage) {
    const it = find(pfId, id);
    const st = cfgFor(pfId).statuses[stage];
    if (!it || !st || it.stage === stage) return;
    const added = edit(pfId, (d) => d.setStatus(id, st.key)) || [];
    let msg = `${it.p.name} moved to ${st.label}`;
    if (added.length) msg += `. Added ${added.length === 1 ? 'action' : added.length + ' actions'}: ${added.map((a) => a.title).join(', ')}`;
    toast(msg);
  }

  const clearDrag = () => {
    kanbanRoot.querySelectorAll('.drop-target, .dragging').forEach((el) => el.classList.remove('drop-target', 'dragging'));
  };

  kanbanRoot.addEventListener('dragstart', (e) => {
    const card = e.target.closest('.hcard');
    if (!card) return;
    drag = { pf: card.dataset.pf, id: card.dataset.project };
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', drag.id);
    card.classList.add('dragging');
  });
  kanbanRoot.addEventListener('dragend', () => { drag = null; clearDrag(); });
  kanbanRoot.addEventListener('dragover', (e) => {
    const col = e.target.closest('.kcol');
    if (!col || !drag) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (!col.classList.contains('drop-target')) {
      kanbanRoot.querySelectorAll('.drop-target').forEach((el) => el.classList.remove('drop-target'));
      col.classList.add('drop-target');
    }
  });
  kanbanRoot.addEventListener('dragleave', (e) => {
    const col = e.target.closest('.kcol');
    if (col && !col.contains(e.relatedTarget)) col.classList.remove('drop-target');
  });
  kanbanRoot.addEventListener('drop', (e) => {
    const col = e.target.closest('.kcol');
    if (!col || !drag) return;
    e.preventDefault();
    const d = drag;
    drag = null;
    clearDrag();
    move(d.pf, d.id, Number(col.dataset.stage));
  });

  kanbanRoot.addEventListener('click', (e) => {
    if (e.target.closest('button, a')) return;
    const card = e.target.closest('.hcard');
    if (card) card.querySelector('.hcard-link').click();
  });

  kanbanRoot.addEventListener('keydown', (e) => {
    const card = e.target.closest('.hcard');
    if (!card || e.target !== card) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      card.querySelector('.hcard-link').click();
    } else if (e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      const it = find(card.dataset.pf, card.dataset.project);
      if (it) move(it.pf.id, it.p.id, it.stage + (e.key === 'ArrowRight' ? 1 : -1));
    }
  });

  /* ---------- Gantt ---------- */

  const ganttRoot = document.getElementById('view-gantt');
  const ZOOMS = { day: { dw: 32, label: 'Days' }, week: { dw: 14, label: 'Weeks' }, month: { dw: 5, label: 'Months' } };
  const PREFS_KEY = 'hub.gantt.prefs';
  const prefs = (() => {
    const fallback = { zoom: 'week', hideComplete: false };
    try {
      const p = Object.assign(fallback, JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'));
      if (!ZOOMS[p.zoom]) p.zoom = 'week';
      return p;
    } catch (e) { return fallback; }
  })();
  const savePrefs = () => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) { /* ignore */ } };
  let scrollToToday = true;
  let savedScroll = { left: 0, top: 0 };
  let renderedMin = null;
  let lastMin = null;
  let lastZoom = null;

  function ganttToolbarHtml() {
    const zoomBtns = Object.keys(ZOOMS).map((k) =>
      `<button type="button" class="seg-btn" data-zoom="${k}" data-key="hz-${k}" aria-pressed="${prefs.zoom === k}">${ZOOMS[k].label}</button>`).join('');
    return `<div class="view-toolbar">
      <div class="seg" role="group" aria-label="Zoom">${zoomBtns}</div>
      <button class="btn btn-small" type="button" data-today data-key="h-today">Today</button>
      <label class="check-label"><input type="checkbox" id="hg-hide" data-key="hg-hide"${prefs.hideComplete ? ' checked' : ''}> Hide completed projects</label>
      <span class="toolbar-spacer"></span>
      <div class="legend" aria-hidden="true">
        <span><i class="lg-hspan"></i>Project span</span>
        <span><i class="lg-hdone"></i>Done action</span>
        <span><i class="lg-hopen"></i>Open action</span>
        <span><i class="lg-overdue"></i>Overdue</span>
        <span><i class="lg-target"></i>Target date</span>
        <span><i class="lg-today"></i>Today</span>
      </div>
    </div>`;
  }

  function ganttChartHtml(list) {
    const z = prefs.zoom;
    const dw = ZOOMS[z].dw;
    const t = D.today();

    let min = t;
    let max = t;
    list.forEach(({ p }) => {
      p.actions.forEach((a) => {
        if (a.start < min) min = a.start;
        if (a.end > max) max = a.end;
      });
      if (D.isISO(p.targetDate)) {
        if (p.targetDate < min) min = p.targetDate;
        if (p.targetDate > max) max = p.targetDate;
      }
    });
    min = D.addDays(min, -7);
    min = D.addDays(min, -((D.parseISO(min).getDay() + 6) % 7)); // back to Monday
    max = D.addDays(max, 21);
    const days = Math.ceil((D.diffDays(min, max) + 1) / 7) * 7;
    max = D.addDays(min, days - 1);
    const Wd = days * dw;
    renderedMin = min;
    const x = (iso) => D.diffDays(min, iso) * dw;
    const span = (a, b) => (D.diffDays(a, b) + 1) * dw;
    const todayLine = `<span class="g-today" style="left:${x(t) + dw / 2}px"></span>`;
    const track = (inner) => `<div class="g-track" style="width:${Wd}px">${todayLine}${inner}</div>`;

    let months = '';
    let cursor = min;
    while (cursor <= max) {
      const d = D.parseISO(cursor);
      const nextMonth = D.toISO(new Date(d.getFullYear(), d.getMonth() + 1, 1));
      const segEnd = nextMonth <= max ? nextMonth : D.addDays(max, 1);
      const width = D.diffDays(cursor, segEnd) * dw;
      const label = d.toLocaleDateString(undefined, width >= 110 ? { month: 'long', year: 'numeric' } : { month: 'short' });
      months += `<span class="g-month" style="left:${x(cursor)}px;width:${width}px">${width >= 28 ? label : ''}</span>`;
      cursor = nextMonth;
    }
    let ticks = '';
    if (z === 'day') {
      for (let i = 0; i < days; i++) {
        const iso = D.addDays(min, i);
        const cls = (i % 7 >= 5 ? ' weekend' : '') + (iso === t ? ' is-today' : '');
        ticks += `<span class="g-tick${cls}" style="left:${i * dw}px;width:${dw}px">${D.parseISO(iso).getDate()}</span>`;
      }
    } else if (z === 'week') {
      for (let i = 0; i < days; i += 7) {
        ticks += `<span class="g-tick" style="left:${i * dw}px;width:${7 * dw}px">${D.fmtDate(D.addDays(min, i))}</span>`;
      }
    }
    const head = `<div class="g-row g-head">
      <div class="g-label">Portfolio / project</div>
      <div class="g-track" style="width:${Wd}px">${todayLine}<div class="g-months">${months}</div>${ticks ? `<div class="g-ticks">${ticks}</div>` : ''}</div>
    </div>`;

    // One row per project; its actions are drawn together inside the one project bar.
    const row = (it) => {
      const { pf, p } = it;
      const s = data.projectStats(p);
      const href = esc(projectHref(pf, p));
      const range = s.start ? `${D.fmtDate(s.start, true)} – ${D.fmtDate(s.end, true)}` : 'No actions';
      let bar = '';
      if (s.start) {
        const segs = p.actions.slice().sort((a, b) => a.start.localeCompare(b.start)).map((a) => {
          const cls = a.done ? 'is-done' : a.end < t ? 'is-overdue' : '';
          return `<span class="hg-seg ${cls}" style="left:${x(a.start) - x(s.start)}px;width:${span(a.start, a.end)}px"></span>`;
        }).join('');
        const tip = `${p.id} ${p.name} · ${pf.name} · ${range} · ${s.closed}/${s.total} actions done${s.overdue ? ` · ${s.overdue} overdue` : ''}`;
        bar = `<a class="hg-bar" href="${href}" tabindex="-1" style="left:${x(s.start)}px;width:${span(s.start, s.end)}px" title="${esc(tip)}">${segs}</a>`;
      }
      const target = D.isISO(p.targetDate)
        ? `<span class="g-target" style="left:${x(p.targetDate) + dw / 2}px" title="Target date ${D.fmtDate(p.targetDate, true)}"></span>`
        : '';
      const status = cfgFor(pf.id).statuses[it.stage];
      return `<div class="g-row g-project hg-project${W.isFlagged(p) ? ' is-wip' : ''}" style="--pf:${safeColor(pf.color)}">
        <div class="g-label">
          ${flagBtnHtml(it, 'hgf')}
          <a class="g-name" href="${href}"><span class="mono">${esc(p.id)}</span><span class="g-text">${esc(p.name)}</span></a>
          <span class="hg-status" data-status="${esc(status.key)}" title="Status: ${esc(status.label)}"><i aria-hidden="true"></i><span class="visually-hidden">${esc(status.label)}</span></span>
          <span class="g-count" title="Closed / total actions">${s.closed}/${s.total}</span>
        </div>
        ${track(bar + target)}
      </div>`;
    };

    const body = portfolios.map((pf) => {
      const its = list.filter((it) => it.pf.id === pf.id);
      if (!its.length) return '';
      let start = null;
      let end = null;
      its.forEach(({ p }) => p.actions.forEach((a) => {
        if (!start || a.start < start) start = a.start;
        if (!end || a.end > end) end = a.end;
      }));
      const spanBar = start
        ? `<span class="g-program-span hg-pf-span" style="left:${x(start)}px;width:${span(start, end)}px" title="${esc(pf.name)} · ${D.fmtDate(start, true)} – ${D.fmtDate(end, true)}"></span>`
        : '';
      return `<div class="g-row g-program hg-portfolio" style="--pf:${safeColor(pf.color)}">
          <div class="g-label"><i class="pf-dot" aria-hidden="true"></i><a class="g-program-name" href="${esc(Hub.pageFor(pf))}">${esc(pf.name)}</a>
            <span class="g-count">${its.length} project${its.length === 1 ? '' : 's'}</span></div>
          ${track(spanBar)}
        </div>${its.sort(byWipThenPortfolio).map(row).join('')}`;
    }).join('');

    return `<div class="gantt-scroll" data-today-x="${x(t)}" tabindex="0" aria-label="Gantt chart timeline. Scroll to move through time.">
      <div class="gantt hgantt zoom-${z}" style="--dw:${dw}px;--grid:${(z === 'day' ? 1 : 7) * dw}px">${head}${body}</div>
    </div>`;
  }

  function renderGantt() {
    const shown = visible();
    const list = shown.filter((it) => !(prefs.hideComplete && isComplete(it)));
    let html = filterHtml() + ganttToolbarHtml();
    if (!items().length) {
      html += '<div class="empty"><h2>Nothing to chart yet</h2><p>Projects with actions from any portfolio show up here.</p></div>';
    } else if (!shown.length) {
      html += '<div class="empty"><p>No projects match this filter.</p></div>';
    } else if (!list.length) {
      html += '<div class="empty"><p>All of these projects are complete. Untick “Hide completed projects” to see them.</p></div>';
    } else {
      html += ganttChartHtml(list);
    }
    PM.util.renderKeepFocus(ganttRoot, html);

    const sc = ganttRoot.querySelector('.gantt-scroll');
    if (!sc) return;
    if (scrollToToday) {
      const label = sc.querySelector('.g-label');
      const vis = sc.clientWidth - (label ? label.offsetWidth : 0);
      sc.scrollLeft = Math.max(0, Number(sc.dataset.todayX) - vis * 0.25);
      scrollToToday = false;
    } else {
      const shift = lastMin && lastZoom === prefs.zoom ? D.diffDays(renderedMin, lastMin) * ZOOMS[prefs.zoom].dw : 0;
      sc.scrollLeft = savedScroll.left + shift;
      sc.scrollTop = savedScroll.top;
    }
    lastMin = renderedMin;
    lastZoom = prefs.zoom;
    savedScroll = { left: sc.scrollLeft, top: sc.scrollTop };
    sc.addEventListener('scroll', () => { savedScroll = { left: sc.scrollLeft, top: sc.scrollTop }; }, { passive: true });
  }

  ganttRoot.addEventListener('click', (e) => {
    const zoom = e.target.closest('[data-zoom]');
    if (zoom) {
      prefs.zoom = zoom.dataset.zoom;
      savePrefs();
      scrollToToday = true;
      renderGantt();
      return;
    }
    if (e.target.closest('[data-today]')) { scrollToToday = true; renderGantt(); }
  });
  ganttRoot.addEventListener('change', (e) => {
    if (e.target.id !== 'hg-hide') return;
    prefs.hideComplete = e.target.checked;
    savePrefs();
    renderGantt();
  });

  /* ---------- Shared clicks: filters and flags ---------- */

  document.querySelector('main').addEventListener('click', (e) => {
    const flagBtn = e.target.closest('[data-flag]');
    if (flagBtn) {
      const [pfId, id] = flagBtn.dataset.flag.split('|');
      toggleFlag(pfId, id, 'wip-heading');
      return;
    }
    const pfChip = e.target.closest('[data-filter-pf]');
    if (pfChip) { filter.pf = pfChip.dataset.filterPf; renderView(); return; }
    if (e.target.closest('[data-filter-wip]')) { filter.wip = !filter.wip; renderView(); return; }
    if (e.target.closest('[data-fs]')) toggleFull();
  });

  /* ---------- Views ---------- */

  const VIEWS = ['portfolios', 'gantt', 'kanban'];
  const currentView = () => {
    const v = location.hash.slice(1);
    return VIEWS.includes(v) ? v : VIEWS[0];
  };

  function renderView() {
    const v = currentView();
    if (v === 'kanban') renderKanban();
    else if (v === 'gantt') renderGantt();
  }

  function showView() {
    if (fullView()) exitFull(); // the view switch isn't visible in full screen
    const v = currentView();
    VIEWS.forEach((k) => { document.getElementById('view-' + k).hidden = k !== v; });
    document.querySelectorAll('[data-view]').forEach((a) => {
      if (a.dataset.view === v) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    if (v === 'gantt') scrollToToday = true;
    renderView();
  }

  function render() {
    load();
    renderBanner();
    renderView();
  }

  Hub.toast = toast; // shared with the action log
  window.addEventListener('hashchange', showView);
  window.addEventListener('hub:changed', render);
  window.addEventListener('hub:actions-changed', renderBanner);
  window.addEventListener('storage', (e) => { if (e.key === Hub.STORAGE_KEY) render(); });
  window.addEventListener('pageshow', (e) => { if (e.persisted) render(); });

  load();
  renderBanner();
  showView();
})();
