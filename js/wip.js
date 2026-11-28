/*
 * Work-in-progress (WIP) flags, shared by every page.
 * There are 3 flags in total across all portfolios. A flag can only be removed with a written reason,
 * which is kept in the project's flag history.
 *
 * Project fields:
 *   wip:     { slot: 1|2|3, since: 'YYYY-MM-DD' }               (only while flagged)
 *   wipLog:  [{ slot, since, removed: 'YYYY-MM-DD', reason }]     (every removal, oldest first)
 *
 * This module never saves by itself: callers change the project object, then save it the way their
 * page saves projects (PM.data.save on portfolio pages).
 */
(() => {
  'use strict';
  const Hub = window.Hub;
  const esc = Hub.escapeHtml;
  const MAX = 3;
  const MIN_REASON = 10;

  const pad = (n) => String(n).padStart(2, '0');
  const today = () => {
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  const daysSince = (iso) => {
    const [y, m, d] = iso.split('-').map(Number);
    const t = new Date();
    return Math.round((Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()) - Date.UTC(y, m - 1, d)) / 864e5);
  };
  const fmt = (iso) => {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  };

  const isFlagged = (p) => !!(p && p.wip && p.wip.slot);

  // Every flagged project across all portfolios: [{ portfolio, project }], in flag order.
  function flagged(portfolios) {
    const out = [];
    portfolios.forEach((pf) => (pf.projects || []).forEach((p) => {
      if (isFlagged(p)) out.push({ portfolio: pf, project: p });
    }));
    return out.sort((a, b) => a.project.wip.slot - b.project.wip.slot);
  }

  function freeSlots(portfolios) {
    const used = new Set(flagged(portfolios).map((f) => f.project.wip.slot));
    const free = [];
    for (let i = 1; i <= MAX; i++) if (!used.has(i)) free.push(i);
    return free;
  }

  // Flags the project with the first free flag. Returns the slot, or null when all flags are in use.
  function flag(project, portfolios) {
    if (isFlagged(project)) return project.wip.slot;
    const slot = freeSlots(portfolios)[0];
    if (!slot) return null;
    project.wip = { slot, since: today() };
    return slot;
  }

  function unflag(project, reason) {
    const text = String(reason || '').trim();
    if (!isFlagged(project) || text.length < MIN_REASON) return false;
    project.wipLog = Array.isArray(project.wipLog) ? project.wipLog : [];
    project.wipLog.push({ slot: project.wip.slot, since: project.wip.since, removed: today(), reason: text });
    delete project.wip;
    return true;
  }

  // Every removal across all portfolios, newest first: [{ portfolio, project, entry }].
  function history(portfolios) {
    const out = [];
    portfolios.forEach((pf) => (pf.projects || []).forEach((p) => {
      (Array.isArray(p.wipLog) ? p.wipLog : []).forEach((entry) => out.push({ portfolio: pf, project: p, entry }));
    }));
    return out.sort((a, b) => b.entry.removed.localeCompare(a.entry.removed));
  }

  const ICON = '<svg class="flag-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4"/><path d="M5 4h12l-2.5 4L17 12H5"/></svg>';

  /* ---------- "Why are you removing this flag?" window ---------- */

  let dialog = null;
  let pending = null; // { onConfirm }
  let returnKey = null;
  let returnEl = null;
  let fallbackKey = null; // where focus goes if the opener is gone after the change

  function build() {
    dialog = document.createElement('dialog');
    dialog.className = 'modal';
    dialog.id = 'wip-dialog';
    dialog.setAttribute('aria-labelledby', 'wip-dialog-title');
    dialog.setAttribute('aria-describedby', 'wip-dialog-desc');
    dialog.innerHTML = `
      <form id="wip-form" method="dialog" novalidate>
        <h2 id="wip-dialog-title">Remove WIP flag</h2>
        <p class="wip-dialog-desc" id="wip-dialog-desc"></p>
        <label class="field">
          <span>Why are you removing this flag?</span>
          <textarea name="reason" rows="4" maxlength="500" required
            placeholder="e.g. Project is live and handed over to support."></textarea>
        </label>
        <p class="field-hint" id="wip-dialog-hint">Required. Your reason is saved in the flag history on the home page.</p>
        <div class="modal-actions">
          <span class="spacer"></span>
          <button class="btn" type="button" id="wip-cancel">Keep flag</button>
          <button class="btn btn-primary" type="submit">Remove flag</button>
        </div>
      </form>`;
    document.body.appendChild(dialog);
    const form = dialog.querySelector('form');
    const reason = form.reason;

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = reason.value.trim();
      if (text.length < MIN_REASON) {
        reason.setCustomValidity(`Write a short description of why you’re removing the flag (at least ${MIN_REASON} characters).`);
        reason.reportValidity();
        return;
      }
      const job = pending;
      pending = null;
      dialog.close();
      if (job) job.onConfirm(text);
      restoreFocus(); // now, after the page has re-rendered (the close event comes later)
    });
    reason.addEventListener('input', () => reason.setCustomValidity(''));
    dialog.querySelector('#wip-cancel').addEventListener('click', () => dialog.close());

    // Backdrop click closes only when the press also started on the backdrop.
    let downOnBackdrop = false;
    dialog.addEventListener('pointerdown', (e) => { downOnBackdrop = e.target === dialog; });
    dialog.addEventListener('click', (e) => {
      if (downOnBackdrop && e.target === dialog) dialog.close();
      downOnBackdrop = false;
    });

    dialog.addEventListener('close', () => {
      if (dialog.open) return; // late close event after the window was opened again
      pending = null;
      restoreFocus(); // Cancel / Escape / backdrop
    });
  }

  function restoreFocus() {
    if (!returnEl && !returnKey && !fallbackKey) return; // already done
    // The button that opened this may have been re-rendered; find its replacement by data-key.
    let target = returnEl && document.contains(returnEl) ? returnEl : null;
    if (!target && returnKey) target = document.querySelector(`[data-key="${CSS.escape(returnKey)}"]`);
    if (!target && fallbackKey) target = document.querySelector(`[data-key="${CSS.escape(fallbackKey)}"]`);
    if (target) target.focus();
    returnEl = null;
    returnKey = null;
    fallbackKey = null;
  }

  // opts: { project, portfolioName, onConfirm(reason), fallbackFocus?: data-key }
  function askReason(opts) {
    if (!dialog) build();
    const p = opts.project;
    if (!isFlagged(p)) return;
    const days = daysSince(p.wip.since);
    dialog.querySelector('#wip-dialog-title').textContent = `Remove WIP flag ${p.wip.slot}`;
    dialog.querySelector('#wip-dialog-desc').innerHTML =
      `<strong>${esc(p.name)}</strong>${opts.portfolioName ? ` <span class="muted">· ${esc(opts.portfolioName)}</span>` : ''}<br>` +
      `<span class="muted">Flagged since ${fmt(p.wip.since)} (${days === 0 ? 'today' : days === 1 ? '1 day' : days + ' days'}).</span>`;
    const form = dialog.querySelector('form');
    form.reason.value = '';
    form.reason.setCustomValidity('');
    pending = { onConfirm: opts.onConfirm };
    returnEl = document.activeElement;
    returnKey = returnEl && returnEl.getAttribute ? returnEl.getAttribute('data-key') : null;
    fallbackKey = opts.fallbackFocus || null;
    dialog.showModal();
    form.reason.focus();
  }

  Hub.wip = { MAX, MIN_REASON, ICON, isFlagged, flagged, freeSlots, flag, unflag, history, askReason, fmt, daysSince };
})();
