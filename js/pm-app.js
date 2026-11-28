/* App shell: view switching, project form, project detail panel, toasts. */
(() => {
  'use strict';
  const { data } = PM;
  const D = data.dates;
  const esc = Hub.escapeHtml;

  // Each page sets window.PM_CONFIG (portfolio, columns, auto actions, programs, views).
  const CFG = Object.assign({
    portfolioIds: ['project-management-career'],
    views: ['projects', 'gantt', 'kanban'],
    sample: false,
  }, window.PM_CONFIG || {});
  PM.config = CFG;

  const urlId = new URLSearchParams(location.search).get('id');
  const portfolio = data.init(urlId ? [urlId] : CFG.portfolioIds, CFG);

  if (!portfolio) {
    document.getElementById('pm-title').textContent = 'Portfolio not found';
    document.querySelectorAll('.pm-actions, .pm-extra').forEach((el) => { el.hidden = true; });
    document.getElementById('view-' + CFG.views[0]).innerHTML =
      '<div class="empty"><p>This portfolio was deleted or renamed. Go back to All portfolios to pick another.</p></div>';
    PM.ready = false;
    return;
  }
  PM.ready = true;

  const pageTitle = CFG.title || portfolio.name;
  document.title = `${pageTitle} · Portfolio Hub`;
  document.getElementById('pm-title').textContent = pageTitle;

  /* ---------- Toast ---------- */

  const toastEl = document.getElementById('toast');
  const projectDialog = document.getElementById('project-dialog');
  const drawer = document.getElementById('drawer');
  let toastTimer = null;

  function hideToast() {
    toastEl.classList.remove('show');
  }

  // action: optional { label, run } shown as a button (e.g. Undo).
  function toast(message, action) {
    // A modal dialog makes the rest of the page inert, so show the toast inside the top dialog.
    const host = projectDialog.open ? projectDialog : drawer.open ? drawer : document.body;
    if (toastEl.parentNode !== host) host.appendChild(toastEl);
    toastEl.innerHTML = `<span>${esc(message)}</span>` +
      (action ? `<button class="toast-btn" type="button">${esc(action.label)}</button>` : '');
    if (action) {
      toastEl.querySelector('button').addEventListener('click', () => {
        action.run();
        hideToast();
      });
    }
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, action ? 8000 : 5000);
  }

  function announceAdded(added, prefix) {
    const parts = [];
    if (prefix) parts.push(prefix);
    if (added && added.length) {
      parts.push(`Added ${added.length === 1 ? 'action' : added.length + ' actions'}: ${added.map((a) => a.title).join(', ')}`);
    }
    if (parts.length) toast(parts.join('. '));
  }

  /* ---------- Views ---------- */

  const VIEWS = CFG.views;
  const currentView = () => {
    const v = location.hash.slice(1);
    return VIEWS.includes(v) ? v : VIEWS[0];
  };

  function showView() {
    const v = currentView();
    VIEWS.forEach((k) => { document.getElementById('view-' + k).hidden = k !== v; });
    document.querySelectorAll('[data-view]').forEach((a) => {
      if (a.dataset.view === v) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    PM.views[v].render();
  }

  window.addEventListener('hashchange', showView);

  data.onChange((source) => {
    if (source === 'missing') { location.reload(); return; } // portfolio deleted in another tab
    PM.views[currentView()].render();
    refreshDrawer(source);
  });

  /* ---------- Project form (create / edit) ---------- */

  const form = document.getElementById('project-form');
  const pfStatus = document.getElementById('pf-status');
  const pfPriority = document.getElementById('pf-priority');
  const pfHint = document.getElementById('pf-hint');
  const pfDelete = document.getElementById('pf-delete');
  let editingId = null;
  let confirmingDelete = false;

  pfStatus.innerHTML = data.STATUSES.map((s) => `<option value="${s.key}">${s.label}</option>`).join('');
  pfPriority.innerHTML = data.PRIORITIES.map((p) => `<option value="${p}">${p}</option>`).join('');

  // Program picker: only on pages that show several programs together.
  const pfProgram = document.getElementById('pf-program');
  const showProgram = !!(pfProgram && data.PROGRAMS.length && !data.SCOPE);
  if (showProgram) {
    pfProgram.innerHTML = data.PROGRAMS.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');
    document.getElementById('pf-program-field').hidden = false;
  }

  function updateHint() {
    const p = editingId ? data.getProject(editingId) : null;
    const status = pfStatus.value;
    const templates = data.AUTO_ACTIONS[status] || [];
    if (p && p.status === status) { pfHint.textContent = ''; return; }
    const existing = new Set((p ? p.actions : []).map((a) => a.title.trim().toLowerCase()));
    const toAdd = templates.filter((t) => !existing.has(t.title.toLowerCase())).map((t) => t.title);
    pfHint.textContent = toAdd.length
      ? `${data.statusLabel(status)} will add: ${toAdd.join(', ')}.`
      : '';
  }

  function resetDelete() {
    confirmingDelete = false;
    pfDelete.textContent = 'Delete project';
  }

  function openProjectForm(id) {
    const p = id ? data.getProject(id) : null;
    editingId = p ? p.id : null;
    resetDelete();
    form.reset();
    document.getElementById('project-dialog-title').textContent = p ? `Edit ${p.id}` : 'New project';
    document.getElementById('pf-save').textContent = p ? 'Save' : 'Create project';
    pfDelete.hidden = !p;
    form.name.value = p ? p.name : '';
    form.name.setCustomValidity('');
    form.description.value = p ? p.description : '';
    form.status.value = p ? p.status : data.STATUSES[0].key;
    if (showProgram) form.program.value = p ? p.program : data.PROGRAMS[0].id;
    form.priority.value = p ? p.priority : 'Medium';
    form.targetDate.value = p ? p.targetDate || '' : '';
    updateHint();
    projectDialog.showModal();
    form.name.focus();
  }

  pfStatus.addEventListener('change', updateHint);
  form.name.addEventListener('input', () => form.name.setCustomValidity(''));

  function closeProjectForm(focusTarget) {
    projectDialog.close();
    const fallback = drawer.open
      ? drawer.querySelector('[data-key="edit"]')
      : document.getElementById('new-project-btn');
    (focusTarget || fallback || document.body).focus();
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = form.name.value.trim();
    if (!name) {
      form.name.setCustomValidity('Enter a project name');
      form.name.reportValidity();
      return;
    }
    const fields = {
      name,
      description: form.description.value.trim(),
      status: form.status.value,
      priority: form.priority.value,
      targetDate: form.targetDate.value,
    };
    if (showProgram) fields.program = form.program.value;
    if (editingId) {
      const before = data.getProject(editingId).status;
      const added = data.updateProject(editingId, fields);
      closeProjectForm();
      announceAdded(added, before !== fields.status ? `Moved to ${data.statusLabel(fields.status)}` : 'Project saved');
    } else {
      const { project, added } = data.createProject(fields);
      closeProjectForm();
      openProject(project.id); // open first so the toast is shown inside the panel, not behind it
      announceAdded(added, `Created ${project.id}`);
    }
  });

  pfDelete.addEventListener('click', () => {
    if (!confirmingDelete) {
      confirmingDelete = true;
      pfDelete.textContent = 'Confirm delete';
      pfHint.textContent = 'This deletes the project and all of its actions. Press Confirm delete to continue.';
      return;
    }
    const id = editingId;
    projectDialog.close();
    if (drawer.open) {
      // The panel's close handler hides toasts, so show this one after it has run.
      drawer.addEventListener('close', () => toast(`Deleted ${id}`), { once: true });
      drawer.close();
    } else {
      toast(`Deleted ${id}`);
    }
    data.deleteProject(id);
    document.getElementById('new-project-btn').focus();
  });

  document.getElementById('pf-cancel').addEventListener('click', () => closeProjectForm());
  PM.util.bindBackdropClose(projectDialog);
  document.getElementById('new-project-btn').addEventListener('click', () => openProjectForm(null));

  /* ---------- Project detail panel ---------- */

  const drawerBody = document.getElementById('drawer-body');
  let openId = null;
  let returnFocus = null;
  let addStart = D.today();
  let addEnd = D.today();

  const closeIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
  const trashIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>';

  function summaryHtml(p) {
    const s = data.projectStats(p);
    const next = s.next ? data.dueLabel(s.next.end) : null;
    return `<dl class="pcard-metrics drawer-stats">
        <div><dt>Open actions</dt><dd>${s.open}</dd></div>
        <div><dt>Closed actions</dt><dd>${s.closed}</dd></div>
        <div class="${s.overdue ? 'is-overdue' : ''}"><dt>Overdue</dt><dd>${s.overdue}</dd></div>
        <div><dt>Complete</dt><dd>${s.progress}%</dd></div>
      </dl>
      <div class="drawer-progress progress" role="progressbar" aria-label="Progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${s.progress}"><span style="width:${s.progress}%"></span></div>
      <p class="drawer-next">${s.next
        ? `Next: <strong>${esc(s.next.title)}</strong> <span class="due ${next.tone}">${next.text}</span>`
        : s.total ? 'All actions closed.' : 'No actions yet.'}${s.start ? ` <span class="muted">· ${D.fmtDate(s.start, true)} – ${D.fmtDate(s.end, true)}</span>` : ''}</p>`;
  }

  function actionRowHtml(a) {
    const overdue = !a.done && a.end < D.today();
    return `<li class="action-row${a.done ? ' done' : ''}${overdue ? ' overdue' : ''}" data-action="${esc(a.id)}">
      <input type="checkbox" class="check" data-field="done" data-key="${esc(a.id)}:done"
        aria-label="${esc(a.title)} complete"${a.done ? ' checked' : ''}>
      <span class="mono action-id">${esc(a.id)}</span>
      <span class="action-title-wrap">
        <input class="inline-input action-title" data-field="title" data-key="${esc(a.id)}:title"
          value="${esc(a.title)}" maxlength="80" aria-label="Action title">
        ${a.auto ? '<span class="badge-auto" title="Added automatically when the project changed status">Auto</span>' : ''}
      </span>
      <span class="action-dates">
        <input type="date" class="date-input" data-field="start" data-key="${esc(a.id)}:start" value="${a.start}" required aria-label="${esc(a.title)} start date">
        <span class="arrow" aria-hidden="true">→</span>
        <input type="date" class="date-input" data-field="end" data-key="${esc(a.id)}:end" value="${a.end}" required aria-label="${esc(a.title)} end date">
      </span>
      <button class="icon-btn action-del" type="button" data-delete data-key="${esc(a.id)}:del" aria-label="Delete ${esc(a.title)}">${trashIcon}</button>
    </li>`;
  }

  function drawerHtml(p) {
    const statusOpts = data.STATUSES.map((s) =>
      `<option value="${s.key}"${s.key === p.status ? ' selected' : ''}>${s.label}</option>`).join('');
    return `<header class="drawer-head" data-status="${p.status}">
        <div class="drawer-meta">
          <span class="mono pid">${esc(p.id)}</span>
          <span class="pill">${data.statusLabel(p.status)}</span>
          <span class="prio prio-${p.priority.toLowerCase()}">${p.priority} priority</span>
          ${p.targetDate ? `<span>Target ${D.fmtDate(p.targetDate, true)}</span>` : ''}
        </div>
        <h2 id="drawer-title">${esc(p.name)}</h2>
        ${p.description ? `<p class="drawer-desc">${esc(p.description)}</p>` : ''}
        <div class="drawer-tools">
          <label class="inline-label">Status
            <select class="select" id="drawer-status" data-key="status">${statusOpts}</select>
          </label>
          <button class="btn btn-small" type="button" data-drawer="edit" data-key="edit">Edit project</button>
          ${flagControlHtml(p)}
        </div>
        <button class="icon-btn drawer-close" type="button" data-drawer="close" data-key="close" aria-label="Close">${closeIcon}</button>
      </header>
      <div class="drawer-summary" id="drawer-summary" data-status="${p.status}">${summaryHtml(p)}</div>
      <section class="actions-section" aria-labelledby="actions-heading">
        <h3 id="actions-heading">Actions <span class="count">${p.actions.length}</span></h3>
        ${p.actions.length
          ? `<ul class="action-list">${p.actions.map(actionRowHtml).join('')}</ul>`
          : '<p class="muted empty-actions">No actions yet. Add the first one below.</p>'}
        <form class="add-action" id="add-action-form" autocomplete="off">
          <input class="text-input" name="title" placeholder="Add an action…" maxlength="80" required data-key="new-title" aria-label="New action title">
          <input type="date" class="date-input" name="start" value="${addStart}" required data-key="new-start" aria-label="New action start date">
          <input type="date" class="date-input" name="end" value="${addEnd}" required data-key="new-end" aria-label="New action end date">
          <button class="btn btn-primary" type="submit" data-key="new-add">Add</button>
        </form>
      </section>`;
  }

  // Work-in-progress flag: 3 flags shared by all portfolios; removing one needs a written reason.
  function flagControlHtml(p) {
    const W = Hub.wip;
    if (!W) return '';
    if (W.isFlagged(p)) {
      return `<button class="btn btn-small btn-wip is-on" type="button" data-drawer="unflag" data-key="wip">
        ${W.ICON} WIP flag ${p.wip.slot} · Remove…</button>`;
    }
    const free = W.freeSlots(Hub.load()).length;
    if (!free) {
      return `<button class="btn btn-small btn-wip" type="button" disabled aria-describedby="wip-full">${W.ICON} Flag as WIP</button>
        <span class="wip-note" id="wip-full">All ${W.MAX} WIP flags are in use. Remove one first.</span>`;
    }
    return `<button class="btn btn-small btn-wip" type="button" data-drawer="flag" data-key="wip">
      ${W.ICON} Flag as WIP <span class="wip-left">${free} of ${W.MAX} left</span></button>`;
  }

  function flagProject(id) {
    const p = data.getProject(id);
    if (!p) return;
    const slot = Hub.wip.flag(p, Hub.load());
    if (!slot) { toast(`All ${Hub.wip.MAX} WIP flags are in use. Remove one first.`); return; }
    data.save('project');
    toast(`${p.id} flagged as work in progress (flag ${slot} of ${Hub.wip.MAX})`);
  }

  function unflagProject(id) {
    const p = data.getProject(id);
    if (!p) return;
    Hub.wip.askReason({
      project: p,
      portfolioName: data.portfolio().name,
      onConfirm: (reason) => {
        const cur = data.getProject(id);
        if (!cur || !Hub.wip.unflag(cur, reason)) return;
        data.save('project');
        toast(`Removed WIP flag from ${cur.id}`);
      },
    });
  }

  function renderDrawer() {
    const p = data.getProject(openId);
    if (!p) return;
    // Keep anything typed into the "Add an action" row across re-renders of the same project.
    const oldForm = drawerBody.dataset.project === p.id && drawerBody.querySelector('#add-action-form');
    const draft = oldForm ? { title: oldForm.title.value, start: oldForm.start.value, end: oldForm.end.value } : null;
    const kept = PM.util.renderKeepFocus(drawerBody, drawerHtml(p));
    drawerBody.dataset.project = p.id;
    if (draft) {
      const f = drawerBody.querySelector('#add-action-form');
      f.title.value = draft.title;
      f.start.value = draft.start;
      f.end.value = draft.end;
    }
    if (!kept) drawerBody.querySelector('[data-key="new-title"]').focus();
  }

  function refreshDrawer(source) {
    if (!drawer.open || !openId) return;
    const p = data.getProject(openId);
    if (!p) { drawer.close(); return; }
    if (source === 'field') {
      document.getElementById('drawer-summary').innerHTML = summaryHtml(p);
      return;
    }
    renderDrawer();
  }

  function openProject(id) {
    if (!data.getProject(id)) return;
    openId = id;
    if (!drawer.open) returnFocus = document.activeElement;
    renderDrawer();
    if (!drawer.open) drawer.showModal();
    drawerBody.querySelector('[data-key="close"]').focus();
  }

  drawer.addEventListener('close', () => {
    // The close event arrives a moment after closing; ignore it if a project was opened again meanwhile.
    if (drawer.open) return;
    openId = null;
    hideToast();
    if (toastEl.parentNode !== document.body) document.body.appendChild(toastEl);
    // The element that opened the panel may have been re-rendered; find its replacement by key.
    let target = returnFocus;
    if (target && !document.contains(target)) {
      const key = target.getAttribute('data-key');
      target = key ? document.querySelector(`[data-key="${CSS.escape(key)}"]`) : null;
    }
    if (target && document.contains(target)) target.focus();
    returnFocus = null;
  });
  PM.util.bindBackdropClose(drawer);

  drawerBody.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-drawer]');
    if (btn && btn.dataset.drawer === 'close') return drawer.close();
    if (btn && btn.dataset.drawer === 'edit') return openProjectForm(openId);
    if (btn && btn.dataset.drawer === 'flag') return flagProject(openId);
    if (btn && btn.dataset.drawer === 'unflag') return unflagProject(openId);

    const del = e.target.closest('[data-delete]');
    if (del) {
      const pid = openId;
      const res = data.deleteAction(pid, del.closest('[data-action]').dataset.action);
      if (res) {
        toast(`Deleted ${res.action.id} ${res.action.title}`, {
          label: 'Undo',
          run: () => data.restoreAction(pid, res.action, res.index),
        });
      }
    }
  });

  drawerBody.addEventListener('change', (e) => {
    const el = e.target;
    if (el.id === 'drawer-status') {
      const added = data.setStatus(openId, el.value);
      announceAdded(added, `Moved to ${data.statusLabel(el.value)}`);
      return;
    }
    const row = el.closest('[data-action]');
    const field = el.dataset.field;
    if (!row || !field) return;
    const aid = row.dataset.action;
    const a = data.findAction(openId, aid);
    if (!a) return;

    if (field === 'done') {
      data.updateAction(openId, aid, { done: el.checked });
      return;
    }
    if (field === 'title') {
      const v = el.value.trim();
      if (!v) { el.value = a.title; return; }
      el.value = v;
      data.updateAction(openId, aid, { title: v }, 'field');
      return;
    }
    // Start / end: while the field has focus the user may still be typing (each keystroke can
    // fire `change`), so dates are committed when the field loses focus instead.
    if (document.activeElement !== el) commitDate(el);
  });

  function commitDate(el) {
    const row = el.closest('[data-action]');
    const field = el.dataset.field;
    const a = row && data.findAction(openId, row.dataset.action);
    if (!a || (field !== 'start' && field !== 'end') || el.value === a[field]) return;
    if (!D.isISO(el.value)) { el.value = a[field]; return; }
    if (field === 'end' && el.value < a.start) {
      el.value = a.end;
      toast('The end date can’t be before the start date.');
      return;
    }
    const updated = data.updateAction(openId, a.id, { [field]: el.value }, 'field');
    row.querySelector('[data-field="end"]').value = updated.end;
    row.classList.toggle('overdue', !updated.done && updated.end < D.today());
  }

  drawerBody.addEventListener('focusout', (e) => {
    if (e.target.matches('.action-row [data-field="start"], .action-row [data-field="end"]')) commitDate(e.target);
  });

  drawerBody.addEventListener('submit', (e) => {
    if (e.target.id !== 'add-action-form') return;
    e.preventDefault();
    const f = e.target;
    const title = f.title.value.trim();
    if (!title) { f.title.value = ''; f.title.reportValidity(); return; }
    addStart = D.isISO(f.start.value) ? f.start.value : D.today();
    addEnd = D.isISO(f.end.value) && f.end.value >= addStart ? f.end.value : addStart;
    data.addAction(openId, { title, start: addStart, end: addEnd });
    const input = drawerBody.querySelector('[data-key="new-title"]');
    if (input) input.focus();
  });

  /* ---------- Start ---------- */

  PM.ui = { openProject, newProject: () => openProjectForm(null), editProject: openProjectForm, toast, announceAdded };
  // Page scripts loaded after this one (e.g. finance.js) register extra views before the first render.
  document.addEventListener('DOMContentLoaded', () => {
    showView();
    // ?open=PRJ-001 (used by the home page's Kanban and Gantt) opens that project's panel.
    const params = new URLSearchParams(location.search);
    const openParam = params.get('open');
    if (openParam) {
      params.delete('open');
      const qs = params.toString();
      history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
      openProject(openParam);
    }
  });
})();
