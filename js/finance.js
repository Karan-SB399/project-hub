/* Finance page: net worth header and the overview tiles (Stocks program, Haroun Education). */
(() => {
  'use strict';
  if (!PM.ready) return;
  const { data } = PM;
  const D = data.dates;
  const F = window.FINANCE;
  const esc = Hub.escapeHtml;

  const ICONS = {
    stocks: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 6-7"/><path d="M16 7h4v4"/></svg>',
    book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5V5a2 2 0 0 1 2-2h14v15H6.5A2.5 2.5 0 0 0 4 20.5 2.5 2.5 0 0 0 6.5 23H20v-5"/><path d="M8 7h8M8 11h5"/></svg>',
    arrow: '<svg viewBox="0 0 48 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12h42M36 4l8 8-8 8"/></svg>',
  };

  /* ---------- Net worth ---------- */

  const nwEl = document.getElementById('networth');
  const nwDialog = document.getElementById('networth-dialog');
  const nwForm = document.getElementById('networth-form');

  function renderNetWorth() {
    const nw = F.netWorth(data.portfolio());
    const pct = nw.goal > 0 ? Math.max(0, Math.min(100, (nw.current / nw.goal) * 100)) : 0;
    const toGo = Math.max(0, nw.goal - nw.current);
    const h = nw.history || [];
    let change = '';
    if (h.length >= 2) {
      const diff = h[h.length - 1].value - h[h.length - 2].value;
      const tone = diff >= 0 ? 'up' : 'down';
      change = `<span class="nw-change ${tone}">${diff >= 0 ? '+' : '−'}${F.money(Math.abs(diff))} since ${D.fmtDate(h[h.length - 2].date)}</span>`;
    }
    const updated = h.length ? ` · Updated ${D.fmtDate(h[h.length - 1].date, true)}` : '';

    nwEl.innerHTML = `
      <div class="nw-main">
        <span class="nw-label">Net worth</span>
        <p class="nw-values">
          <span class="nw-current" title="Current net worth">${F.money(nw.current)}</span>
          <span class="nw-arrow">${ICONS.arrow}<span class="visually-hidden">to goal of</span></span>
          <span class="nw-goal" title="Goal">${F.money(nw.goal)}</span>
        </p>
      </div>
      <div class="nw-side">
        <div class="progress nw-bar" role="progressbar" aria-label="Progress to net worth goal"
          aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct)}"><span style="width:${pct}%"></span></div>
        <p class="nw-meta"><strong>${pct.toFixed(1)}%</strong> of goal · ${toGo ? F.money(toGo) + ' to go' : 'Goal reached 🎉'}${updated} ${change}</p>
      </div>
      <button class="btn" type="button" id="nw-edit">Update</button>`;
  }

  nwEl.addEventListener('click', (e) => {
    if (!e.target.closest('#nw-edit')) return;
    const nw = F.netWorth(data.portfolio());
    nwForm.current.value = nw.current;
    nwForm.goal.value = nw.goal;
    nwDialog.showModal();
    nwForm.current.select();
  });

  nwForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const current = Number(nwForm.current.value);
    const goal = Number(nwForm.goal.value);
    if (!Number.isFinite(current) || !Number.isFinite(goal) || goal <= 0) return;
    const nw = F.netWorth(data.portfolio());
    const changed = current !== nw.current || !nw.history.length;
    nw.current = Math.round(current);
    nw.goal = Math.round(goal);
    if (changed) {
      const t = D.today();
      const last = nw.history[nw.history.length - 1];
      if (last && last.date === t) last.value = nw.current; // one entry per day
      else nw.history.push({ date: t, value: nw.current });
    }
    data.save('portfolio');
    nwDialog.close();
    document.getElementById('nw-edit').focus();
  });

  document.getElementById('nw-cancel').addEventListener('click', () => nwDialog.close());
  PM.util.bindBackdropClose(nwDialog);

  /* ---------- Overview tiles ---------- */

  const root = document.getElementById('view-overview');

  function stocksTile() {
    const all = data.projects().filter((p) => p.program === 'stocks');
    const t = D.today();
    let open = 0;
    let overdue = 0;
    let next = null;
    all.forEach((p) => p.actions.forEach((a) => {
      if (a.done) return;
      open++;
      if (a.end < t) overdue++;
      if (!next || a.end < next.a.end) next = { a, p };
    }));
    const counts = data.STATUSES.map((s) => ({ s, n: all.filter((p) => p.status === s.key).length }));
    const bar = all.length
      ? counts.filter((c) => c.n).map((c) =>
        `<span data-status="${c.s.key}" style="flex:${c.n}" title="${c.s.label}: ${c.n}"></span>`).join('')
      : '<span class="empty-seg"></span>';
    const legend = counts.map((c) =>
      `<li data-status="${c.s.key}"><i></i>${c.s.label} <strong>${c.n}</strong></li>`).join('');
    const due = next ? data.dueLabel(next.a.end) : null;
    const watch = (data.portfolio().watchlist || []).slice(0, 6);

    return `<article class="ftile" style="--accent:#1d9a6c">
      <div class="ftile-head">
        <span class="card-icon">${ICONS.stocks}</span>
        <div>
          <p class="ftile-kind">Program</p>
          <h2><a class="ftile-link" href="finance-stocks.html">Stocks</a></h2>
        </div>
        <span class="open-hint" aria-hidden="true">Open &rarr;</span>
      </div>
      <p class="ftile-desc">Investing projects, plus stock news from Yahoo Finance.</p>
      <div class="status-bar" aria-hidden="true">${bar}</div>
      <ul class="status-legend">${legend}</ul>
      <dl class="pcard-metrics">
        <div><dt>Projects</dt><dd>${all.length}</dd></div>
        <div><dt>Open actions</dt><dd>${open}</dd></div>
        <div class="${overdue ? 'is-overdue' : ''}"><dt>Overdue</dt><dd>${overdue}</dd></div>
      </dl>
      <div class="next${next ? '' : ' next-empty'}">
        <span class="next-label">Next action</span>
        ${next
          ? `<span class="next-title">${esc(next.a.title)} <span class="muted">· ${esc(next.p.name)}</span></span>
             <span class="due ${due.tone}">${due.text}</span>`
          : `<span class="next-title">${all.length ? 'No open actions' : 'No projects yet'}</span>`}
      </div>
      ${watch.length ? `<div class="ticker-row" aria-label="Watchlist">${watch.map((s) => `<span class="ticker">${esc(s)}</span>`).join('')}</div>` : ''}
    </article>`;
  }

  function educationTile() {
    const edu = F.education(data.portfolio());
    const cur = F.currentModule(edu);
    const queue = F.queuedModules(edu);
    let body;
    if (cur) {
      const s = F.moduleStats(cur);
      body = `<p class="ftile-eyebrow">Currently learning</p>
        <p class="ftile-course">${esc(cur.title)}</p>
        <div class="pcard-progress">
          <div class="progress" role="progressbar" aria-label="Course progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${s.percent}"><span style="width:${s.percent}%"></span></div>
          <span>${s.percent}%</span>
        </div>
        <dl class="pcard-metrics">
          <div><dt>Chapters done</dt><dd>${s.done}/${s.total}</dd></div>
          <div><dt>Time left</dt><dd>≈ ${F.duration(s.remainingMin)}</dd></div>
          <div><dt>Up next</dt><dd>${queue.length}</dd></div>
        </dl>
        ${queue.length ? `<p class="ftile-next">Then: <strong>${esc(queue[0].title)}</strong>${queue.length > 1 ? ` and ${queue.length - 1} more` : ''}</p>` : ''}`;
    } else {
      body = `<div class="next next-empty"><span class="next-label">Currently learning</span>
        <span class="next-title">Nothing yet. Open to choose the module you’re focusing on.</span></div>`;
    }
    return `<article class="ftile" style="--accent:#8b5cf6">
      <div class="ftile-head">
        <span class="card-icon">${ICONS.book}</span>
        <div>
          <p class="ftile-kind">Learning</p>
          <h2><a class="ftile-link" href="education.html">Haroun Education</a></h2>
        </div>
        <span class="open-hint" aria-hidden="true">Open &rarr;</span>
      </div>
      <p class="ftile-desc">One module at a time: track chapters, time left and why it matters.</p>
      ${body}
    </article>`;
  }

  function render() {
    root.innerHTML = `<div class="ftiles">${stocksTile()}${educationTile()}</div>`;
  }

  PM.views.overview = { render };
  // pm-app re-renders the views and reloads the page if the portfolio was deleted elsewhere.
  data.onChange((source) => { if (source !== 'missing') renderNetWorth(); });
  renderNetWorth();
})();
