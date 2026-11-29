/*
 * Backup and restore: copy everything this browser has saved into a .json file, and load such a file
 * back in to carry on where you left off (on this device or another one).
 *
 * File format:
 *   { app: 'portfolio-hub', version: 1, exportedAt: ISO date-time,
 *     data: { 'hub.portfolios.v1': [...], 'hub.goals.v1': {...}, 'pm.gantt.prefs': {...}, 'hub.gantt.prefs': {...} } }
 *
 * Restoring replaces everything. The data it replaces is kept first (hub.backup.undo), so the last
 * restore can be undone. Nothing is ever sent anywhere: files are made and read in the browser.
 */
(() => {
  'use strict';
  const Hub = window.Hub;
  const esc = Hub.escapeHtml;

  const APP = 'portfolio-hub';
  const VERSION = 1;
  const KEYS = ['hub.portfolios.v1', 'hub.goals.v1', 'hub.actionlog.v1', 'pm.gantt.prefs', 'hub.gantt.prefs'];
  const UNDO_KEY = 'hub.backup.undo';
  const LAST_KEY = 'hub.backup.last'; // when a backup was last downloaded
  const NOTICE_KEY = 'hub.backup.notice'; // message to show once after the page reloads

  const opener = document.getElementById('backup-btn');
  if (!opener) return;

  const get = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const fmtWhen = (iso) => {
    const d = new Date(iso);
    return isNaN(d) ? 'an unknown date' : d.toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  };

  /* ---------- Reading and writing ---------- */

  function snapshot() {
    const data = {};
    KEYS.forEach((k) => {
      const raw = get(k);
      if (raw === null) return;
      try { data[k] = JSON.parse(raw); } catch (e) { /* unreadable entry: leave it out */ }
    });
    data['hub.portfolios.v1'] = Hub.load(); // includes the starting portfolios if nothing was saved yet
    return { app: APP, version: VERSION, exportedAt: new Date().toISOString(), data };
  }

  // Throws a message for the user if the file can't be restored.
  function validate(file) {
    if (!file || typeof file !== 'object' || file.app !== APP) {
      throw new Error('This file isn’t a Portfolio Hub backup.');
    }
    if (typeof file.version !== 'number' || file.version < 1) throw new Error('This backup file is damaged (no version).');
    if (file.version > VERSION) throw new Error('This backup was made by a newer version of Portfolio Hub. Update the site, then try again.');
    const d = file.data;
    if (!d || typeof d !== 'object') throw new Error('This backup file is damaged (no data).');
    const pfs = d['hub.portfolios.v1'];
    const ids = new Set();
    const okPortfolio = (p) => p && typeof p === 'object' && typeof p.id === 'string' && p.id &&
      (p.projects === undefined || Array.isArray(p.projects)) && !ids.has(p.id) && ids.add(p.id);
    if (!Array.isArray(pfs) || !pfs.every(okPortfolio)) throw new Error('The portfolios in this backup are damaged.');
    const goals = d['hub.goals.v1'];
    if (goals !== undefined && !(goals && typeof goals === 'object' && Array.isArray(goals.goals))) {
      throw new Error('The daily goals in this backup are damaged.');
    }
    const log = d['hub.actionlog.v1'];
    if (log !== undefined && !(log && typeof log === 'object' && Array.isArray(log.items))) {
      throw new Error('The action log in this backup is damaged.');
    }
    return file;
  }

  function summary(file) {
    const pfs = file.data['hub.portfolios.v1'];
    const projects = pfs.reduce((n, p) => n + (p.projects || []).length, 0);
    const g = file.data['hub.goals.v1'];
    const goals = g ? g.goals.filter((x) => x && !x.removedAt).length : 0;
    const log = file.data['hub.actionlog.v1'];
    const logOpen = log ? log.items.filter((x) => x && !x.done).length : 0;
    const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
    return {
      when: fmtWhen(file.exportedAt),
      text: `${plural(pfs.length, 'portfolio')}, ${plural(projects, 'project')}, ${plural(logOpen, 'open logged action')}, ${plural(goals, 'daily goal')}`,
    };
  }

  // Replace everything with the file's data. keepUndo: save the current data first so it can be undone.
  function apply(file, keepUndo, notice) {
    try {
      if (keepUndo) localStorage.setItem(UNDO_KEY, JSON.stringify({ savedAt: new Date().toISOString(), backup: snapshot() }));
      else localStorage.removeItem(UNDO_KEY);
      KEYS.forEach((k) => {
        if (k in file.data) localStorage.setItem(k, JSON.stringify(file.data[k]));
        else localStorage.removeItem(k);
      });
      try { sessionStorage.setItem(NOTICE_KEY, notice); } catch (e) { /* no notice then */ }
    } catch (e) {
      showMsg('Couldn’t save to this browser (storage is full or blocked). Nothing was changed.', true);
      return;
    }
    location.reload();
  }

  function download() {
    const file = snapshot();
    const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `portfolio-hub-backup-${file.exportedAt.slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    try { localStorage.setItem(LAST_KEY, file.exportedAt); } catch (e) { /* ignore */ }
    renderInfo();
    showMsg('Backup downloaded. Keep the file somewhere safe, such as a cloud folder.');
  }

  /* ---------- Window ---------- */

  const dialog = document.createElement('dialog');
  dialog.className = 'modal backup-dialog';
  dialog.id = 'backup-dialog';
  dialog.setAttribute('aria-labelledby', 'backup-title');
  dialog.innerHTML = `
    <div class="backup">
      <h2 id="backup-title">Backup</h2>
      <p class="backup-lede">Everything you enter is saved only in this browser. Download a backup file to keep a copy,
        and restore it to pick up where you left off here or on another device.</p>

      <section class="backup-section" aria-labelledby="bk-dl-title">
        <h3 id="bk-dl-title">Download a backup</h3>
        <p class="muted" id="bk-last"></p>
        <button class="btn btn-primary" type="button" id="bk-download">Download backup</button>
      </section>

      <section class="backup-section" aria-labelledby="bk-rs-title">
        <h3 id="bk-rs-title">Restore from a backup</h3>
        <p class="muted">Replaces everything in this browser with the backup: portfolios, projects, net worth,
          education, the action log, daily goals and Shortcake.</p>
        <input type="file" id="bk-file" accept=".json,application/json" hidden>
        <button class="btn" type="button" id="bk-choose">Choose backup file…</button>
        <div class="backup-preview" id="bk-preview" hidden>
          <p id="bk-preview-text"></p>
          <div class="backup-row">
            <button class="btn btn-danger" type="button" id="bk-confirm">Replace my data</button>
            <button class="btn" type="button" id="bk-discard">Cancel</button>
          </div>
        </div>
      </section>

      <section class="backup-section" id="bk-undo" hidden aria-labelledby="bk-undo-title">
        <h3 id="bk-undo-title">Undo the last restore</h3>
        <p class="muted" id="bk-undo-text"></p>
        <button class="btn" type="button" id="bk-undo-btn">Undo restore</button>
      </section>

      <p class="backup-msg" id="bk-msg" role="status" aria-live="polite"></p>

      <div class="modal-actions">
        <span class="spacer"></span>
        <button class="btn" type="button" id="bk-close">Close</button>
      </div>
    </div>`;
  document.body.appendChild(dialog);

  const $ = (id) => dialog.querySelector('#' + id);
  let pending = null; // a checked backup file waiting for "Replace my data"

  function showMsg(text, isError) {
    const el = $('bk-msg');
    el.textContent = text;
    el.classList.toggle('is-error', !!isError);
  }

  function readUndo() {
    try {
      const u = JSON.parse(get(UNDO_KEY) || 'null');
      return u && u.backup ? u : null;
    } catch (e) { return null; }
  }

  function renderInfo() {
    const last = get(LAST_KEY);
    $('bk-last').textContent = last ? `Last downloaded ${fmtWhen(last)}.` : 'You haven’t downloaded a backup yet.';
    const undo = readUndo();
    $('bk-undo').hidden = !undo;
    if (undo) $('bk-undo-text').textContent = `Puts back the data this browser had before your restore on ${fmtWhen(undo.savedAt)}.`;
  }

  function clearPending() {
    pending = null;
    $('bk-preview').hidden = true;
    $('bk-file').value = '';
  }

  opener.addEventListener('click', () => {
    clearPending();
    showMsg('');
    renderInfo();
    dialog.showModal();
    $('bk-download').focus();
  });

  $('bk-download').addEventListener('click', download);
  $('bk-choose').addEventListener('click', () => $('bk-file').click());

  $('bk-file').addEventListener('change', () => {
    const f = $('bk-file').files[0];
    if (!f) return;
    clearPending();
    const reader = new FileReader();
    reader.onerror = () => showMsg('Couldn’t read that file.', true);
    reader.onload = () => {
      try {
        let parsed;
        try { parsed = JSON.parse(reader.result); } catch (e) { throw new Error('This file isn’t a Portfolio Hub backup (it isn’t valid JSON).'); }
        pending = validate(parsed);
      } catch (err) {
        showMsg(err.message, true);
        $('bk-choose').focus();
        return;
      }
      const s = summary(pending);
      $('bk-preview-text').innerHTML = `<strong>${esc(f.name)}</strong><br>Made ${esc(s.when)}: ${esc(s.text)}.<br>` +
        'This replaces everything currently in this browser. You can undo it afterwards.';
      $('bk-preview').hidden = false;
      showMsg('');
      $('bk-discard').focus();
    };
    reader.readAsText(f);
  });

  $('bk-confirm').addEventListener('click', () => {
    if (pending) apply(pending, true, `Backup restored (made ${summary(pending).when}).`);
  });
  $('bk-discard').addEventListener('click', () => { clearPending(); $('bk-choose').focus(); });

  $('bk-undo-btn').addEventListener('click', () => {
    const undo = readUndo();
    if (!undo) { renderInfo(); return; }
    try { validate(undo.backup); } catch (e) { showMsg('The saved copy can’t be restored.', true); return; }
    apply(undo.backup, false, 'Restore undone. Your earlier data is back.');
  });

  $('bk-close').addEventListener('click', () => dialog.close());
  let downOnBackdrop = false;
  dialog.addEventListener('pointerdown', (e) => { downOnBackdrop = e.target === dialog; });
  dialog.addEventListener('click', (e) => {
    if (downOnBackdrop && e.target === dialog) dialog.close();
    downOnBackdrop = false;
  });
  dialog.addEventListener('close', () => opener.focus());

  /* ---------- After a restore ---------- */

  let notice = null;
  try { notice = sessionStorage.getItem(NOTICE_KEY); sessionStorage.removeItem(NOTICE_KEY); } catch (e) { /* ignore */ }
  const toastEl = document.getElementById('toast');
  if (notice && toastEl) {
    toastEl.innerHTML = `<span>${esc(notice)}</span>`;
    toastEl.classList.add('show');
    setTimeout(() => toastEl.classList.remove('show'), 6000);
  }

  window.Backup = { snapshot, validate, KEYS }; // for testing
})();
