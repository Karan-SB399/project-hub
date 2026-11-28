/*
 * Stock news panel, connected to Yahoo Finance.
 * A page opened from a file can't load Yahoo's data directly (the browser blocks it), so this
 * panel links straight to Yahoo Finance's news pages: market-wide news, plus one per watchlist ticker.
 */
(() => {
  'use strict';
  if (!PM.ready) return;
  const { data } = PM;
  const esc = Hub.escapeHtml;
  const root = document.getElementById('news');

  const YAHOO = {
    marketNews: 'https://finance.yahoo.com/topic/stock-market-news/',
    allNews: 'https://finance.yahoo.com/news/',
    tickerNews: (t) => `https://finance.yahoo.com/quote/${encodeURIComponent(t)}/news/`,
  };
  const TICKER = /^[A-Z0-9.\-^=]{1,12}$/;
  const ext = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';
  const link = (href, text, cls = '') =>
    `<a class="${cls}" href="${href}" target="_blank" rel="noopener noreferrer">${text}${ext}<span class="visually-hidden"> (opens Yahoo Finance in a new tab)</span></a>`;

  const watchlist = () => data.portfolio().watchlist || [];

  function render() {
    const list = watchlist();
    const chips = list.map((t) => `<li class="wl-chip">
        ${link(YAHOO.tickerNews(t), `<strong>${esc(t)}</strong> news`)}
        <button class="wl-remove" type="button" data-remove="${esc(t)}" data-key="rm-${esc(t)}" aria-label="Remove ${esc(t)} from watchlist">×</button>
      </li>`).join('');

    PM.util.renderKeepFocus(root, `
      <div class="news-head">
        <div>
          <h2 id="news-title">Stock news</h2>
          <p class="muted">Latest news from Yahoo Finance, opened in a new tab.</p>
        </div>
        <div class="news-links">
          ${link(YAHOO.marketNews, 'Latest stock market news', 'btn btn-primary btn-small')}
          ${link(YAHOO.allNews, 'All Yahoo Finance news', 'btn btn-small')}
        </div>
      </div>
      <div class="watchlist">
        <span class="wl-label" id="wl-label">Watchlist</span>
        ${list.length ? `<ul class="wl-chips" aria-labelledby="wl-label">${chips}</ul>` : '<span class="muted wl-empty">Add tickers to get one-click news for each stock.</span>'}
        <form class="wl-form" id="wl-form" autocomplete="off">
          <input class="text-input" name="ticker" maxlength="12" placeholder="Ticker, e.g. AAPL" aria-label="Ticker symbol" data-key="wl-input">
          <button class="btn btn-small" type="submit" data-key="wl-add">Add</button>
        </form>
      </div>`);
  }

  root.addEventListener('submit', (e) => {
    if (e.target.id !== 'wl-form') return;
    e.preventDefault();
    const input = e.target.ticker;
    const t = input.value.trim().toUpperCase();
    if (!TICKER.test(t)) {
      input.setCustomValidity('Enter a ticker symbol such as AAPL, BRK.B or ^GSPC');
      input.reportValidity();
      return;
    }
    const p = data.portfolio();
    p.watchlist = watchlist();
    if (!p.watchlist.includes(t)) p.watchlist.push(t);
    data.save('portfolio');
    const fresh = root.querySelector('[data-key="wl-input"]');
    fresh.value = '';
    fresh.focus();
  });

  root.addEventListener('input', (e) => {
    if (e.target.name === 'ticker') e.target.setCustomValidity('');
  });

  root.addEventListener('click', (e) => {
    const rm = e.target.closest('[data-remove]');
    if (!rm) return;
    const p = data.portfolio();
    p.watchlist = watchlist().filter((t) => t !== rm.dataset.remove);
    data.save('portfolio');
    const input = root.querySelector('[data-key="wl-input"]');
    if (input) input.focus();
  });

  data.onChange((source) => { if (source !== 'missing') render(); });
  render();
})();
