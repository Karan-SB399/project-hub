/* Kanban view: drag projects between status columns. */
(() => {
  'use strict';
  const { data } = PM;
  const esc = Hub.escapeHtml;
  const root = document.getElementById('view-kanban');
  let dragId = null;

  function cardHtml(p) {
    const s = data.projectStats(p);
    const due = s.next ? data.dueLabel(s.next.end) : null;
    return `<article class="kcard" draggable="true" tabindex="0" role="button"
        data-project="${esc(p.id)}" data-key="k-${esc(p.id)}" aria-describedby="kanban-hint">
      <div class="kcard-top">
        <span class="mono pid">${esc(p.id)}</span>
        ${p.wip && p.wip.slot ? `<span class="wip-badge" title="Work in progress flag ${p.wip.slot}">${Hub.wip ? Hub.wip.ICON : ''}WIP ${p.wip.slot}</span>` : ''}
        <span class="prio prio-${p.priority.toLowerCase()}">${p.priority}</span>
      </div>
      <h3 class="kcard-title">${esc(p.name)}</h3>
      <div class="pcard-progress">
        <div class="progress" aria-hidden="true"><span style="width:${s.progress}%"></span></div>
        <span>${s.closed}/${s.total}</span>
      </div>
      <div class="kcard-meta">
        <span>${s.open} open action${s.open === 1 ? '' : 's'}</span>
        ${due ? `<span class="due ${due.tone}">${due.text}</span>` : ''}
      </div>
    </article>`;
  }

  function columnsHtml(projects, lane) {
    return data.STATUSES.map((st) => {
      const items = projects.filter((p) => p.status === st.key);
      const label = (lane ? lane.name + ' – ' : '') + st.label;
      return `<section class="kcol" data-status="${st.key}" data-program="${lane ? esc(lane.id) : ''}" aria-label="${esc(label)}">
        <header class="kcol-head">
          <span class="dot" aria-hidden="true"></span>
          <h3>${st.label}</h3>
          <span class="count">${items.length}</span>
        </header>
        <div class="kcol-list">
          ${items.length ? items.map(cardHtml).join('') : '<p class="kcol-empty">Drop projects here</p>'}
        </div>
      </section>`;
    }).join('');
  }

  function hintHtml() {
    const rules = Object.keys(data.AUTO_ACTIONS).map((key) => {
      const titles = data.AUTO_ACTIONS[key].map((a) => `<strong>${esc(a.title)}</strong>`);
      return `Moving to <strong>${esc(data.statusLabel(key))}</strong> adds ${titles.join(', ')}.`;
    }).join(' ');
    return `<p class="view-hint">Drag a project to another column to change its status. ${rules}</p>`;
  }

  function render() {
    const projects = data.projects();
    // Programs are "ghost" groupings: a swimlane per program, with its projects underneath.
    const lanes = data.PROGRAMS.length && !data.SCOPE ? data.PROGRAMS : null;
    const board = lanes
      ? lanes.map((lane) => {
        const items = projects.filter((p) => p.program === lane.id);
        return `<section class="klane" aria-label="${esc(lane.name)} program">
          <header class="klane-head">
            <h2>${esc(lane.name)}</h2>
            <span class="klane-meta">Program · ${items.length} project${items.length === 1 ? '' : 's'}</span>
          </header>
          <div class="kanban">${columnsHtml(items, lane)}</div>
        </section>`;
      }).join('')
      : `<div class="kanban">${columnsHtml(projects, null)}</div>`;

    PM.util.renderKeepFocus(root, `
      ${hintHtml()}
      <p class="visually-hidden" id="kanban-hint">Press Enter to open the project. Press Shift with the Left or Right arrow key to move it to another column.</p>
      ${board}`);
  }

  // program: when dropped into another program's lane, the project moves to that program too.
  function move(id, status, program) {
    const p = data.getProject(id);
    if (!p) return;
    const changeProgram = !!program && p.program !== program;
    if (p.status === status && !changeProgram) return;
    const fields = { status };
    if (changeProgram) fields.program = program;
    const added = data.updateProject(id, fields);
    const where = changeProgram
      ? `${data.programName(program)} – ${data.statusLabel(status)}`
      : data.statusLabel(status);
    PM.ui.announceAdded(added, `${p.id} moved to ${where}`);
  }

  function clearDragState() {
    root.querySelectorAll('.drop-target').forEach((el) => el.classList.remove('drop-target'));
    root.querySelectorAll('.dragging').forEach((el) => el.classList.remove('dragging'));
  }

  /* ---------- Drag and drop ---------- */

  root.addEventListener('dragstart', (e) => {
    const card = e.target.closest('.kcard');
    if (!card) return;
    dragId = card.dataset.project;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', dragId);
    card.classList.add('dragging');
  });

  root.addEventListener('dragend', () => {
    dragId = null;
    clearDragState();
  });

  root.addEventListener('dragover', (e) => {
    const col = e.target.closest('.kcol');
    if (!col || !dragId) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (!col.classList.contains('drop-target')) {
      root.querySelectorAll('.drop-target').forEach((el) => el.classList.remove('drop-target'));
      col.classList.add('drop-target');
    }
  });

  root.addEventListener('dragleave', (e) => {
    const col = e.target.closest('.kcol');
    if (col && !col.contains(e.relatedTarget)) col.classList.remove('drop-target');
  });

  root.addEventListener('drop', (e) => {
    const col = e.target.closest('.kcol');
    if (!col || !dragId) return;
    e.preventDefault();
    const id = dragId;
    dragId = null;
    clearDragState();
    move(id, col.dataset.status, col.dataset.program || null);
  });

  /* ---------- Click and keyboard ---------- */

  root.addEventListener('click', (e) => {
    const card = e.target.closest('.kcard');
    if (card) PM.ui.openProject(card.dataset.project);
  });

  root.addEventListener('keydown', (e) => {
    const card = e.target.closest('.kcard');
    if (!card || e.target !== card) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      PM.ui.openProject(card.dataset.project);
    } else if (e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      const p = data.getProject(card.dataset.project);
      const i = data.STATUSES.findIndex((s) => s.key === p.status) + (e.key === 'ArrowRight' ? 1 : -1);
      if (i >= 0 && i < data.STATUSES.length) move(p.id, data.STATUSES[i].key, null);
    }
  });

  PM.views.kanban = { render };
})();
