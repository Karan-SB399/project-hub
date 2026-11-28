/*
 * Project data layer, shared by every page that has projects (Project Management, Finance, Stocks).
 * Projects live inside a portfolio (window.Hub storage) so the home page stats stay in sync.
 *
 * Project: { id: 'PRJ-001', name, description, priority, status, program?, targetDate, createdAt, actions: [Action] }
 * Action:  { id: 'ACT-0001', title, start: 'YYYY-MM-DD', end: 'YYYY-MM-DD', done, doneAt?, auto? }
 *
 * Each page passes a config to init() (see projects-config.js for every portfolio's settings):
 *   statuses     – kanban columns [{ key, label }]
 *   autoActions  – { statusKey: [{ title, days }] } actions added when a project enters that status
 *   programs     – [{ id, name }] optional "ghost" groupings shown above their projects
 *   program      – program id: limit this page to one program's projects
 */
(() => {
  'use strict';
  const Hub = window.Hub;
  const PM = (window.PM = window.PM || {});

  // Standard columns (from projects-config.js when loaded). Automatic actions are set per portfolio
  // in projects-config.js, so by default a project gets none.
  const DEFAULT_STATUSES = Hub.STANDARD_STATUSES || [
    { key: 'backlog', label: 'Backlog' },
    { key: 'in-progress', label: 'In Progress' },
    { key: 'deployment', label: 'Deployment' },
    { key: 'complete', label: 'Complete' },
  ];
  const PRIORITIES = ['High', 'Medium', 'Low'];
  const DEFAULT_AUTO_ACTIONS = {};

  /* ---------- Dates (local calendar days as 'YYYY-MM-DD') ---------- */

  const pad = (n) => String(n).padStart(2, '0');
  const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseISO = (s) => {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d);
  };
  const isISO = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    Number(s.slice(0, 4)) >= 1000 && !isNaN(parseISO(s));
  const today = () => toISO(new Date());
  const addDays = (iso, n) => {
    const d = parseISO(iso);
    d.setDate(d.getDate() + n);
    return toISO(d);
  };
  const dayNum = (iso) => {
    const [y, m, d] = iso.split('-').map(Number);
    return Math.round(Date.UTC(y, m - 1, d) / 864e5);
  };
  const diffDays = (a, b) => dayNum(b) - dayNum(a); // b minus a
  const fmtDate = (iso, withYear) =>
    parseISO(iso).toLocaleDateString(undefined,
      withYear ? { month: 'short', day: 'numeric', year: 'numeric' } : { month: 'short', day: 'numeric' });

  const dates = { toISO, parseISO, isISO, today, addDays, diffDays, fmtDate };

  /* ---------- State ---------- */

  let portfolios = [];
  let portfolio = null;
  let portfolioId = null;
  let config = null;
  const listeners = [];

  const statusKeys = () => config.statuses.map((s) => s.key);

  // ids: one id or a list of ids to try in order (e.g. a portfolio that was renamed).
  function init(ids, cfg) {
    if (cfg || !config) {
      const c = cfg || {};
      config = {
        statuses: c.statuses || DEFAULT_STATUSES,
        autoActions: c.autoActions || DEFAULT_AUTO_ACTIONS,
        programs: c.programs || [],
        program: c.program || null,
      };
      api.STATUSES = config.statuses;
      api.AUTO_ACTIONS = config.autoActions;
      api.PROGRAMS = config.programs;
      api.SCOPE = config.program;
    }
    const list = [].concat(ids);
    portfolios = Hub.load();
    portfolio = null;
    for (const id of list) {
      portfolio = portfolios.find((p) => p.id === id) || null;
      if (portfolio) break;
    }
    if (!portfolio) return null;
    portfolioId = portfolio.id;
    portfolio.projects = Array.isArray(portfolio.projects) ? portfolio.projects : [];
    portfolio.projects.forEach(normalizeProject);
    portfolio.counters = computeCounters(portfolio.counters);
    return portfolio;
  }

  function normalizeProject(p) {
    p.actions = Array.isArray(p.actions) ? p.actions.filter((a) => a && isISO(a.start) && isISO(a.end)) : [];
    if (!statusKeys().includes(p.status)) p.status = config.statuses[0].key;
    if (!PRIORITIES.includes(p.priority)) p.priority = 'Medium';
    if (config.programs.length && !config.programs.some((pr) => pr.id === p.program)) {
      p.program = config.program || config.programs[0].id;
    }
    p.name = p.name || p.id;
  }

  // Counters only ever go up, so deleted IDs are never reused.
  function computeCounters(existing) {
    const num = (id) => {
      const m = /(\d+)$/.exec(id || '');
      return m ? Number(m[1]) : 0;
    };
    let project = (existing && existing.project) || 0;
    let action = (existing && existing.action) || 0;
    portfolio.projects.forEach((p) => {
      project = Math.max(project, num(p.id));
      p.actions.forEach((a) => { action = Math.max(action, num(a.id)); });
    });
    return Object.assign({}, existing, { project, action });
  }

  const nextProjectId = () => 'PRJ-' + String(++portfolio.counters.project).padStart(3, '0');
  const nextActionId = () => 'ACT-' + String(++portfolio.counters.action).padStart(4, '0');

  // Save by re-reading storage and replacing only this portfolio, so a page holding an older
  // copy of the data can never overwrite changes another page made to other portfolios.
  function commit(source) {
    const fresh = Hub.load();
    const i = fresh.findIndex((p) => p.id === portfolioId);
    if (i < 0) { // deleted in another tab
      listeners.forEach((fn) => fn('missing'));
      return;
    }
    fresh[i] = portfolio;
    portfolios = fresh;
    Hub.save(portfolios);
    listeners.forEach((fn) => fn(source));
  }

  const onChange = (fn) => listeners.push(fn);

  // Pages restored with the Back/Forward buttons missed any changes made meanwhile: reload them.
  window.addEventListener('pageshow', (e) => {
    if (!e.persisted || !portfolioId) return;
    if (!init(portfolioId)) {
      listeners.forEach((fn) => fn('missing'));
      return;
    }
    listeners.forEach((fn) => fn('external'));
  });

  // Keep other open tabs in sync.
  window.addEventListener('storage', (e) => {
    if (e.key !== Hub.STORAGE_KEY || !portfolioId) return;
    if (!Hub.load().some((p) => p.id === portfolioId)) {
      listeners.forEach((fn) => fn('missing')); // portfolio deleted elsewhere; keep current state intact
      return;
    }
    init(portfolioId);
    listeners.forEach((fn) => fn('external'));
  });

  /* ---------- Projects ---------- */

  // Projects visible on this page (limited to one program when the page is scoped).
  const projects = () => (config.program
    ? portfolio.projects.filter((p) => p.program === config.program)
    : portfolio.projects);
  const getProject = (id) => portfolio.projects.find((p) => p.id === id) || null;
  const statusLabel = (key) => (config.statuses.find((s) => s.key === key) || config.statuses[0]).label;
  const programName = (id) => (config.programs.find((p) => p.id === id) || { name: '' }).name;

  // Sets the status and adds that status's automatic actions. Returns the actions added.
  function applyStatus(p, status) {
    if (!statusKeys().includes(status)) return [];
    p.status = status;
    const last = config.statuses[config.statuses.length - 1].key;
    if (status === last) p.completedAt = today();
    else delete p.completedAt;

    const existing = new Set(p.actions.map((a) => a.title.trim().toLowerCase()));
    const added = [];
    let cursor = today();
    (config.autoActions[status] || []).forEach((t) => {
      if (existing.has(t.title.toLowerCase())) return;
      const action = {
        id: nextActionId(), title: t.title,
        start: cursor, end: addDays(cursor, t.days - 1),
        done: false, auto: true,
      };
      cursor = addDays(action.end, 1);
      p.actions.push(action);
      added.push(action);
    });
    return added;
  }

  function createProject(fields) {
    const p = {
      id: nextProjectId(),
      name: fields.name,
      description: fields.description || '',
      priority: PRIORITIES.includes(fields.priority) ? fields.priority : 'Medium',
      status: config.statuses[0].key,
      targetDate: isISO(fields.targetDate) ? fields.targetDate : '',
      createdAt: today(),
      actions: [],
    };
    if (config.programs.length) {
      p.program = config.programs.some((pr) => pr.id === fields.program)
        ? fields.program
        : config.program || config.programs[0].id;
    }
    portfolio.projects.push(p);
    const added = fields.status && fields.status !== p.status ? applyStatus(p, fields.status) : [];
    commit('project');
    return { project: p, added };
  }

  function updateProject(id, fields) {
    const p = getProject(id);
    if (!p) return [];
    const { status, ...rest } = fields;
    if ('targetDate' in rest && !isISO(rest.targetDate)) rest.targetDate = '';
    if ('program' in rest && !config.programs.some((pr) => pr.id === rest.program)) delete rest.program;
    Object.assign(p, rest);
    const added = status && status !== p.status ? applyStatus(p, status) : [];
    commit('project');
    return added;
  }

  const setStatus = (id, status) => updateProject(id, { status });

  function deleteProject(id) {
    const i = portfolio.projects.findIndex((p) => p.id === id);
    if (i < 0) return;
    portfolio.projects.splice(i, 1);
    commit('project');
  }

  /* ---------- Actions ---------- */

  function findAction(projectId, actionId) {
    const p = getProject(projectId);
    return p ? p.actions.find((a) => a.id === actionId) || null : null;
  }

  function addAction(projectId, fields) {
    const p = getProject(projectId);
    if (!p) return null;
    const start = isISO(fields.start) ? fields.start : today();
    const end = isISO(fields.end) && fields.end >= start ? fields.end : start;
    const action = { id: nextActionId(), title: String(fields.title).trim(), start, end, done: false };
    p.actions.push(action);
    commit('action');
    return action;
  }

  // source 'field' = an inline edit in the project panel (it updates itself without a full re-render).
  function updateAction(projectId, actionId, fields, source = 'action') {
    const a = findAction(projectId, actionId);
    if (!a) return null;
    Object.assign(a, fields);
    if ('done' in fields) {
      if (a.done) a.doneAt = today();
      else delete a.doneAt;
    }
    if (a.end < a.start) a.end = a.start; // ISO strings compare correctly
    commit(source);
    return a;
  }

  function deleteAction(projectId, actionId) {
    const p = getProject(projectId);
    if (!p) return null;
    const index = p.actions.findIndex((a) => a.id === actionId);
    if (index < 0) return null;
    const [action] = p.actions.splice(index, 1);
    commit('action');
    return { action, index };
  }

  function restoreAction(projectId, action, index) {
    const p = getProject(projectId);
    if (!p || p.actions.some((a) => a.id === action.id)) return;
    p.actions.splice(Math.min(index, p.actions.length), 0, action);
    commit('action');
  }

  /* ---------- Derived values ---------- */

  function projectStats(p) {
    const t = today();
    const open = p.actions.filter((a) => !a.done);
    const closed = p.actions.length - open.length;
    const next = open.slice().sort((a, b) => a.end.localeCompare(b.end) || a.start.localeCompare(b.start))[0] || null;
    let start = null;
    let end = null;
    p.actions.forEach((a) => {
      if (!start || a.start < start) start = a.start;
      if (!end || a.end > end) end = a.end;
    });
    return {
      total: p.actions.length,
      open: open.length,
      closed,
      overdue: open.filter((a) => a.end < t).length,
      next, start, end,
      progress: p.actions.length ? Math.round((closed / p.actions.length) * 100) : 0,
    };
  }

  function dueLabel(iso) {
    const d = diffDays(today(), iso);
    if (d < 0) return { text: `Overdue by ${-d} day${d === -1 ? '' : 's'}`, tone: 'overdue' };
    if (d === 0) return { text: 'Due today', tone: 'soon' };
    if (d === 1) return { text: 'Due tomorrow', tone: 'soon' };
    if (d <= 7) return { text: `Due in ${d} days`, tone: 'soon' };
    return { text: `Due ${fmtDate(iso)}`, tone: '' };
  }

  /* ---------- Sample data (portfolios with `sample: true` only, loaded on request) ---------- */

  function loadSample() {
    const t = today();
    const D = (n) => addDays(t, n);
    const make = (name, description, priority, status, targetIn, actions) => {
      portfolio.projects.push({
        id: nextProjectId(), name, description, priority, status,
        targetDate: D(targetIn), createdAt: D(-45),
        actions: actions.map(([title, s, e, done, auto]) => {
          const a = { id: nextActionId(), title, start: D(s), end: D(e), done: !!done };
          if (done) a.doneAt = D(e);
          if (auto) a.auto = true;
          return a;
        }),
      });
    };

    make('Vendor onboarding portal', 'Self-service portal for new vendors to submit documents and track approval.',
      'High', 'deployment', 14, [
        ['BRD', -42, -33, 1, 1], ['Solution design', -32, -24, 1], ['Build', -23, -6, 1],
        ['Change Request', -5, -3, 1, 1], ['UAT', -2, 4, 0, 1], ['Walkthrough', 5, 5, 0, 1],
        ['Go/No-Go', 6, 6, 0, 1], ['Go Live', 7, 7, 0, 1],
      ]);
    make('Quarterly reporting automation', 'Replace manual spreadsheet roll-ups with automated quarterly reports.',
      'Medium', 'in-progress', 40, [
        ['BRD', -14, -5, 1, 1], ['Data source mapping', -6, 2], ['Report prototype', 3, 14],
        ['Stakeholder review', 15, 18],
      ]);
    make('CRM data clean-up', 'De-duplicate contacts and fix account ownership before the sales kickoff.',
      'High', 'in-progress', 21, [
        ['BRD', -10, -1, 0, 1], ['Duplicate audit', -7, -2], ['Merge rules sign-off', 0, 3], ['Bulk merge', 4, 9],
      ]);
    make('Team intranet refresh', 'Redesign the intranet homepage and tidy the document library.',
      'Low', 'backlog', 75, [
        ['Gather requirements', 10, 17], ['Draft sitemap', 18, 22],
      ]);
    make('PMP certification', 'Study plan and exam booking for the PMP certification.',
      'Medium', 'backlog', 90, [
        ['Book exam date', 3, 3], ['Finish study course', 4, 45], ['Practice exams', 46, 80],
      ]);
    make('Expense tool rollout', 'Move the team from paper expense forms to the new expense tool.',
      'Medium', 'complete', -10, [
        ['BRD', -70, -61, 1, 1], ['Configure tool', -60, -40, 1], ['Change Request', -39, -37, 1, 1],
        ['UAT', -36, -30, 1, 1], ['Walkthrough', -29, -29, 1, 1], ['Go/No-Go', -28, -28, 1, 1],
        ['Go Live', -27, -27, 1, 1],
      ]);
    commit('project');
  }

  /* ---------- Shared UI helpers ---------- */

  // Replace a container's HTML and put focus back on the element with the same data-key.
  // Returns false if the focused element no longer exists.
  function renderKeepFocus(container, html) {
    const active = document.activeElement;
    const key = active && container.contains(active) ? active.getAttribute('data-key') : null;
    const hadFocus = !!(active && container.contains(active) && active !== container);
    container.innerHTML = html;
    if (key) {
      const el = container.querySelector(`[data-key="${CSS.escape(key)}"]`);
      if (el) { el.focus(); return true; }
    }
    return !hadFocus;
  }

  // Close a modal dialog on a backdrop click, only when the press also started on the backdrop.
  function bindBackdropClose(dialog) {
    let downOnBackdrop = false;
    dialog.addEventListener('pointerdown', (e) => { downOnBackdrop = e.target === dialog; });
    dialog.addEventListener('click', (e) => {
      if (downOnBackdrop && e.target === dialog) dialog.close();
      downOnBackdrop = false;
    });
  }

  const api = {
    STATUSES: DEFAULT_STATUSES,
    AUTO_ACTIONS: DEFAULT_AUTO_ACTIONS,
    PROGRAMS: [],
    SCOPE: null,
    PRIORITIES, dates,
    init, onChange, projects, getProject, statusLabel, programName,
    createProject, updateProject, setStatus, deleteProject,
    findAction, addAction, updateAction, deleteAction, restoreAction,
    projectStats, dueLabel, loadSample,
    // Other portfolio data (net worth, education, watchlist) is saved through these.
    portfolio: () => portfolio,
    save: (source = 'portfolio') => commit(source),
  };
  PM.data = api;
  PM.util = { renderKeepFocus, bindBackdropClose };
  PM.views = PM.views || {};
})();
