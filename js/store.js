/*
 * Shared data layer for Portfolio Hub.
 * Every page loads this file and reads/writes portfolios through window.Hub.
 *
 * Portfolio shape:
 *   { id, name, description, color, icon, projects: [Project] }
 * Project shape: see js/pm-data.js. Per-portfolio project settings: js/projects-config.js.
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'hub.portfolios.v1';

  var DEFAULT_PORTFOLIOS = [
    {
      id: 'project-management-career',
      name: 'Project Management/Career',
      description: 'Work projects, career goals and professional growth.',
      color: '#4f6bed',
      icon: 'briefcase',
      projects: []
    },
    {
      id: 'finance',
      name: 'Finance',
      description: 'Budgets, savings goals, investments and bills.',
      color: '#1d9a6c',
      icon: 'wallet',
      projects: []
    },
    {
      id: 'paalis',
      name: 'Paalis',
      description: 'Plans, ideas and everything else for Paalis.',
      color: '#d97a1f',
      icon: 'compass',
      projects: []
    },
    {
      id: 'health-fitness',
      name: 'Health&Fitness',
      description: 'Workouts, nutrition, sleep and wellbeing.',
      color: '#d9436f',
      icon: 'heart',
      projects: []
    }
  ];

  var COLORS = ['#4f6bed', '#1d9a6c', '#d97a1f', '#d9436f', '#8b5cf6', '#0e8fa8'];
  var COLOR_NAMES = ['Blue', 'Green', 'Orange', 'Pink', 'Purple', 'Teal'];

  // Inline SVG paths (24x24, stroke-based).
  var ICONS = {
    briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/><path d="M3 13h18"/>',
    wallet: '<path d="M20 7H5a2 2 0 0 1 0-4h13v4"/><path d="M3 5v14a2 2 0 0 0 2 2h15V7"/><circle cx="16" cy="14" r="1.3"/>',
    compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
    heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
    star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'
  };

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {
      /* storage unavailable or corrupt: fall back to defaults */
    }
    return clone(DEFAULT_PORTFOLIOS);
  }

  function save(portfolios) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(portfolios));
    } catch (e) {
      /* storage unavailable: changes last for this session only */
    }
  }

  function slugify(name) {
    var base = String(name).toLowerCase().replace(/&/g, ' and ')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'portfolio';
    return base;
  }

  function uniqueId(name, portfolios) {
    var base = slugify(name);
    var id = base;
    var n = 2;
    while (portfolios.some(function (p) { return p.id === id; })) {
      id = base + '-' + n++;
    }
    return id;
  }

  function stats(portfolio) {
    var projects = portfolio.projects || [];
    var total = 0;
    var done = 0;
    projects.forEach(function (project) {
      (project.actions || project.tasks || []).forEach(function (task) {
        total++;
        if (task.done) done++;
      });
    });
    return {
      projects: projects.length,
      openTasks: total - done,
      totalTasks: total,
      progress: total ? Math.round((done / total) * 100) : 0
    };
  }

  function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function iconSvg(name) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      (ICONS[name] || ICONS.folder) + '</svg>';
  }

  // Every portfolio's projects open on the shared projects page, except Finance, which has its own
  // page (net worth, Stocks and Education tiles) built around the same projects module.
  var PAGES = {
    'finance': 'finance.html',
    'financa': 'finance.html' // id used before the portfolio was renamed
  };

  function pageFor(portfolio) {
    return PAGES[portfolio.id] || 'projects.html?id=' + encodeURIComponent(portfolio.id);
  }

  window.Hub = {
    STORAGE_KEY: STORAGE_KEY,
    pageFor: pageFor,
    COLORS: COLORS,
    COLOR_NAMES: COLOR_NAMES,
    ICONS: ICONS,
    load: load,
    save: save,
    uniqueId: uniqueId,
    stats: stats,
    escapeHtml: escapeHtml,
    iconSvg: iconSvg,
    getPortfolio: function (id) {
      return load().filter(function (p) { return p.id === id; })[0] || null;
    }
  };
})();
