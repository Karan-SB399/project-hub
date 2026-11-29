/*
 * "Next up" on a portfolio's projects page: the 3 open actions with the earliest deadlines across
 * every project in this portfolio. Unlike the home page, no work-in-progress flag is needed.
 * Ticking one off marks the action done (with Undo); the project name opens its panel.
 */
(() => {
  'use strict';
  const root = document.getElementById('pm-next');
  if (!root) return;
  if (!PM.ready) { root.hidden = true; return; } // portfolio not found
  const data = PM.data;
  const D = data.dates;
  const esc = Hub.escapeHtml;

  const COUNT = 3;
  const PRIORITY_RANK = { High: 0, Medium: 1, Low: 2 };

  // Earliest end date first; on the same day, higher priority, then earlier start.
  function nextActions() {
    return data.projects()
      .flatMap((p) => p.actions.filter((a) => !a.done).map((a) => ({ p, a })))
      .sort((x, y) => x.a.end.localeCompare(y.a.end) ||
        (PRIORITY_RANK[x.p.priority] ?? 1) - (PRIORITY_RANK[y.p.priority] ?? 1) ||
        x.a.start.localeCompare(y.a.start) || x.a.id.localeCompare(y.a.id));
  }

  function itemHtml({ p, a }, t) {
    const due = data.dueLabel(a.end);
    return `<li class="wip-item${a.end < t ? ' is-overdue' : ''}" data-status="${esc(p.status)}">
      <input type="checkbox" class="check" data-next-done="${esc(p.id)}|${esc(a.id)}"
        data-key="${esc(`pn-${p.id}-${a.id}`)}" aria-label="Mark ${esc(a.title)} done">
      <div class="wip-item-main">
        <span class="wip-item-title">${esc(a.title)}</span>
        <span class="wip-item-meta">
          <button type="button" class="link-btn" data-next-open="${esc(p.id)}" data-key="${esc(`po-${p.id}-${a.id}`)}">${esc(p.name)}</button>
          <span><i class="pf-dot" aria-hidden="true"></i>${esc(data.statusLabel(p.status))}</span>
          <span class="mono">${esc(a.id)}</span>
        </span>
      </div>
      <div class="wip-item-due">
        <span class="due ${due.tone}">${due.text}</span>
        <span class="muted">${D.fmtDate(a.end, true)}</span>
      </div>
    </li>`;
  }

  function html() {
    const all = nextActions();
    const t = D.today();
    const overdue = all.filter(({ a }) => a.end < t).length;
    const count = all.length
      ? `${all.length} open action${all.length === 1 ? '' : 's'}${overdue ? ` · <span class="due is-overdue">${overdue} overdue</span>` : ''}`
      : '';
    const body = all.length
      ? `<ol class="wip-next">${all.slice(0, COUNT).map((n) => itemHtml(n, t)).join('')}</ol>`
      : `<div class="wip-empty"><p>${data.projects().length
        ? 'No open actions. Add the next steps to a project and the earliest ones show up here.'
        : 'Create a project and add actions to it. The next 3 deadlines show up here.'}</p></div>`;
    return `<div class="wip-head">
        <h2 id="pm-next-heading" tabindex="-1" data-key="pm-next-heading">Next up</h2>
        <span class="wip-count">${count}</span>
      </div>
      ${body}`;
  }

  function render() {
    const kept = PM.util.renderKeepFocus(root, html());
    if (!kept) (root.querySelector('.wip-next .check') || root.querySelector('#pm-next-heading')).focus();
  }

  root.addEventListener('change', (e) => {
    const cb = e.target.closest('[data-next-done]');
    if (!cb) return;
    const [pid, aid] = cb.dataset.nextDone.split('|');
    const a = data.updateAction(pid, aid, { done: true });
    if (a) {
      PM.ui.toast(`Done: ${a.title}`, { label: 'Undo', run: () => data.updateAction(pid, aid, { done: false }) });
    }
  });

  root.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-next-open]');
    if (btn) PM.ui.openProject(btn.dataset.nextOpen);
  });

  data.onChange((source) => { if (source !== 'missing') render(); });
  render();
})();
