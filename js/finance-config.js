/* Settings and helpers shared by the Finance, Stocks and Haroun Education pages. */
(() => {
  'use strict';

  const DEFAULT_NET_WORTH = { current: 35836, goal: 80000, history: [] };

  const money = (n) => new Intl.NumberFormat('en-US', {
    style: 'currency', currency: 'USD', maximumFractionDigits: 0,
  }).format(Math.round(Number(n) || 0));

  function netWorth(portfolio) {
    if (!portfolio.netWorth) portfolio.netWorth = JSON.parse(JSON.stringify(DEFAULT_NET_WORTH));
    return portfolio.netWorth;
  }

  /* ---------- Education ---------- */

  // portfolio.education = { modules: [Module] }
  // Module: { id, title, provider, url, why, hoursPerWeek, state: 'current'|'next'|'done',
  //           chapters: [{ id, title, minutes, done }], startedAt?, completedAt? }
  function education(portfolio) {
    if (!portfolio.education || !Array.isArray(portfolio.education.modules)) {
      portfolio.education = { modules: [] };
    }
    return portfolio.education;
  }

  const currentModule = (edu) => edu.modules.find((m) => m.state === 'current') || null;
  const queuedModules = (edu) => edu.modules.filter((m) => m.state === 'next');
  const doneModules = (edu) => edu.modules.filter((m) => m.state === 'done');

  function moduleStats(m) {
    const chapters = m.chapters || [];
    const done = chapters.filter((c) => c.done).length;
    const minutes = (c) => Math.max(0, Number(c.minutes) || 0);
    const totalMin = chapters.reduce((s, c) => s + minutes(c), 0);
    const remainingMin = chapters.filter((c) => !c.done).reduce((s, c) => s + minutes(c), 0);
    let finish = null;
    const perWeek = Number(m.hoursPerWeek) || 0;
    if (perWeek > 0 && remainingMin > 0) {
      const d = new Date();
      d.setDate(d.getDate() + Math.ceil((remainingMin / 60 / perWeek) * 7));
      finish = d;
    }
    return {
      total: chapters.length,
      done,
      left: chapters.length - done,
      totalMin,
      remainingMin,
      percent: chapters.length ? Math.round((done / chapters.length) * 100) : 0,
      finish,
    };
  }

  function duration(min) {
    if (!min) return '0m';
    const h = Math.floor(min / 60);
    const m = Math.round(min % 60);
    return (h ? h + 'h' : '') + (h && m ? ' ' : '') + (m ? m + 'm' : '');
  }

  const newId = (prefix) => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  window.FINANCE = {
    // Shared project settings for the Finance and Stocks pages.
    portfolioIds: ['finance', 'financa'],
    statuses: [
      { key: 'backlog', label: 'Backlog' },
      { key: 'in-progress', label: 'In Progress' },
      { key: 'delivery', label: 'Delivery' },
      { key: 'complete', label: 'Complete' },
    ],
    // Entering Delivery starts a one-week sprint to finish the project.
    autoActions: {
      delivery: [{ title: 'Delivery sprint (1 week)', days: 7 }],
    },
    programs: [{ id: 'stocks', name: 'Stocks' }],

    money, netWorth,
    education, currentModule, queuedModules, doneModules, moduleStats, duration, newId,
  };
})();
