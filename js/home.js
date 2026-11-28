(function () {
  'use strict';

  var Hub = window.Hub;
  var portfolios = Hub.load();
  var editingId = null; // null = creating a new portfolio
  var confirmingDelete = false;

  var grid = document.getElementById('portfolio-grid');
  var dialog = document.getElementById('portfolio-dialog');
  var form = document.getElementById('portfolio-form');
  var nameInput = document.getElementById('field-name');
  var descInput = document.getElementById('field-description');
  var colorOptions = document.getElementById('color-options');
  var iconOptions = document.getElementById('icon-options');
  var deleteBtn = document.getElementById('delete-btn');
  var saveBtn = document.getElementById('save-btn');

  /* ---------- Header ---------- */

  function renderHeader() {
    var now = new Date();
    var hour = now.getHours();
    var part = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
    document.getElementById('greeting').textContent = 'Good ' + part;
    document.getElementById('today').textContent = now.toLocaleDateString(undefined, {
      weekday: 'long', month: 'long', day: 'numeric'
    });
  }

  /* ---------- Cards ---------- */

  function cardHtml(p) {
    var s = Hub.stats(p);
    var esc = Hub.escapeHtml;
    var href = Hub.pageFor(p);
    var progressText = s.totalTasks ? s.progress + '% complete' : 'No actions yet';

    return '' +
      '<article class="card" style="--accent:' + esc(p.color) + '">' +
        '<div class="card-head">' +
          '<span class="card-icon">' + Hub.iconSvg(p.icon) + '</span>' +
          '<button class="icon-btn card-menu" type="button" data-edit="' + esc(p.id) + '" ' +
            'aria-label="Edit ' + esc(p.name) + '">' +
            '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.6"/>' +
            '<circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>' +
          '</button>' +
        '</div>' +
        '<h3 class="card-title"><a class="card-link" href="' + href + '">' + esc(p.name) + '</a></h3>' +
        '<p class="card-desc">' + esc(p.description || '') + '</p>' +
        '<dl class="card-stats">' +
          '<div><dt>Projects</dt><dd>' + s.projects + '</dd></div>' +
          '<div><dt>Open actions</dt><dd>' + s.openTasks + '</dd></div>' +
        '</dl>' +
        '<div class="progress" role="progressbar" aria-label="' + esc(p.name) + ' progress" ' +
          'aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + s.progress + '">' +
          '<span style="width:' + s.progress + '%"></span>' +
        '</div>' +
        '<div class="card-foot">' +
          '<span>' + progressText + '</span>' +
          '<span class="open-hint" aria-hidden="true">Open &rarr;</span>' +
        '</div>' +
      '</article>';
  }

  function render() {
    var html = portfolios.map(cardHtml).join('');
    html += '' +
      '<button class="card card-add" type="button" id="add-card">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>' +
        '<span>Add a portfolio</span>' +
      '</button>';
    grid.innerHTML = html;

    var totals = portfolios.reduce(function (acc, p) {
      var s = Hub.stats(p);
      acc.projects += s.projects;
      acc.tasks += s.openTasks;
      return acc;
    }, { projects: 0, tasks: 0 });

    document.getElementById('sum-portfolios').textContent = portfolios.length;
    document.getElementById('sum-projects').textContent = totals.projects;
    document.getElementById('sum-tasks').textContent = totals.tasks;
  }

  grid.addEventListener('click', function (e) {
    var editBtn = e.target.closest('[data-edit]');
    if (editBtn) {
      openDialog(editBtn.getAttribute('data-edit'));
      return;
    }
    if (e.target.closest('#add-card')) openDialog(null);
  });

  document.getElementById('new-portfolio-btn').addEventListener('click', function () {
    openDialog(null);
  });

  /* ---------- Create / edit dialog ---------- */

  function buildPickers() {
    colorOptions.innerHTML = Hub.COLORS.map(function (c, i) {
      return '<label class="swatch" style="--swatch:' + c + '">' +
        '<input type="radio" name="color" value="' + c + '"' + (i === 0 ? ' checked' : '') + '>' +
        '<span class="visually-hidden">' + Hub.COLOR_NAMES[i] + '</span></label>';
    }).join('');

    iconOptions.innerHTML = Object.keys(Hub.ICONS).map(function (name, i) {
      return '<label class="icon-choice">' +
        '<input type="radio" name="icon" value="' + name + '"' + (i === 0 ? ' checked' : '') + '>' +
        '<span class="icon-tile">' + Hub.iconSvg(name) +
        '<span class="visually-hidden">' + name + '</span></span></label>';
    }).join('');
  }

  function setRadio(name, value) {
    var input = form.querySelector('input[name="' + name + '"][value="' + value + '"]');
    if (input) input.checked = true;
    else form.querySelector('input[name="' + name + '"]').checked = true;
  }

  var statusEl = document.getElementById('dialog-status');

  function resetDelete() {
    confirmingDelete = false;
    deleteBtn.textContent = 'Delete';
    statusEl.textContent = '';
  }

  // Close the dialog, then move focus to a rebuilt element (the old opener was replaced by render()).
  function closeAndFocus(selector) {
    dialog.close();
    var target = selector && grid.querySelector(selector);
    (target || document.getElementById('new-portfolio-btn')).focus();
  }

  function openDialog(id) {
    editingId = id;
    resetDelete();
    portfolios = Hub.load();
    var p = id ? portfolios.filter(function (x) { return x.id === id; })[0] : null;

    document.getElementById('dialog-title').textContent = p ? 'Edit portfolio' : 'New portfolio';
    saveBtn.textContent = p ? 'Save' : 'Create';
    deleteBtn.hidden = !p;
    nameInput.value = p ? p.name : '';
    nameInput.setCustomValidity('');
    descInput.value = p ? (p.description || '') : '';
    setRadio('color', p ? p.color : Hub.COLORS[portfolios.length % Hub.COLORS.length]);
    setRadio('icon', p ? p.icon : 'folder');

    dialog.showModal();
    nameInput.focus();
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var name = nameInput.value.trim();
    if (!name) {
      nameInput.setCustomValidity('Enter a name');
      nameInput.reportValidity();
      return;
    }

    var data = {
      name: name,
      description: descInput.value.trim(),
      color: form.querySelector('input[name="color"]:checked').value,
      icon: form.querySelector('input[name="icon"]:checked').value
    };

    // Re-read storage so changes saved by other pages (e.g. projects) are never overwritten.
    portfolios = Hub.load();
    var focusSelector;
    if (editingId) {
      portfolios = portfolios.map(function (p) {
        return p.id === editingId ? Object.assign({}, p, data) : p;
      });
      focusSelector = '[data-edit="' + editingId + '"]';
    } else {
      var id = Hub.uniqueId(name, portfolios);
      portfolios.push(Object.assign({ id: id, projects: [] }, data));
      focusSelector = '.card-link[href="' + Hub.pageFor({ id: id }) + '"]';
    }

    Hub.save(portfolios);
    notify();
    closeAndFocus(focusSelector);
  });

  nameInput.addEventListener('input', function () {
    nameInput.setCustomValidity('');
  });

  deleteBtn.addEventListener('click', function () {
    if (!confirmingDelete) {
      confirmingDelete = true;
      deleteBtn.textContent = 'Confirm delete';
      statusEl.textContent = 'Press Confirm delete again to permanently delete this portfolio.';
      return;
    }
    portfolios = Hub.load().filter(function (p) { return p.id !== editingId; });
    Hub.save(portfolios);
    notify();
    closeAndFocus('#add-card');
  });

  document.getElementById('cancel-btn').addEventListener('click', function () {
    dialog.close();
  });

  // Close on a backdrop click, but only if the press also started on the backdrop
  // (so drag-selecting text out of a field doesn't close the dialog).
  var downOnBackdrop = false;
  dialog.addEventListener('pointerdown', function (e) {
    downOnBackdrop = e.target === dialog;
  });
  dialog.addEventListener('click', function (e) {
    if (downOnBackdrop && e.target === dialog) dialog.close();
    downOnBackdrop = false;
  });

  // Stay current when another tab saves, or when returning here with the Back button.
  window.addEventListener('storage', function (e) {
    if (e.key !== Hub.STORAGE_KEY) return;
    portfolios = Hub.load();
    render();
  });
  window.addEventListener('pageshow', function (e) {
    if (!e.persisted) return;
    portfolios = Hub.load();
    render();
  });

  // Tell the rest of the home page (banner, Kanban, Gantt) that data changed, and listen for their changes.
  function notify() {
    window.dispatchEvent(new Event('hub:changed'));
  }
  window.addEventListener('hub:changed', function () {
    portfolios = Hub.load();
    render();
  });

  /* ---------- Init ---------- */

  buildPickers();
  renderHeader();
  render();
})();
