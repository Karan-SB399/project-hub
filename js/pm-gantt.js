/*
 * Gantt view: every project is a block (summary row + its action rows),
 * all on one shared timeline so actions from every project line up.
 */
(() => {
  'use strict';
  const { data } = PM;
  const D = data.dates;
  const esc = Hub.escapeHtml;
  const root = document.getElementById('view-gantt');

  const ZOOMS = {
    day: { dw: 32, label: 'Days' },
    week: { dw: 14, label: 'Weeks' },
    month: { dw: 5, label: 'Months' },
  };
  const PREFS_KEY = 'pm.gantt.prefs';
  const prefs = loadPrefs();
  const collapsed = new Set();
  let scrollToToday = true;
  let savedScroll = { left: 0, top: 0 };
  // The timeline's first date can change between renders; scroll is kept anchored to dates.
  let renderedMin = null;
  let lastMin = null;
  let lastZoom = null;

  function loadPrefs() {
    const fallback = { zoom: 'week', hideComplete: false };
    try {
      const p = Object.assign(fallback, JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'));
      if (!ZOOMS[p.zoom]) p.zoom = 'week';
      return p;
    } catch (e) {
      return fallback;
    }
  }
  function savePrefs() {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) { /* ignore */ }
  }

  const chevron = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

  function toolbarHtml() {
    const zoomBtns = Object.keys(ZOOMS).map((k) =>
      `<button type="button" class="seg-btn" data-zoom="${k}" data-key="zoom-${k}" aria-pressed="${prefs.zoom === k}">${ZOOMS[k].label}</button>`).join('');
    return `<div class="view-toolbar">
      <div class="seg" role="group" aria-label="Zoom">${zoomBtns}</div>
      <button class="btn btn-small" type="button" data-today data-key="today">Today</button>
      <label class="check-label"><input type="checkbox" id="g-hide" data-key="hide-complete"${prefs.hideComplete ? ' checked' : ''}> Hide completed projects</label>
      <span class="toolbar-spacer"></span>
      <div class="legend" aria-hidden="true">
        <span><i class="lg-project"></i>Project span</span>
        <span><i class="lg-action"></i>Action</span>
        <span><i class="lg-done"></i>Done</span>
        <span><i class="lg-overdue"></i>Overdue</span>
        <span><i class="lg-target"></i>Target date</span>
        <span><i class="lg-today"></i>Today</span>
      </div>
    </div>`;
  }

  function chartHtml(projects) {
    const z = prefs.zoom;
    const dw = ZOOMS[z].dw;
    const t = D.today();

    // Timeline range covers every action, every target date and today, with some padding.
    let min = t;
    let max = t;
    projects.forEach((p) => {
      p.actions.forEach((a) => {
        if (a.start < min) min = a.start;
        if (a.end > max) max = a.end;
      });
      if (D.isISO(p.targetDate)) {
        if (p.targetDate < min) min = p.targetDate;
        if (p.targetDate > max) max = p.targetDate;
      }
    });
    min = D.addDays(min, -7);
    min = D.addDays(min, -((D.parseISO(min).getDay() + 6) % 7)); // back to Monday
    max = D.addDays(max, 21);
    const days = Math.ceil((D.diffDays(min, max) + 1) / 7) * 7;
    max = D.addDays(min, days - 1);
    const W = days * dw;
    renderedMin = min;
    const x = (iso) => D.diffDays(min, iso) * dw;
    const span = (a, b) => (D.diffDays(a, b) + 1) * dw;
    const todayLine = `<span class="g-today" style="left:${x(t) + dw / 2}px"></span>`;
    const track = (inner) => `<div class="g-track" style="width:${W}px">${todayLine}${inner}</div>`;

    // Header: months, then days or week starts.
    let months = '';
    let cursor = min;
    while (cursor <= max) {
      const d = D.parseISO(cursor);
      const nextMonth = D.toISO(new Date(d.getFullYear(), d.getMonth() + 1, 1));
      const segEnd = nextMonth <= max ? nextMonth : D.addDays(max, 1);
      const width = D.diffDays(cursor, segEnd) * dw;
      const label = d.toLocaleDateString(undefined, width >= 110 ? { month: 'long', year: 'numeric' } : { month: 'short' });
      months += `<span class="g-month" style="left:${x(cursor)}px;width:${width}px">${width >= 28 ? label : ''}</span>`;
      cursor = nextMonth;
    }
    let ticks = '';
    if (z === 'day') {
      for (let i = 0; i < days; i++) {
        const iso = D.addDays(min, i);
        const cls = (i % 7 >= 5 ? ' weekend' : '') + (iso === t ? ' is-today' : '');
        ticks += `<span class="g-tick${cls}" style="left:${i * dw}px;width:${dw}px">${D.parseISO(iso).getDate()}</span>`;
      }
    } else if (z === 'week') {
      for (let i = 0; i < days; i += 7) {
        ticks += `<span class="g-tick" style="left:${i * dw}px;width:${7 * dw}px">${D.fmtDate(D.addDays(min, i))}</span>`;
      }
    }
    const head = `<div class="g-row g-head">
      <div class="g-label">Project / action</div>
      <div class="g-track" style="width:${W}px">${todayLine}<div class="g-months">${months}</div>${ticks ? `<div class="g-ticks">${ticks}</div>` : ''}</div>
    </div>`;

    // Body: one block per project.
    const block = (p) => {
      const s = data.projectStats(p);
      const open = !collapsed.has(p.id);
      const range = s.start ? `${D.fmtDate(s.start, true)} – ${D.fmtDate(s.end, true)}` : 'No actions';

      let bar = '';
      if (s.start) {
        bar = `<button class="g-bar g-bar-project" type="button" tabindex="-1" data-open="${esc(p.id)}"
          style="left:${x(s.start)}px;width:${span(s.start, s.end)}px"
          title="${esc(p.id + ' ' + p.name)} · ${range} · ${s.progress}% complete"><span class="g-fill" style="width:${s.progress}%"></span></button>`;
      }
      const target = D.isISO(p.targetDate)
        ? `<span class="g-target" style="left:${x(p.targetDate) + dw / 2}px" title="Target date ${D.fmtDate(p.targetDate, true)}"></span>`
        : '';

      let html = `<div class="g-block" data-status="${p.status}">
        <div class="g-row g-project">
          <div class="g-label">
            <button class="g-toggle" type="button" data-toggle="${esc(p.id)}" data-key="toggle-${esc(p.id)}"
              aria-expanded="${open}" aria-label="${open ? 'Collapse' : 'Expand'} ${esc(p.name)}">${chevron}</button>
            <button class="g-name" type="button" data-open="${esc(p.id)}" data-key="gopen-${esc(p.id)}">
              <span class="mono">${esc(p.id)}</span><span class="g-text">${esc(p.name)}</span>
            </button>
            <span class="g-count" title="Closed / total actions">${s.closed}/${s.total}</span>
          </div>
          ${track(bar + target)}
        </div>`;

      if (open) {
        const actions = p.actions.slice().sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
        if (!actions.length) {
          html += `<div class="g-row g-action"><div class="g-label"><span class="muted g-empty">No actions yet</span></div>${track('')}</div>`;
        }
        actions.forEach((a) => {
          const overdue = !a.done && a.end < t;
          const l = x(a.start);
          const w = span(a.start, a.end);
          const tip = `${a.id} ${a.title} · ${D.fmtDate(a.start, true)} – ${D.fmtDate(a.end, true)} · ${a.done ? 'Done' : overdue ? 'Overdue' : 'Open'}`;
          const inside = w >= 80;
          html += `<div class="g-row g-action${a.done ? ' is-done' : ''}${overdue ? ' is-overdue' : ''}">
            <div class="g-label">
              <input type="checkbox" class="check" data-gcheck="${esc(p.id)}|${esc(a.id)}" data-key="gc-${esc(a.id)}"
                aria-label="${esc(a.title)} complete"${a.done ? ' checked' : ''}>
              <span class="mono g-aid">${esc(a.id)}</span><span class="g-text" title="${esc(a.title)}">${esc(a.title)}</span>
            </div>
            ${track(`<button class="g-bar g-bar-action" type="button" tabindex="-1" data-open="${esc(p.id)}"
                style="left:${l}px;width:${w}px" title="${esc(tip)}">${inside ? `<span class="g-bar-text">${esc(a.title)}</span>` : ''}</button>
              ${inside ? '' : `<span class="g-bar-outside" style="left:${l + w + 6}px">${esc(a.title)}</span>`}`)}
          </div>`;
        });
      }
      return html + '</div>';
    };

    // Programs are "ghost" layers: a header row spanning their projects, with the project blocks underneath.
    let body;
    if (data.PROGRAMS.length && !data.SCOPE) {
      body = data.PROGRAMS.map((pr) => {
        const items = projects.filter((p) => p.program === pr.id);
        if (!items.length) return '';
        let start = null;
        let end = null;
        items.forEach((p) => p.actions.forEach((a) => {
          if (!start || a.start < start) start = a.start;
          if (!end || a.end > end) end = a.end;
        }));
        const spanBar = start
          ? `<span class="g-program-span" style="left:${x(start)}px;width:${span(start, end)}px" title="${esc(pr.name)} · ${D.fmtDate(start, true)} – ${D.fmtDate(end, true)}"></span>`
          : '';
        return `<div class="g-row g-program">
            <div class="g-label"><span class="g-program-name">${esc(pr.name)}</span>
              <span class="g-count">Program · ${items.length} project${items.length === 1 ? '' : 's'}</span></div>
            ${track(spanBar)}
          </div>${items.map(block).join('')}`;
      }).join('');
    } else {
      body = projects.map(block).join('');
    }

    return `<div class="gantt-scroll" data-today-x="${x(t)}" tabindex="0" aria-label="Gantt chart timeline. Scroll to move through time.">
      <div class="gantt zoom-${z}" style="--dw:${dw}px;--grid:${(z === 'day' ? 1 : 7) * dw}px">${head}${body}</div>
    </div>`;
  }

  function render() {
    const all = data.projects();
    const projects = all.filter((p) => !(prefs.hideComplete && p.status === 'complete'));
    let html = toolbarHtml();
    if (!all.length) {
      html += `<div class="empty"><h2>Nothing to chart yet</h2><p>Add a project with some actions and it will appear here.</p>
        <div class="btn-row"><button class="btn btn-primary" type="button" data-cmd="new">New project</button></div></div>`;
    } else if (!projects.length) {
      html += `<div class="empty"><p>All projects are complete. Untick “Hide completed projects” to see them.</p></div>`;
    } else {
      html += chartHtml(projects);
    }
    PM.util.renderKeepFocus(root, html);

    const sc = root.querySelector('.gantt-scroll');
    if (!sc) return;
    if (scrollToToday) {
      const label = sc.querySelector('.g-label');
      const visible = sc.clientWidth - (label ? label.offsetWidth : 0);
      sc.scrollLeft = Math.max(0, Number(sc.dataset.todayX) - visible * 0.25);
      scrollToToday = false;
    } else {
      const shift = lastMin && lastZoom === prefs.zoom ? D.diffDays(renderedMin, lastMin) * ZOOMS[prefs.zoom].dw : 0;
      sc.scrollLeft = savedScroll.left + shift;
      sc.scrollTop = savedScroll.top;
    }
    lastMin = renderedMin;
    lastZoom = prefs.zoom;
    savedScroll = { left: sc.scrollLeft, top: sc.scrollTop };
    sc.addEventListener('scroll', () => {
      savedScroll = { left: sc.scrollLeft, top: sc.scrollTop };
    }, { passive: true });
  }

  root.addEventListener('click', (e) => {
    const zoom = e.target.closest('[data-zoom]');
    if (zoom) {
      prefs.zoom = zoom.dataset.zoom;
      savePrefs();
      scrollToToday = true;
      return render();
    }
    if (e.target.closest('[data-today]')) { scrollToToday = true; return render(); }
    const toggle = e.target.closest('[data-toggle]');
    if (toggle) {
      const id = toggle.dataset.toggle;
      if (collapsed.has(id)) collapsed.delete(id);
      else collapsed.add(id);
      return render();
    }
    if (e.target.closest('[data-cmd="new"]')) return PM.ui.newProject();
    const open = e.target.closest('[data-open]');
    if (open) PM.ui.openProject(open.dataset.open);
  });

  root.addEventListener('change', (e) => {
    if (e.target.id === 'g-hide') {
      prefs.hideComplete = e.target.checked;
      savePrefs();
      return render();
    }
    if (e.target.dataset.gcheck) {
      const [pid, aid] = e.target.dataset.gcheck.split('|');
      data.updateAction(pid, aid, { done: e.target.checked });
    }
  });

  PM.views.gantt = { render };
})();
