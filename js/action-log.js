/*
 * Action log: small day-to-day actions that sit outside any project, listed down the left of the
 * home page from earliest to latest due date.
 *
 * Each action has a title, an optional description and a due date. A follow-up action keeps the
 * title of the action it follows, so filtering by a title shows the whole chain. Open actions also
 * feed the "Next up" list at the top of the home page (home-board.js) when they're due early enough.
 *
 * Saved under localStorage 'hub.actionlog.v1':
 *   { counter, items: [{ id: 'LOG-001', title, description, due: 'YYYY-MM-DD', createdAt,
 *                        done, doneAt?, parentId? }] }
 * Changes fire a 'hub:actions-changed' event on window.
 */
(() => {
  'use strict';
  const Hub = window.Hub;
  const esc = Hub.escapeHtml;
  const D = PM.data.dates;
  const KEY = 'hub.actionlog.v1';
  const EVENT = 'hub:actions-changed';

  /* ---------- Data ---------- */

  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (s && Array.isArray(s.items)) {
        s.items = s.items.filter((it) => it && typeof it.id === 'string' && typeof it.title === 'string' && D.isISO(it.due));
        const top = s.items.reduce((m, it) => Math.max(m, Number((/(\d+)$/.exec(it.id) || [])[1]) || 0), 0);
        s.counter = Math.max(Number(s.counter) || 0, top);
        return s;
      }
    } catch (e) { /* fall through to an empty log */ }
    return { counter: 0, items: [] };
  }

  let state = load();

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* storage unavailable */ }
    window.dispatchEvent(new Event(EVENT));
  }

  const keyOf = (title) => String(title).trim().toLowerCase();
  const byDue = (a, b) => a.due.localeCompare(b.due) || String(a.createdAt).localeCompare(String(b.createdAt)) || a.id.localeCompare(b.id);
  const find = (id) => state.items.find((it) => it.id === id) || null;
  const openItems = () => state.items.filter((it) => !it.done).sort(byDue);

  // Every title in use, with how many actions carry it: [{ key, title, count }].
  function titles() {
    const map = new Map();
    state.items.forEach((it) => {
      const k = keyOf(it.title);
      if (!map.has(k)) map.set(k, { key: k, title: it.title, count: 0 });
      map.get(k).count++;
    });
    return [...map.values()].sort((a, b) => a.title.localeCompare(b.title));
  }

  function add(fields) {
    const item = {
      id: 'LOG-' + String(++state.counter).padStart(3, '0'),
      title: fields.title,
      description: fields.description || '',
      due: fields.due,
      createdAt: D.today(),
      done: false,
    };
    if (fields.parentId) item.parentId = fields.parentId;
    state.items.push(item);
    save();
    return item;
  }

  function update(id, fields) {
    const it = find(id);
    if (!it) return null;
    Object.assign(it, fields);
    save();
    return it;
  }

  function setDone(id, done) {
    const it = find(id);
    if (!it || it.done === done) return it;
    it.done = done;
    if (done) it.doneAt = D.today();
    else delete it.doneAt;
    save();
    return it;
  }

  function remove(id) {
    const index = state.items.findIndex((it) => it.id === id);
    if (index < 0) return null;
    const [item] = state.items.splice(index, 1);
    save();
    return { item, index };
  }

  function restore(item, index) {
    if (find(item.id)) return;
    state.items.splice(Math.min(index, state.items.length), 0, item);
    save();
  }

  /* ---------- Panel ---------- */

  const root = document.getElementById('action-log');
  const toast = (msg, action) => { if (Hub.toast) Hub.toast(msg, action); };
  let filter = ''; // title key, '' = all
  let doneOpen = false;

  const ICONS = {
    plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    follow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4v7a4 4 0 0 0 4 4h9"/><path d="m15 11 4 4-4 4"/></svg>',
    edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="m13.5 6.5 4 4"/></svg>',
    log: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11"/><path d="m3.5 6 1 1 2-2M3.5 12l1 1 2-2M3.5 18l1 1 2-2"/></svg>',
  };

  function itemHtml(it) {
    const parent = it.parentId ? find(it.parentId) : null;
    let meta;
    if (it.done) {
      meta = `<span class="due">Done ${it.doneAt ? D.fmtDate(it.doneAt) : ''}</span><span class="muted">Was due ${D.fmtDate(it.due, true)}</span>`;
    } else {
      const due = PM.data.dueLabel(it.due);
      // Far-off dates already read "Due Dec 18", so only near ones get the full date beside them.
      meta = due.tone
        ? `<span class="due ${due.tone}">${due.text}</span><span class="muted">${D.fmtDate(it.due, true)}</span>`
        : `<span class="due">Due ${D.fmtDate(it.due, true)}</span>`;
    }
    return `<li class="log-item${it.done ? ' is-done' : ''}${!it.done && it.due < D.today() ? ' is-overdue' : ''}">
      <input type="checkbox" class="check" data-log-done="${esc(it.id)}" data-key="ld-${esc(it.id)}"
        aria-label="${esc(it.title)}${it.description ? ': ' + esc(it.description.slice(0, 60)) : ''} done"${it.done ? ' checked' : ''}>
      <div class="log-main">
        <button class="log-title" type="button" data-log-title="${esc(keyOf(it.title))}" data-key="lt-${esc(it.id)}"
          title="Show only “${esc(it.title)}” actions">${esc(it.title)}</button>
        ${it.parentId ? `<span class="log-fu" title="${parent ? `Follow-up to ${esc(parent.id)}, due ${esc(D.fmtDate(parent.due, true))}` : 'Follow-up'}">${ICONS.follow}Follow-up</span>` : ''}
        ${it.description ? `<p class="log-desc">${esc(it.description)}</p>` : ''}
        <div class="log-meta">${meta}</div>
      </div>
      <div class="log-btns">
        <button class="icon-btn" type="button" data-log-follow="${esc(it.id)}" data-key="lf-${esc(it.id)}"
          aria-label="Add a follow-up to ${esc(it.title)}" title="Add a follow-up">${ICONS.follow}</button>
        <button class="icon-btn" type="button" data-log-edit="${esc(it.id)}" data-key="le-${esc(it.id)}"
          aria-label="Edit ${esc(it.title)}" title="Edit">${ICONS.edit}</button>
      </div>
    </li>`;
  }

  function panelHtml() {
    const all = titles();
    if (filter && !all.some((t) => t.key === filter)) filter = '';
    const match = (it) => !filter || keyOf(it.title) === filter;
    const open = openItems().filter(match);
    const done = state.items.filter((it) => it.done && match(it))
      .sort((a, b) => String(b.doneAt).localeCompare(String(a.doneAt)) || b.id.localeCompare(a.id));
    const shownDone = filter ? done : done.slice(0, 20);
    const current = all.find((t) => t.key === filter);

    const filterHtml = all.length ? `<label class="log-filter">
        <span>Filter</span>
        <select class="select" data-log-filter data-key="log-filter">
          <option value="">All titles (${state.items.length})</option>
          ${all.map((t) => `<option value="${esc(t.key)}"${t.key === filter ? ' selected' : ''}>${esc(t.title)} (${t.count})</option>`).join('')}
        </select>
      </label>` : '';

    return `<section class="log-card" aria-labelledby="log-heading">
      <div class="log-head">
        <h2 id="log-heading">${ICONS.log}Action log</h2>
        <button class="btn btn-small" type="button" data-log-new data-key="log-new">${ICONS.plus}New</button>
      </div>
      ${filterHtml}
      ${current ? `<p class="log-filtering">Showing “${esc(current.title)}” <button type="button" class="log-clear" data-log-clear data-key="log-clear">Show all</button></p>` : ''}
      ${open.length
        ? `<ol class="log-list" aria-label="Open actions, earliest due first">${open.map(itemHtml).join('')}</ol>`
        : `<p class="log-empty">${state.items.length
          ? (filter ? 'No open actions with this title.' : 'All caught up. Nothing open.')
          : 'Keep track of day-to-day actions here: calls to return, forms to send, things to check on.'}</p>`}
      ${done.length ? `<details class="log-done"${doneOpen ? ' open' : ''}>
          <summary data-key="log-done-toggle">Done (${done.length})</summary>
          <ol class="log-list">${shownDone.map(itemHtml).join('')}</ol>
          ${shownDone.length < done.length ? `<p class="muted log-more">Showing the latest ${shownDone.length}. Filter by title to see older ones.</p>` : ''}
        </details>` : ''}
    </section>`;
  }

  function render() {
    if (!root) return;
    const kept = PM.util.renderKeepFocus(root, panelHtml());
    if (!kept) (root.querySelector('.log-list .check') || root.querySelector('[data-key="log-new"]')).focus();
  }

  if (root) {
    root.addEventListener('toggle', (e) => {
      if (e.target.classList.contains('log-done')) doneOpen = e.target.open;
    }, true);

    root.addEventListener('change', (e) => {
      if (e.target.matches('[data-log-filter]')) { filter = e.target.value; render(); return; }
      const id = e.target.dataset.logDone;
      if (!id) return;
      const it = setDone(id, e.target.checked);
      if (it && it.done) toast(`Done: ${it.title}`, { label: 'Undo', run: () => setDone(id, false) });
    });

    root.addEventListener('click', (e) => {
      const t = e.target.closest('[data-log-title]');
      if (t) {
        filter = filter === t.dataset.logTitle ? '' : t.dataset.logTitle;
        render();
        const sel = root.querySelector('[data-key="log-filter"]');
        if (sel) sel.focus();
        return;
      }
      if (e.target.closest('[data-log-clear]')) {
        filter = '';
        render();
        root.querySelector('[data-key="log-filter"]').focus();
        return;
      }
      if (e.target.closest('[data-log-new]')) return openDialog({ mode: 'new' });
      const f = e.target.closest('[data-log-follow]');
      if (f) return openDialog({ mode: 'follow', id: f.dataset.logFollow });
      const ed = e.target.closest('[data-log-edit]');
      if (ed) return openDialog({ mode: 'edit', id: ed.dataset.logEdit });
    });
  }

  /* ---------- Add / edit window ---------- */

  let dialog = null;
  let form = null;
  let editing = null; // { mode: 'new' | 'follow' | 'edit', id? }
  let confirmingDelete = false;
  let returnKey = null;

  function build() {
    dialog = document.createElement('dialog');
    dialog.className = 'modal';
    dialog.id = 'log-dialog';
    dialog.setAttribute('aria-labelledby', 'log-dialog-title');
    dialog.innerHTML = `
      <form id="log-form" method="dialog" novalidate>
        <h2 id="log-dialog-title">New action</h2>
        <p class="log-parent" id="log-parent" hidden></p>
        <label class="field">
          <span>Title</span>
          <input name="title" required maxlength="80" autocomplete="off" list="log-titles">
        </label>
        <datalist id="log-titles"></datalist>
        <label class="field">
          <span>Description</span>
          <textarea name="description" rows="3" maxlength="500" placeholder="What needs doing? (optional)"></textarea>
        </label>
        <label class="field field-narrow">
          <span>Due date</span>
          <input type="date" name="due" required>
        </label>
        <p class="field-hint" id="log-hint" aria-live="polite"></p>
        <div class="modal-actions">
          <button class="btn btn-danger" type="button" id="log-delete" hidden>Delete</button>
          <span class="spacer"></span>
          <button class="btn" type="button" id="log-cancel">Cancel</button>
          <button class="btn btn-primary" type="submit" id="log-save">Add action</button>
        </div>
      </form>`;
    document.body.appendChild(dialog);
    form = dialog.querySelector('form');
    const hint = dialog.querySelector('#log-hint');
    const del = dialog.querySelector('#log-delete');

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const title = form.title.value.trim();
      if (!title) {
        form.title.setCustomValidity('Enter a title');
        form.title.reportValidity();
        return;
      }
      if (!D.isISO(form.due.value)) {
        form.due.setCustomValidity('Choose a due date');
        form.due.reportValidity();
        return;
      }
      const fields = { title, description: form.description.value.trim(), due: form.due.value };
      let item;
      if (editing.mode === 'edit') {
        item = update(editing.id, fields);
        if (!item) { close(); toast('This action was deleted in another tab.'); return; }
        returnKey = `ld-${item.id}`;
        close();
        toast(`Saved ${item.title}`);
      } else {
        if (editing.mode === 'follow') fields.parentId = editing.id;
        item = add(fields);
        // Keep the new action visible if the list is filtered to another title.
        if (filter && filter !== keyOf(item.title)) { filter = ''; render(); }
        returnKey = `ld-${item.id}`;
        close();
        toast(`${editing.mode === 'follow' ? 'Follow-up added' : 'Added'}: ${item.title}, ${PM.data.dueLabel(item.due).text.toLowerCase()}`);
      }
    });

    form.title.addEventListener('input', () => form.title.setCustomValidity(''));
    form.due.addEventListener('input', () => form.due.setCustomValidity(''));
    dialog.querySelector('#log-cancel').addEventListener('click', () => close());

    del.addEventListener('click', () => {
      if (!confirmingDelete) {
        confirmingDelete = true;
        del.textContent = 'Confirm delete';
        hint.textContent = 'Press Confirm delete to delete this action.';
        return;
      }
      const res = remove(editing.id);
      returnKey = 'log-new';
      close();
      if (res) toast(`Deleted ${res.item.title}`, { label: 'Undo', run: () => restore(res.item, res.index) });
    });

    PM.util.bindBackdropClose(dialog);
    dialog.addEventListener('close', () => {
      if (dialog.open) return;
      const target = (returnKey && document.querySelector(`[data-key="${CSS.escape(returnKey)}"]`)) ||
        document.querySelector('[data-key="log-new"]');
      if (target) target.focus();
      returnKey = null;
    });
  }

  function close() {
    if (dialog.open) dialog.close();
  }

  // opts: { mode: 'new' | 'follow' | 'edit', id? }
  function openDialog(opts) {
    if (!dialog) build();
    const src = opts.id ? find(opts.id) : null;
    if (opts.mode !== 'new' && !src) return;
    editing = opts;
    confirmingDelete = false;
    const del = dialog.querySelector('#log-delete');
    del.textContent = 'Delete';
    del.hidden = opts.mode !== 'edit';
    dialog.querySelector('#log-hint').textContent = '';
    dialog.querySelector('#log-titles').innerHTML = titles().map((t) => `<option value="${esc(t.title)}"></option>`).join('');

    const parentNote = dialog.querySelector('#log-parent');
    const today = D.today();
    form.title.setCustomValidity('');
    form.due.setCustomValidity('');
    if (opts.mode === 'follow') {
      dialog.querySelector('#log-dialog-title').textContent = 'Add a follow-up';
      parentNote.hidden = false;
      parentNote.innerHTML = `Follows <strong>${esc(src.id)}</strong>${src.description ? `: ${esc(src.description)}` : ''} <span class="muted">(due ${esc(D.fmtDate(src.due, true))})</span>`;
      form.title.value = src.title;
      form.title.readOnly = true; // keeps the chain together under one title
      form.description.value = '';
      form.due.value = src.due > today ? src.due : today;
      dialog.querySelector('#log-save').textContent = 'Add follow-up';
    } else {
      parentNote.hidden = true;
      form.title.readOnly = false;
      dialog.querySelector('#log-dialog-title').textContent = opts.mode === 'edit' ? `Edit ${src.id}` : 'New action';
      form.title.value = src ? src.title : (filter ? (titles().find((t) => t.key === filter) || { title: '' }).title : '');
      form.description.value = src ? src.description : '';
      form.due.value = src ? src.due : today;
      dialog.querySelector('#log-save').textContent = opts.mode === 'edit' ? 'Save' : 'Add action';
    }
    returnKey = document.activeElement && document.activeElement.getAttribute
      ? document.activeElement.getAttribute('data-key') : null;
    dialog.showModal();
    (opts.mode === 'follow' ? form.description : form.title).focus();
  }

  /* ---------- Start ---------- */

  window.addEventListener(EVENT, render);
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    state = load();
    window.dispatchEvent(new Event(EVENT)); // re-renders this panel and the Next up list
  });
  window.addEventListener('pageshow', (e) => {
    if (!e.persisted) return;
    state = load();
    window.dispatchEvent(new Event(EVENT));
  });

  window.ActionLog = { KEY, EVENT, open: openItems, find, setDone, add, openDialog };
  render();
})();
