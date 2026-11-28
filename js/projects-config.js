/*
 * Project settings for every portfolio, in one place.
 *
 * Every portfolio's projects use the same format (IDs, actions, dates, WIP flags) and the same
 * dashboard, Gantt chart and Kanban board. The only thing that differs per portfolio is listed here:
 *   statuses     – Kanban columns [{ key, label }]
 *   autoActions  – { statusKey: [{ title, days }] } actions added when a project enters that status
 *   programs     – [{ id, name }] optional "ghost" groupings (Finance uses this for Stocks)
 *   sample       – offer to load sample projects when the portfolio is empty
 *
 * Portfolios not listed here (Paalis, Health&Fitness and any new ones) get the standard columns
 * and no automatic actions. Finance's settings live in finance-config.js.
 */
(() => {
  'use strict';
  const Hub = window.Hub;

  const STANDARD_STATUSES = [
    { key: 'backlog', label: 'Backlog' },
    { key: 'in-progress', label: 'In Progress' },
    { key: 'deployment', label: 'Deployment' },
    { key: 'complete', label: 'Complete' },
  ];

  const STANDARD = { statuses: STANDARD_STATUSES, autoActions: {}, programs: [], sample: false };

  const SETTINGS = {
    'project-management-career': {
      statuses: STANDARD_STATUSES,
      // `days` is each action's default length; actions are scheduled back to back from today.
      autoActions: {
        'in-progress': [{ title: 'BRD', days: 10 }],
        deployment: [
          { title: 'Change Request', days: 3 },
          { title: 'UAT', days: 7 },
          { title: 'Walkthrough', days: 1 },
          { title: 'Go/No-Go', days: 1 },
          { title: 'Go Live', days: 1 },
        ],
      },
      programs: [],
      sample: true,
    },
  };

  // Always returns the same object for the same portfolio.
  function projectSettings(id) {
    if (window.FINANCE && window.FINANCE.portfolioIds.includes(id)) return window.FINANCE;
    return SETTINGS[id] || STANDARD;
  }

  // Settings for the shared projects page (projects.html).
  function projectPageConfig(id) {
    return Object.assign({}, projectSettings(id), {
      portfolioIds: [id],
      views: ['projects', 'gantt', 'kanban'],
    });
  }

  Hub.STANDARD_STATUSES = STANDARD_STATUSES;
  Hub.projectSettings = projectSettings;
  Hub.projectPageConfig = projectPageConfig;
})();
