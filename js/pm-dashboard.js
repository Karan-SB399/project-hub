/* Projects view: summary, filters and one card per project. */
(() => {
  'use strict';
  const { data } = PM;
  const D = data.dates;
  const esc = Hub.escapeHtml;
  const root = document.getElementById('view-projects');

  let filter = 'all';
  let sort = 'deadline';
  const PRIORITY_RANK = { High: 0, Medium: 1, Low: 2 };

  const SORTS = {
    deadline: (a, b) => {
      if (!a.s.next && !b.s.next) return a.p.id.localeCompare(b.p.id);
      if (!a.s.next) return 1;
      if (!b.s.next) return -1;
      return a.s.next.end.localeCompare(b.s.next.end);
    },
    priority: (a, b) => PRIORITY_RANK[a.p.priority] - PRIORITY_RANK[b.p.priority] || a.p.id.localeCompare(b.p.id),
    newest: (a, b) => b.p.id.localeCompare(a.p.id),
    name: (a, b) => a.p.name.localeCompare(b.p.name),
  };

  function summaryHtml(projects) {
    const t = D.today();
    const week = D.addDays(t, 7);
    let active = 0, open = 0, overdue = 0, dueWeek = 0;
    projects.forEach((p) => {
      if (p.status !== 'complete') active++;
      p.actions.forEach((a) => {
        if (a.done) return;
        open++;
        if (a.end < t) overdue++;
        else if (a.end <= week) dueWeek++;
      });
    });
    const stat = (value, label, alert) =>
      `<div class="stat${alert ? ' is-alert' : ''}"><span class="stat-value">${value}</span><span class="stat-label">${label}</span></div>`;
    return `<section class="summary" aria-label="Overview">
      ${stat(active, 'Active projects')}
      ${stat(open, 'Open actions')}
      ${stat(overdue, 'Overdue actions', overdue > 0)}
      ${stat(dueWeek, 'Due in next 7 days')}
    </section>`;
  }

  function toolbarHtml(projects) {
    const counts = { all: projects.length };
    data.STATUSES.forEach((s) => { counts[s.key] = projects.filter((p) => p.status === s.key).length; });
    const chip = (key, label) =>
      `<button class="chip" type="button" data-filter="${key}" data-key="filter-${key}" aria-pressed="${filter === key}">
        ${label}<span class="count">${counts[key]}</span></button>`;
    return `<div class="view-toolbar">
      <div class="chips" role="group" aria-label="Filter by status">
        ${chip('all', 'All')}${data.STATUSES.map((s) => chip(s.key, s.label)).join('')}
      </div>
      <span class="toolbar-spacer"></span>
      <label class="inline-label">Sort
        <select class="select" id="dash-sort" data-key="sort">
          <option value="deadline"${sort === 'deadline' ? ' selected' : ''}>Next deadline</option>
          <option value="priority"${sort === 'priority' ? ' selected' : ''}>Priority</option>
          <option value="newest"${sort === 'newest' ? ' selected' : ''}>Newest</option>
          <option value="name"${sort === 'name' ? ' selected' : ''}>Name</option>
        </select>
      </label>
    </div>`;
  }

  function cardHtml({ p, s }) {
    let next;
    if (s.next) {
      const due = data.dueLabel(s.next.end);
      next = `<div class="next">
        <span class="next-label">Next action</span>
        <span class="next-title"><span class="mono">${esc(s.next.id)}</span> ${esc(s.next.title)}</span>
        <span class="due ${due.tone}">${due.text}</span>
      </div>`;
    } else {
      next = `<div class="next next-empty">
        <span class="next-label">Next action</span>
        <span class="next-title">${s.total ? 'All actions closed' : 'No actions yet'}</span>
      </div>`;
    }
    const range = s.start ? `${D.fmtDate(s.start)} – ${D.fmtDate(s.end)}` : 'No dates yet';

    return `<article class="pcard" data-status="${p.status}">
      <div class="pcard-top">
        <span class="mono pid">${esc(p.id)}</span>
        ${p.wip && p.wip.slot ? `<span class="wip-badge" title="Work in progress flag ${p.wip.slot}">${Hub.wip ? Hub.wip.ICON : ''}WIP ${p.wip.slot}</span>` : ''}
        <span class="pill">${data.statusLabel(p.status)}</span>
      </div>
      <h3 class="pcard-title"><button class="stretch" type="button" data-open="${esc(p.id)}" data-key="open-${esc(p.id)}">${esc(p.name)}</button></h3>
      ${p.description ? `<p class="pcard-desc">${esc(p.description)}</p>` : ''}
      <dl class="pcard-metrics">
        <div><dt>Open actions</dt><dd>${s.open}</dd></div>
        <div><dt>Closed actions</dt><dd>${s.closed}</dd></div>
        <div class="${s.overdue ? 'is-overdue' : ''}"><dt>Overdue</dt><dd>${s.overdue}</dd></div>
      </dl>
      ${next}
      <div class="pcard-progress">
        <div class="progress" role="progressbar" aria-label="${esc(p.name)} progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${s.progress}"><span style="width:${s.progress}%"></span></div>
        <span>${s.progress}%</span>
      </div>
      <div class="pcard-foot">
        <span title="First action start to last action end">${range}</span>
        ${p.targetDate ? `<span>Target ${D.fmtDate(p.targetDate)}</span>` : ''}
        <span class="prio prio-${p.priority.toLowerCase()}">${p.priority}</span>
      </div>
    </article>`;
  }

  function render() {
    const projects = data.projects();
    let html = summaryHtml(projects);

    if (!projects.length) {
      html += `<div class="empty">
        <h2>No projects yet</h2>
        <p>${PM.config.sample
          ? 'Create your first project, or load a few sample projects to see how the dashboard, Gantt chart and Kanban board work.'
          : 'Create your first project. Each project gets its own actions, and shows up on the Gantt chart and Kanban board.'}</p>
        <div class="btn-row">
          <button class="btn btn-primary" type="button" data-cmd="new" data-key="empty-new">New project</button>
          ${PM.config.sample ? '<button class="btn" type="button" data-cmd="sample" data-key="empty-sample">Load sample projects</button>' : ''}
        </div>
      </div>`;
      PM.util.renderKeepFocus(root, html);
      return;
    }

    html += toolbarHtml(projects);
    const items = projects
      .filter((p) => filter === 'all' || p.status === filter)
      .map((p) => ({ p, s: data.projectStats(p) }))
      .sort(SORTS[sort]);

    html += items.length
      ? `<div class="pgrid">${items.map(cardHtml).join('')}</div>`
      : `<div class="empty"><p>No projects in ${data.statusLabel(filter)}.</p></div>`;

    PM.util.renderKeepFocus(root, html);
  }

  root.addEventListener('click', (e) => {
    const open = e.target.closest('[data-open]');
    if (open) return PM.ui.openProject(open.dataset.open);
    const chip = e.target.closest('[data-filter]');
    if (chip) { filter = chip.dataset.filter; return render(); }
    const cmd = e.target.closest('[data-cmd]');
    if (cmd && cmd.dataset.cmd === 'new') PM.ui.newProject();
    if (cmd && cmd.dataset.cmd === 'sample') {
      data.loadSample();
      PM.ui.toast('Loaded 6 sample projects. Delete them any time from each project’s Edit menu.');
    }
  });

  root.addEventListener('change', (e) => {
    if (e.target.id === 'dash-sort') { sort = e.target.value; render(); }
  });

  PM.views.projects = { render };
})();
