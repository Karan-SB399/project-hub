/*
 * Haroun Education: one big dashboard for the module being learned right now,
 * with a sidebar for the current module, what's next, and what's done.
 * Clicking a sidebar item opens a window to enter that module's details.
 */
(() => {
  'use strict';
  const { data } = PM;
  const D = data.dates;
  const F = window.FINANCE;
  const esc = Hub.escapeHtml;

  const mainEl = document.getElementById('edu-main');
  const sideEl = document.getElementById('edu-side');

  if (!data.init(F.portfolioIds, F)) {
    mainEl.innerHTML = '<div class="empty"><p>The Finance portfolio was deleted or renamed. Go back to All portfolios to pick another.</p></div>';
    return;
  }

  const edu = () => F.education(data.portfolio());
  const save = () => data.save('edu');
  const findModule = (id) => edu().modules.find((m) => m.id === id) || null;

  /* ---------- Toast ---------- */

  const toastEl = document.getElementById('toast');
  const dialog = document.getElementById('module-dialog');
  let toastTimer = null;
  function toast(message) {
    const host = dialog.open ? dialog : document.body;
    if (toastEl.parentNode !== host) host.appendChild(toastEl);
    toastEl.innerHTML = `<span>${esc(message)}</span>`;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 5000);
  }

  /* ---------- Main dashboard ---------- */

  const linkIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';

  function safeUrl(u) {
    return /^https?:\/\//i.test(u || '') ? u : '';
  }

  function mainHtml() {
    const e = edu();
    const cur = F.currentModule(e);
    if (!cur) return emptyMainHtml(e);

    const s = F.moduleStats(cur);
    const url = safeUrl(cur.url);
    const chapters = cur.chapters || [];
    const allDone = s.total > 0 && s.left === 0;

    const finish = s.finish
      ? `${s.finish.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`
      : '—';
    const finishNote = s.finish
      ? `at ${cur.hoursPerWeek} h/week`
      : (s.remainingMin ? 'Set study hours per week to estimate' : allDone ? 'All chapters done' : 'Add chapter times to estimate');

    const chapterRows = chapters.map((c, i) => `
      <li class="chapter-row${c.done ? ' done' : ''}">
        <input type="checkbox" class="check" data-ch="${esc(c.id)}" data-key="ch-${esc(c.id)}"
          aria-label="${esc(c.title)} complete"${c.done ? ' checked' : ''}>
        <span class="ch-num mono">${String(i + 1).padStart(2, '0')}</span>
        <span class="ch-title">${esc(c.title)}</span>
        <span class="ch-time">${c.minutes ? F.duration(Number(c.minutes)) : ''}</span>
      </li>`).join('');

    return `
      <section class="edu-hero">
        <p class="eyebrow">Currently learning${cur.provider ? ' · ' + esc(cur.provider) : ''}</p>
        <h2 class="edu-title">${esc(cur.title)}</h2>
        <div class="edu-hero-actions">
          ${url ? `<a class="btn btn-small" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Open course ${linkIcon}</a>` : ''}
          <button class="btn btn-small" type="button" data-edit="${esc(cur.id)}" data-key="hero-edit">Edit details</button>
        </div>
      </section>

      ${cur.why
        ? `<figure class="edu-why"><figcaption>Why I’m doing this</figcaption><blockquote>${esc(cur.why)}</blockquote></figure>`
        : `<button class="edu-why edu-why-empty" type="button" data-edit="${esc(cur.id)}" data-key="why-edit">
             <span class="why-label">Why I’m doing this</span>
             <span>Add a sentence about why this course matters to you. It’ll sit here to keep you focused.</span>
           </button>`}

      <section class="edu-stats" aria-label="Progress">
        <div class="ring" style="--p:${s.percent}" role="img" aria-label="${s.percent}% of chapters complete">
          <span class="ring-value">${s.percent}%</span>
        </div>
        <div class="edu-stat">
          <span class="edu-stat-label">Chapters</span>
          <span class="edu-stat-value">${s.done} <span class="muted">complete</span></span>
          <span class="edu-stat-sub">${s.left} incomplete · ${s.total} total</span>
          <div class="ch-split" aria-hidden="true"><span style="flex:${s.done}"></span><span style="flex:${s.left}"></span></div>
        </div>
        <div class="edu-stat">
          <span class="edu-stat-label">Time remaining</span>
          <span class="edu-stat-value">≈ ${F.duration(s.remainingMin)}</span>
          <span class="edu-stat-sub">${s.totalMin ? 'of ' + F.duration(s.totalMin) + ' total' : 'Add chapter times to estimate'}</span>
        </div>
        <div class="edu-stat">
          <span class="edu-stat-label">Estimated finish</span>
          <span class="edu-stat-value">${finish}</span>
          <span class="edu-stat-sub">${finishNote}</span>
        </div>
      </section>

      ${allDone ? `<div class="edu-done-banner">
          <p><strong>Every chapter is done.</strong> Mark this module complete to move on to what’s next.</p>
          <button class="btn btn-primary" type="button" data-complete data-key="complete-banner">Mark module complete</button>
        </div>` : ''}

      <section class="edu-chapters" aria-labelledby="chapters-heading">
        <div class="edu-chapters-head">
          <h3 id="chapters-heading">Chapters</h3>
          <span class="muted">${s.done} of ${s.total} complete</span>
        </div>
        ${chapters.length
          ? `<ol class="chapter-list">${chapterRows}</ol>`
          : `<div class="empty"><p>No chapters yet.</p>
              <div class="btn-row"><button class="btn btn-primary" type="button" data-edit="${esc(cur.id)}" data-key="add-chapters">Add chapters</button></div></div>`}
        ${allDone || !chapters.length ? '' : `<div class="edu-footer">
          <button class="btn btn-small" type="button" data-complete data-key="complete">Mark module complete</button>
        </div>`}
      </section>`;
  }

  function emptyMainHtml(e) {
    const queue = F.queuedModules(e);
    const done = F.doneModules(e);
    const last = done[done.length - 1];
    return `<div class="edu-empty">
      ${last ? `<p class="eyebrow">Last completed: ${esc(last.title)}</p>` : ''}
      <h2>${queue.length ? 'Ready for the next one?' : 'What are you learning right now?'}</h2>
      <p class="muted">${queue.length
        ? `Next in line is <strong>${esc(queue[0].title)}</strong>. Start it to make it your one focus.`
        : 'Pick one module or course to focus on. You can line up what’s next in the sidebar.'}</p>
      <div class="btn-row">
        ${queue.length ? `<button class="btn btn-primary" type="button" data-start="${esc(queue[0].id)}" data-key="start-next">Start ${esc(queue[0].title)}</button>` : ''}
        <button class="btn${queue.length ? '' : ' btn-primary'}" type="button" data-add="current" data-key="add-current">Set a ${queue.length ? 'different ' : ''}current module</button>
      </div>
    </div>`;
  }

  /* ---------- Sidebar ---------- */

  function sideItem(m, extra) {
    const s = F.moduleStats(m);
    return `<button class="side-item" type="button" data-edit="${esc(m.id)}" data-key="side-${esc(m.id)}">
      ${extra || ''}
      <span class="side-item-text">
        <span class="side-item-title">${esc(m.title)}</span>
        <span class="side-item-meta">${s.total} chapter${s.total === 1 ? '' : 's'}${s.totalMin ? ' · ' + F.duration(s.totalMin) : ''}${m.completedAt ? ' · done ' + D.fmtDate(m.completedAt, true) : ''}</span>
      </span>
    </button>`;
  }

  function sideHtml() {
    const e = edu();
    const cur = F.currentModule(e);
    const queue = F.queuedModules(e);
    const done = F.doneModules(e);
    let current;
    if (cur) {
      const s = F.moduleStats(cur);
      current = `<button class="side-item side-current" type="button" data-edit="${esc(cur.id)}" data-key="side-${esc(cur.id)}">
        <span class="side-item-text">
          <span class="side-item-title">${esc(cur.title)}</span>
          <span class="side-item-meta">${s.done}/${s.total} chapters · ≈ ${F.duration(s.remainingMin)} left</span>
          <span class="progress" aria-hidden="true"><span style="width:${s.percent}%"></span></span>
        </span>
      </button>`;
    } else {
      current = '<button class="side-add" type="button" data-add="current" data-key="side-add-current">+ Set current module</button>';
    }

    return `
      <section class="side-section">
        <h2 class="side-title">Current module</h2>
        ${current}
      </section>
      <section class="side-section">
        <h2 class="side-title">Up next <span class="count">${queue.length}</span></h2>
        ${queue.length ? `<ol class="side-list">${queue.map((m, i) =>
          `<li>${sideItem(m, `<span class="side-num">${i + 1}</span>`)}</li>`).join('')}</ol>` : '<p class="muted side-empty">Nothing queued yet.</p>'}
        <button class="side-add" type="button" data-add="next" data-key="side-add-next">+ Add what’s next</button>
      </section>
      ${done.length ? `<section class="side-section">
        <details class="side-done">
          <summary class="side-title">Completed <span class="count">${done.length}</span></summary>
          <ul class="side-list">${done.slice().reverse().map((m) => `<li>${sideItem(m, '<span class="side-num side-tick">✓</span>')}</li>`).join('')}</ul>
        </details>
      </section>` : ''}`;
  }

  function render() {
    const openDetails = sideEl.querySelector('.side-done[open]');
    PM.util.renderKeepFocus(mainEl, mainHtml());
    PM.util.renderKeepFocus(sideEl, sideHtml());
    if (openDetails) {
      const d = sideEl.querySelector('.side-done');
      if (d) d.open = true;
    }
  }

  /* ---------- Module actions ---------- */

  function startModule(id) {
    const e = edu();
    const m = findModule(id);
    if (!m) return;
    const cur = F.currentModule(e);
    if (cur && cur !== m) cur.state = 'next'; // pause the current one; it goes back to the front of the queue
    m.state = 'current';
    m.startedAt = m.startedAt || D.today();
    delete m.completedAt;
    e.modules = [m].concat(cur && cur !== m ? [cur] : [], e.modules.filter((x) => x !== m && x !== cur));
    save();
    toast(`Now learning: ${m.title}${cur && cur !== m ? `. ${cur.title} moved to Up next.` : ''}`);
  }

  function completeCurrent() {
    const cur = F.currentModule(edu());
    if (!cur) return;
    cur.state = 'done';
    cur.completedAt = D.today();
    // Completed modules are kept at the end of the list, in the order they were finished.
    const e = edu();
    e.modules = e.modules.filter((x) => x !== cur).concat(cur);
    save();
    toast(`Completed ${cur.title}. Nice work!`);
    const next = mainEl.querySelector('[data-key="start-next"], [data-key="add-current"]');
    if (next) next.focus();
  }

  mainEl.addEventListener('change', (e) => {
    const id = e.target.dataset.ch;
    if (!id) return;
    const cur = F.currentModule(edu());
    const c = cur && cur.chapters.find((x) => x.id === id);
    if (!c) return;
    c.done = e.target.checked;
    if (c.done) c.doneAt = D.today();
    else delete c.doneAt;
    save();
  });

  function onClick(e) {
    const edit = e.target.closest('[data-edit]');
    if (edit) return openModule(edit.dataset.edit);
    const add = e.target.closest('[data-add]');
    if (add) return openNew(add.dataset.add);
    const start = e.target.closest('[data-start]');
    if (start) return startModule(start.dataset.start);
    if (e.target.closest('[data-complete]')) completeCurrent();
  }
  mainEl.addEventListener('click', onClick);
  sideEl.addEventListener('click', onClick);

  /* ---------- Module window (add / edit) ---------- */

  const form = document.getElementById('module-form');
  const editor = document.getElementById('ch-editor');
  const hint = document.getElementById('md-hint');
  const btn = (id) => document.getElementById(id);
  let editingId = null;
  let newState = null;
  let confirmingDelete = false;
  let opener = null;

  function chapterRowHtml(c) {
    return `<li class="ch-edit-row" data-id="${esc(c.id || '')}">
      <span class="ch-num mono"></span>
      <input class="text-input ch-title-input" value="${esc(c.title || '')}" maxlength="100" placeholder="Chapter title" aria-label="Chapter title">
      <input class="text-input ch-min" type="number" min="0" max="10000" step="5" value="${c.minutes === undefined ? 30 : esc(String(c.minutes))}" aria-label="Minutes">
      <span class="muted ch-unit">min</span>
      <button class="icon-btn ch-remove" type="button" aria-label="Remove chapter">×</button>
    </li>`;
  }

  function renumber() {
    editor.querySelectorAll('.ch-edit-row').forEach((row, i) => {
      row.querySelector('.ch-num').textContent = String(i + 1).padStart(2, '0');
      row.querySelector('.ch-title-input').setAttribute('aria-label', `Chapter ${i + 1} title`);
      row.querySelector('.ch-min').setAttribute('aria-label', `Chapter ${i + 1} minutes`);
      row.querySelector('.ch-remove').setAttribute('aria-label', `Remove chapter ${i + 1}`);
    });
  }

  function addChapterRow(c, after) {
    const tpl = document.createElement('template');
    tpl.innerHTML = chapterRowHtml(c || {}).trim();
    const row = tpl.content.firstChild;
    if (after) after.after(row);
    else editor.appendChild(row);
    renumber();
    return row;
  }

  function fillForm(m) {
    form.title.value = m ? m.title : '';
    form.provider.value = m ? m.provider || '' : '';
    form.url.value = m ? m.url || '' : '';
    form.why.value = m ? m.why || '' : '';
    form.hoursPerWeek.value = m && m.hoursPerWeek ? m.hoursPerWeek : '';
    editor.innerHTML = '';
    ((m && m.chapters) || []).forEach((c) => addChapterRow(c));
    if (!editor.children.length) addChapterRow({});
    btn('ch-paste-text').value = '';
    form.querySelector('.ch-paste').open = false;
    hint.textContent = '';
    form.title.setCustomValidity('');
  }

  const STATE_TEXT = {
    current: 'This is the module you’re focusing on now. It fills the main dashboard.',
    next: 'Queued in Up next. Start it when you finish your current module.',
    done: 'Completed.',
  };

  function showDialog() {
    opener = document.activeElement;
    dialog.showModal();
    form.title.focus();
  }

  function openModule(id) {
    const m = findModule(id);
    if (!m) return;
    editingId = id;
    newState = null;
    confirmingDelete = false;
    btn('md-delete').textContent = 'Delete';
    const queue = F.queuedModules(edu());
    btn('module-dialog-title').textContent = m.state === 'current' ? 'Current module' : m.state === 'next' ? 'Up next' : 'Completed module';
    btn('md-state').textContent = STATE_TEXT[m.state] || '';
    btn('md-delete').hidden = false;
    btn('md-start').hidden = m.state !== 'next';
    btn('md-up').hidden = !(m.state === 'next' && queue.indexOf(m) > 0);
    btn('md-reopen').hidden = m.state !== 'done';
    btn('md-save').textContent = 'Save';
    fillForm(m);
    showDialog();
  }

  function openNew(state) {
    editingId = null;
    newState = state === 'current' && !F.currentModule(edu()) ? 'current' : 'next';
    btn('module-dialog-title').textContent = newState === 'current' ? 'Set current module' : 'Add what’s next';
    btn('md-state').textContent = STATE_TEXT[newState];
    ['md-delete', 'md-start', 'md-up', 'md-reopen'].forEach((id) => { btn(id).hidden = true; });
    btn('md-save').textContent = newState === 'current' ? 'Start learning' : 'Add to Up next';
    fillForm(null);
    showDialog();
  }

  function readForm() {
    const existing = editingId ? findModule(editingId) : null;
    const doneById = new Map(((existing && existing.chapters) || []).map((c) => [c.id, c]));
    const chapters = [];
    editor.querySelectorAll('.ch-edit-row').forEach((row) => {
      const title = row.querySelector('.ch-title-input').value.trim();
      if (!title) return;
      const old = doneById.get(row.dataset.id);
      const c = {
        id: old ? old.id : F.newId('c'),
        title,
        minutes: Math.max(0, Math.round(Number(row.querySelector('.ch-min').value) || 0)),
        done: old ? !!old.done : false,
      };
      if (old && old.doneAt) c.doneAt = old.doneAt;
      chapters.push(c);
    });
    const hours = Number(form.hoursPerWeek.value);
    return {
      title: form.title.value.trim(),
      provider: form.provider.value.trim(),
      url: form.url.value.trim(),
      why: form.why.value.trim(),
      hoursPerWeek: Number.isFinite(hours) && hours > 0 ? hours : 0,
      chapters,
    };
  }

  function closeDialog(focusKey) {
    if (dialog.open) dialog.close();
    // The sidebar is re-rendered on save, so the element that opened the window may be gone.
    const byKey = (k) => k && document.querySelector(`[data-key="${CSS.escape(k)}"]`);
    const target = byKey(focusKey) ||
      (opener && document.contains(opener) ? opener : null) ||
      byKey(opener && opener.getAttribute && opener.getAttribute('data-key')) ||
      byKey(editingId && `side-${editingId}`);
    if (target) target.focus();
  }

  // Escape: close through closeDialog so focus returns to a live element.
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    closeDialog();
  });

  // Returns the form values, or null (with a message) if they aren't valid yet.
  function validForm() {
    const f = readForm();
    if (!f.title) {
      form.title.setCustomValidity('Enter the course or module title');
      form.title.reportValidity();
      return null;
    }
    if (f.url && !safeUrl(f.url)) {
      hint.textContent = 'The course link should start with https:// (or leave it empty).';
      form.url.focus();
      return null;
    }
    return f;
  }

  // The module being edited was deleted in another tab.
  function gone() {
    closeDialog();
    toast('This module was removed in another tab.');
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (editingId && !findModule(editingId)) return gone();
    const f = validForm();
    if (!f) return;
    const e2 = edu();
    let id = editingId;
    if (editingId) {
      Object.assign(findModule(editingId), f);
    } else {
      const m = Object.assign({ id: F.newId('m'), state: newState, createdAt: D.today() }, f);
      if (newState === 'current') {
        m.startedAt = D.today();
        e2.modules.unshift(m);
      } else {
        // Insert after the last queued module (before completed ones).
        const lastQueued = e2.modules.map((x) => x.state).lastIndexOf('next');
        const lastActive = Math.max(lastQueued, e2.modules.findIndex((x) => x.state === 'current'));
        e2.modules.splice(lastActive + 1, 0, m);
      }
      id = m.id;
    }
    save();
    closeDialog(`side-${id}`);
    if (!editingId) toast(newState === 'current' ? `Now learning: ${f.title}` : `Added to Up next: ${f.title}`);
  });

  form.title.addEventListener('input', () => form.title.setCustomValidity(''));

  btn('md-cancel').addEventListener('click', () => closeDialog());
  PM.util.bindBackdropClose(dialog);

  btn('md-start').addEventListener('click', () => {
    const m = findModule(editingId);
    if (!m) return gone();
    const f = validForm(); // keep anything typed before starting
    if (!f) return;
    Object.assign(m, f);
    const id = editingId;
    closeDialog();
    startModule(id);
    const focus = document.querySelector('[data-key="hero-edit"]');
    if (focus) focus.focus();
  });

  btn('md-up').addEventListener('click', () => {
    const e = edu();
    const m = findModule(editingId);
    if (!m) return gone();
    const queue = F.queuedModules(e);
    const i = queue.indexOf(m);
    if (i <= 0) return;
    const a = e.modules.indexOf(queue[i - 1]);
    const b = e.modules.indexOf(m);
    [e.modules[a], e.modules[b]] = [e.modules[b], e.modules[a]];
    save();
    if (i - 1 === 0) {
      btn('md-save').focus(); // don't hide the focused button without moving focus first
      btn('md-up').hidden = true;
    }
    toast(`Moved ${m.title} up`);
  });

  btn('md-reopen').addEventListener('click', () => {
    const m = findModule(editingId);
    if (!m) return gone();
    const f = validForm(); // keep anything typed before moving it
    if (!f) return;
    Object.assign(m, f);
    m.state = 'next';
    delete m.completedAt;
    const e = edu();
    e.modules = e.modules.filter((x) => x !== m);
    const lastActive = Math.max(e.modules.map((x) => x.state).lastIndexOf('next'), e.modules.findIndex((x) => x.state === 'current'));
    e.modules.splice(lastActive + 1, 0, m);
    save();
    closeDialog(`side-${m.id}`);
    toast(`${m.title} moved back to Up next`);
  });

  btn('md-delete').addEventListener('click', () => {
    if (!confirmingDelete) {
      confirmingDelete = true;
      btn('md-delete').textContent = 'Confirm delete';
      hint.textContent = 'This deletes the module and its chapters. Press Confirm delete to continue.';
      return;
    }
    const m = findModule(editingId);
    if (!m) return gone();
    edu().modules = edu().modules.filter((x) => x !== m);
    closeDialog('side-add-next'); // close before saving so the change isn't mistaken for another tab's
    save();
    toast(`Deleted ${m.title}`);
  });

  /* Chapter editor */

  btn('ch-add').addEventListener('click', () => {
    addChapterRow({}).querySelector('.ch-title-input').focus();
  });

  editor.addEventListener('click', (e) => {
    const rm = e.target.closest('.ch-remove');
    if (!rm) return;
    const row = rm.closest('.ch-edit-row');
    const focusTo = row.nextElementSibling || row.previousElementSibling;
    row.remove();
    renumber();
    if (focusTo) focusTo.querySelector('.ch-title-input').focus();
    else btn('ch-add').focus();
  });

  // Enter in a chapter title adds the next chapter instead of submitting the form.
  editor.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !e.target.classList.contains('ch-title-input')) return;
    e.preventDefault();
    const row = e.target.closest('.ch-edit-row');
    const next = row.nextElementSibling;
    if (next) next.querySelector('.ch-title-input').focus();
    else addChapterRow({}, row).querySelector('.ch-title-input').focus();
  });

  btn('ch-paste-add').addEventListener('click', () => {
    const lines = btn('ch-paste-text').value.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length) return;
    // Drop a single empty starter row before adding.
    editor.querySelectorAll('.ch-edit-row').forEach((row) => {
      if (!row.querySelector('.ch-title-input').value.trim() && !row.dataset.id) row.remove();
    });
    let first = null;
    lines.forEach((line) => {
      const [title, mins] = line.split('|').map((s) => s.trim());
      const minutes = Number(mins);
      const row = addChapterRow({ title, minutes: Number.isFinite(minutes) && mins !== undefined && mins !== '' ? minutes : 30 });
      first = first || row;
    });
    btn('ch-paste-text').value = '';
    first.querySelector('.ch-title-input').focus(); // move focus out before collapsing the panel
    form.querySelector('.ch-paste').open = false;
    hint.textContent = `Added ${lines.length} chapter${lines.length === 1 ? '' : 's'}. Save to keep them.`;
  });

  /* ---------- Start ---------- */

  data.onChange((source) => {
    if (source === 'missing') { location.reload(); return; } // Finance deleted in another tab
    if (dialog.open && editingId && !findModule(editingId)) {
      closeDialog();
      toast('This module was removed in another tab.');
    }
    render();
  });
  render();
})();
