(function () {
  'use strict';

  const Orbit = window.Orbit;
  const { Utils, UI, Config } = Orbit;
  const esc = Utils.escapeHtml;
  const storage = new Orbit.DataStorage();
  const aggregator = new Orbit.NewsAggregator(storage);
  const searchEngine = new Orbit.SearchEngine();
  const companyIntelligence = new Orbit.CompanyIntelligence();
  const trendAnalyzer = new Orbit.TrendAnalyzer();

  const state = {
    route: 'dashboard',
    query: '',
    companyQuery: '',
    loadedCompanyQuery: '',
    articles: [],
    dashboardArticles: [],
    dashboardSnapshot: false,
    snapshotData: null,
    companyArticles: [],
    providers: [],
    dashboardProviders: [],
    companyProviders: [],
    filters: Orbit.FilterEngine.normalize(storage.data.selectedFilters),
    sort: 'latest',
    visibleCount: 12,
    searchMode: 'universal',
    trendPeriod: '7d',
    lastUpdate: storage.data.lastSuccessfulUpdate || null,
    loading: false,
    dashboardLoading: false,
    companyLoading: false,
    watchlistChecking: false,
    watchlistUpdates: [],
    watchlistChecked: false,
    requestTokens: { dashboard: 0, discover: 0, company: 0 },
    modalArticleId: null,
    lastAutoRefresh: Date.now()
  };

  const els = {};

  function init() {
    els.root = document.getElementById('view-root');
    els.searchForm = document.getElementById('global-search-form');
    els.searchInput = document.getElementById('global-search');
    els.searchClear = document.getElementById('search-clear');
    els.searchMode = document.getElementById('search-mode');
    els.suggestions = document.getElementById('search-suggestions');
    els.modalRoot = document.getElementById('modal-root');
    els.toastRoot = document.getElementById('toast-root');
    els.sidebar = document.getElementById('sidebar');
    els.scrim = document.getElementById('sidebar-scrim');
    els.connection = document.getElementById('connection-status');
    els.connectionLabel = document.getElementById('connection-label');
    els.refreshButton = document.getElementById('refresh-button');

    hydrateIcons(document);
    bindEvents();
    updateLibraryCounts();
    updateThemeControls();
    handleRoute();
    window.setInterval(autoRefresh, 60000);
  }

  function hydrateIcons(root) {
    root.querySelectorAll('[data-icon]').forEach((element) => {
      if (!element.querySelector('svg')) element.innerHTML = UI.icon(element.dataset.icon);
    });
  }

  function parseRoute() {
    const raw = window.location.hash.replace(/^#\/?/, '') || 'dashboard';
    const parts = raw.split('?');
    const route = (parts[0].split('/')[0] || 'dashboard').toLowerCase();
    return { route, params: new URLSearchParams(parts[1] || '') };
  }

  function navigate(route, params) {
    const query = params ? new URLSearchParams(params).toString() : '';
    const hash = `#/${route}${query ? `?${query}` : ''}`;
    if (window.location.hash === hash) handleRoute();
    else window.location.hash = hash;
  }

  function handleRoute() {
    const parsed = parseRoute();
    const validRoutes = ['dashboard', 'discover', 'company', 'trends', 'watchlist', 'bookmarks', 'sources'];
    state.route = validRoutes.includes(parsed.route) ? parsed.route : 'dashboard';
    state.query = parsed.params.get('q') || parsed.params.get('query') || '';
    closeSidebar();
    hideSuggestions();
    setActiveNavigation();
    window.scrollTo({ top: 0, behavior: 'auto' });

    if (state.route === 'dashboard') {
      els.searchInput.value = '';
      els.searchClear.hidden = true;
      if (state.dashboardArticles.length) renderDashboard();
      else renderDashboardLoading();
      loadDashboard(false);
    } else if (state.route === 'discover') {
      els.searchInput.value = state.query;
      els.searchClear.hidden = !state.query;
      if (!state.query) {
        state.articles = [];
        renderDiscover();
      } else if (state.query !== state.currentQuery || !state.articles.length) {
        performSearch(state.query, { force: false, remember: true });
      } else {
        renderDiscover();
      }
    } else if (state.route === 'company') {
      const company = parsed.params.get('query') || parsed.params.get('q') || '';
      state.companyQuery = company;
      els.searchInput.value = company;
      els.searchClear.hidden = !company;
      if (!company) renderCompanyLanding();
      else if (state.loadedCompanyQuery !== company || !state.companyArticles.length) loadCompany(company, false);
      else renderCompany();
    } else if (state.route === 'trends') {
      els.searchInput.value = '';
      els.searchClear.hidden = true;
      renderTrends();
      if (!state.dashboardArticles.length && !state.dashboardLoading) loadDashboard(false);
    } else if (state.route === 'watchlist') {
      els.searchInput.value = '';
      els.searchClear.hidden = true;
      renderWatchlist();
      if (!state.watchlistChecked && storage.data.watchlists.some((list) => (list.topics || []).length)) checkWatchlistUpdates(false);
    } else if (state.route === 'bookmarks') {
      els.searchInput.value = '';
      els.searchClear.hidden = true;
      renderBookmarks();
    } else if (state.route === 'sources') {
      els.searchInput.value = '';
      els.searchClear.hidden = true;
      renderSources();
      if (!state.dashboardArticles.length && !state.dashboardLoading) loadDashboard(false);
    }
  }

  function setActiveNavigation() {
    document.querySelectorAll('[data-route]').forEach((link) => {
      link.classList.toggle('active', link.dataset.route === state.route);
    });
  }

  function nextToken(kind) {
    state.requestTokens[kind] += 1;
    return state.requestTokens[kind];
  }

  function isCurrent(kind, token) {
    return state.requestTokens[kind] === token;
  }

  function lastUpdateText() {
    const value = state.lastUpdate || storage.data.lastSuccessfulUpdate;
    return value ? `Last successful update ${Utils.relativeTime(value)}` : 'No successful update yet';
  }

  function publicationLabel(article) {
    if (article.publishedAt) return Utils.formatDateTime(article.publishedAt);
    if (article.indexedAt) return `Not supplied · indexed ${Utils.formatDateTime(article.indexedAt)}`;
    return 'Not supplied by source';
  }

  function setConnection(status, label) {
    if (!els.connection) return;
    const dot = els.connection.querySelector('.status-dot');
    dot.className = `status-dot${status === 'loading' ? ' status-dot--loading' : status === 'error' ? ' status-dot--error' : ''}`;
    els.connectionLabel.textContent = label;
  }

  function updateLastUpdate() {
    state.lastUpdate = state.lastUpdate || storage.data.lastSuccessfulUpdate;
    document.querySelectorAll('[data-last-update]').forEach((element) => { element.textContent = lastUpdateText(); });
  }

  function updateLibraryCounts() {
    const bookmarkCount = document.getElementById('bookmark-count');
    const watchlistCount = document.getElementById('watchlist-count');
    if (bookmarkCount) bookmarkCount.textContent = String((storage.data.bookmarks || []).length);
    if (watchlistCount) watchlistCount.textContent = String((storage.data.watchlists || []).length);
  }

  function updateThemeControls() {
    const light = storage.data.theme === 'light';
    const sidebarTheme = document.getElementById('sidebar-theme');
    const themeToggle = document.getElementById('theme-toggle');
    if (sidebarTheme) {
      sidebarTheme.innerHTML = `${UI.icon(light ? 'sun' : 'moon')}<span>${light ? 'Dark' : 'Light'} theme</span>`;
    }
    if (themeToggle) themeToggle.innerHTML = UI.icon(light ? 'moon' : 'sun');
  }

  function toggleTheme() {
    storage.toggleTheme();
    updateThemeControls();
    renderCurrentView();
    toast(`Switched to ${storage.data.theme} theme.`);
  }

  function pageHeading(eyebrow, title, description, actions, meta) {
    return `<section class="page-heading"><div><div class="eyebrow">${esc(eyebrow)}</div><h1>${esc(title)}</h1>${description ? `<p>${esc(description)}</p>` : ''}</div>${actions || meta ? `<div class="heading-actions">${actions || ''}${meta ? `<div class="heading-meta">${meta}</div>` : ''}</div>` : ''}</section>`;
  }

  function snapshotNotice() {
    if (!state.dashboardSnapshot || !state.snapshotData) return '';
    const captured = state.snapshotData.createdAt ? Utils.formatDateTime(state.snapshotData.createdAt) : 'the build session';
    return `<div class="company-disclaimer snapshot-notice">${UI.icon('database')}<span><strong>Offline source snapshot · not live.</strong> These are real publisher headlines captured ${esc(captured)}. They are fallback metadata only; refresh to attempt current provider retrieval. Provider errors remain available in Sources & settings.</span></div>`;
  }

  function loadingView(title, description) {
    return `${pageHeading('ORBIT / RETRIEVING', title, description, '', '<div class="heading-meta"><span class="status-dot status-dot--loading"></span><span>Contacting independent adapters</span></div>')}<div class="stat-grid">${Array.from({ length: 4 }, () => '<div class="stat-card skeleton"></div>').join('')}</div><div class="panel"><div class="panel-body"><div class="skeleton loading-block"></div><div class="skeleton loading-block"></div><div class="skeleton loading-block"></div></div></div>`;
  }

  function renderDashboardLoading() {
    state.dashboardLoading = true;
    setConnection('loading', 'Updating sources');
    els.root.innerHTML = loadingView('Opening your intelligence workspace', 'Retrieving public headlines and company records. If a source is unavailable, the other providers will still appear.');
  }

  function renderDiscoverLoading(query) {
    state.loading = true;
    setConnection('loading', 'Searching sources');
    els.root.innerHTML = loadingView(`Searching for “${query}”`, 'GDELT and available RSS adapters are being queried independently. Results will appear as each provider responds.');
  }

  function renderCompanyLoading(company) {
    state.companyLoading = true;
    setConnection('loading', 'Researching company');
    els.root.innerHTML = loadingView(`Researching ${company}`, 'Retrieving third-party coverage, official company feeds and available SEC filings without merging their source status.');
  }

  function deskRow(label, articles, emptyText) {
    const first = articles[0];
    return `<div class="desk-row"><div class="desk-row__label"><span>${esc(label)}</span><small>${articles.length} retrieved</small></div><div class="desk-row__story">${first ? `<button class="desk-headline" data-action="open-article" data-id="${esc(first.id)}">${esc(first.title)}</button><small>${esc(first.publisher)} · ${esc(Utils.formatDate(first.publishedAt || first.retrievedAt))}</small>` : `<span class="muted-copy">${esc(emptyText)}</span>`}</div></div>`;
  }

  function bookmarkMini(article) {
    return `<div class="bookmark-mini"><button class="desk-headline" data-action="open-article" data-id="${esc(article.id)}">${esc(article.title)}</button><small>${esc(article.publisher)} · ${esc(Utils.formatDate(article.publishedAt || article.retrievedAt))}</small><button class="icon-button" data-action="bookmark" data-id="${esc(article.id)}" aria-label="Remove bookmark">${UI.icon('bookmark')}</button></div>`;
  }

  async function loadSnapshotFallback() {
    if (state.snapshotData) return state.snapshotData;
    try {
      const response = await fetch('./data/snapshot.json', { cache: 'no-store', credentials: 'omit' });
      if (!response.ok) throw new Error(`Snapshot returned HTTP ${response.status}.`);
      const data = await response.json();
      const articles = (data.articles || []).map((article) => ({
        ...article,
        id: article.id || `snapshot-${Utils.hash(article.url || article.title)}`,
        title: Utils.plainText(article.title),
        url: Utils.safeUrl(article.url),
        image: Utils.safeImageUrl(article.image),
        publisher: Utils.plainText(article.publisher),
        tags: Array.isArray(article.tags) ? article.tags.map((tag) => Utils.plainText(tag)) : [],
        retrievedAt: article.retrievedAt || data.createdAt || new Date().toISOString()
      })).filter((article) => article.title && article.url);
      state.snapshotData = { ...data, articles: Utils.dedupe(articles) };
      return state.snapshotData;
    } catch (error) {
      return null;
    }
  }

  async function loadDashboard(force) {
    const token = nextToken('dashboard');
    state.dashboardLoading = true;
    if (state.route === 'dashboard' && !state.dashboardArticles.length) renderDashboardLoading();
    setConnection('loading', force ? 'Refreshing sources' : 'Updating sources');
    try {
      const result = await aggregator.search('', { force: Boolean(force) });
      if (!isCurrent('dashboard', token)) return;
      state.dashboardSnapshot = false;
      state.dashboardArticles = result.articles;
      if (!result.articles.length) {
        const snapshot = await loadSnapshotFallback();
        if (!isCurrent('dashboard', token)) return;
        if (snapshot && snapshot.articles.length) {
          state.dashboardArticles = snapshot.articles;
          state.dashboardSnapshot = true;
        }
      }
      state.dashboardProviders = result.providers;
      state.lastUpdate = result.lastSuccessfulUpdate || state.lastUpdate;
      state.dashboardLoading = false;
      if (result.lastSuccessfulUpdate) storage.setLastSuccessfulUpdate(result.lastSuccessfulUpdate);
      setConnection(state.dashboardSnapshot ? 'error' : result.providers.some((provider) => provider.status === 'error') ? 'error' : 'online', state.dashboardSnapshot ? 'Offline snapshot' : result.fromCache ? 'Cached results' : 'Sources ready');
      if (state.route === 'dashboard') renderDashboard();
      if (state.route === 'trends') renderTrends();
      if (state.route === 'sources') renderSources();
      updateLastUpdate();
      if (!state.watchlistChecked && !state.watchlistChecking && (storage.data.watchlists || []).some((list) => (list.topics || []).length)) checkWatchlistUpdates(false);
    } catch (error) {
      if (!isCurrent('dashboard', token)) return;
      state.dashboardLoading = false;
      setConnection('error', 'Retrieval error');
      if (state.route === 'dashboard') {
        els.root.innerHTML = `${pageHeading('ORBIT / CONNECTION', 'The source network is unavailable', 'Your saved library is still available. Try refreshing, or open Sources & settings to inspect provider errors.', `<button class="button button--primary" data-action="refresh">${UI.icon('refresh')} Try again</button>`)}<div class="panel">${UI.emptyState('No retrieved coverage', 'ORBIT could not retrieve a successful provider response. No example headlines have been substituted.', `<button class="button" data-action="refresh">${UI.icon('refresh')} Retry retrieval</button>`)}</div>`;
      }
      toast(error.message || 'Unable to retrieve news.', 'error');
    }
  }

  async function performSearch(query, options) {
    const opts = options || {};
    const clean = String(query || '').trim();
    if (!clean) { renderDiscover(); return; }
    const token = nextToken('discover');
    if (state.currentQuery !== clean) {
      state.articles = [];
      state.providers = [];
    }
    state.currentQuery = clean;
    state.query = clean;
    state.visibleCount = 12;
    renderDiscoverLoading(clean);
    storage.addSearch(clean);
    setConnection('loading', 'Searching sources');
    try {
      const result = await aggregator.search(clean, { force: Boolean(opts.force), companyMode: Boolean(opts.companyMode) });
      if (!isCurrent('discover', token)) return;
      state.articles = result.articles;
      state.providers = result.providers;
      state.lastUpdate = result.lastSuccessfulUpdate || state.lastUpdate;
      state.loading = false;
      if (result.lastSuccessfulUpdate) storage.setLastSuccessfulUpdate(result.lastSuccessfulUpdate);
      setConnection(result.providers.some((provider) => provider.status === 'error') ? 'error' : 'online', result.fromCache ? 'Cached results' : 'Search complete');
      if (state.route === 'discover' && state.query === clean) renderDiscover();
      updateLastUpdate();
    } catch (error) {
      if (!isCurrent('discover', token)) return;
      state.loading = false;
      setConnection('error', 'Search error');
      if (state.route === 'discover') renderDiscover();
      toast(error.message || 'Search could not be completed.', 'error');
    }
  }

  async function loadCompany(company, force) {
    const clean = String(company || '').trim();
    if (!clean) { renderCompanyLanding(); return; }
    const token = nextToken('company');
    if (state.loadedCompanyQuery !== clean) {
      state.companyArticles = [];
      state.companyProviders = [];
      state.companyAnalysis = null;
    }
    state.companyQuery = clean;
    state.companyLoading = true;
    renderCompanyLoading(clean);
    setConnection('loading', 'Researching company');
    storage.addRecentCompany(clean);
    try {
      const result = await aggregator.search(clean, { force: Boolean(force), companyMode: true });
      if (!isCurrent('company', token)) return;
      state.companyArticles = result.articles;
      state.loadedCompanyQuery = clean;
      state.companyProviders = result.providers;
      state.companyAnalysis = companyIntelligence.analyze(clean, result.articles);
      state.lastUpdate = result.lastSuccessfulUpdate || state.lastUpdate;
      state.companyLoading = false;
      if (result.lastSuccessfulUpdate) storage.setLastSuccessfulUpdate(result.lastSuccessfulUpdate);
      setConnection(result.providers.some((provider) => provider.status === 'error') ? 'error' : 'online', result.fromCache ? 'Cached research' : 'Research complete');
      if (state.route === 'company' && state.companyQuery === clean) renderCompany();
      updateLastUpdate();
    } catch (error) {
      if (!isCurrent('company', token)) return;
      state.companyLoading = false;
      setConnection('error', 'Research error');
      if (state.route === 'company') renderCompany();
      toast(error.message || 'Company research could not be completed.', 'error');
    }
  }

  function renderDashboard() {
    state.dashboardLoading = false;
    const articles = state.dashboardArticles || [];
    const providers = state.dashboardProviders || [];
    const online = providers.filter((provider) => provider.status === 'online' || provider.status === 'cached').length;
    const trends = trendAnalyzer.analyze(articles, '7d');
    const watchlistTopics = (storage.data.watchlists || []).reduce((sum, list) => sum + (list.topics || []).length, 0);
    const recentCompanies = Utils.unique([...(storage.data.recentlyViewed || []), ...(storage.data.savedCompanies || [])]).slice(0, 5);
    const groups = groupMap(articles);
    const retrievalError = providers.find((provider) => provider.status === 'error' && provider.error);
    const stats = [
      UI.statCard(state.dashboardSnapshot ? 'SNAPSHOT ARTICLES' : 'ARTICLES RETRIEVED', articles.length, `${online} of ${providers.length || '—'} sources responding`, 'file', 'accent'),
      UI.statCard('SOURCE HEALTH', `${online}/${providers.length || '—'}`, 'Independent provider adapters', 'shield', 'teal'),
      UI.statCard('WATCHLIST TOPICS', watchlistTopics, `${(storage.data.watchlists || []).length} custom lists`, 'layers', 'purple'),
      UI.statCard('SAVED ARTICLES', (storage.data.bookmarks || []).length, 'Private to this browser', 'bookmark')
    ].join('');
    const latest = articles.slice().sort(byLatest).slice(0, 5).map((article) => UI.articleCard(article, { compact: true, groupCount: groups.get(article.id) || 0, bookmarked: storage.isBookmarked(article.id) })).join('');
    const trendItems = trends.entities.slice(0, 5).map((entity, index) => trendRow(entity, index)).join('');
    const sourceItems = providers.slice(0, 5).map((provider) => `<div class="source-mini"><span class="status-dot ${provider.status === 'error' ? 'status-dot--error' : provider.status === 'loading' ? 'status-dot--loading' : ''}"></span><span>${esc(provider.name)}</span><strong>${esc(provider.status === 'online' ? `${provider.articleCount} items` : provider.status)}</strong></div>`).join('');
    const recentHtml = recentCompanies.length
      ? `<div class="recent-list">${recentCompanies.map((company) => `<a class="recent-chip" href="#/company?query=${encodeURIComponent(company)}">${UI.icon('building')} ${esc(company)}</a>`).join('')}</div>`
      : `<p class="muted-copy">Recently viewed companies will appear here.</p><button class="button button--ghost" data-action="navigate-company">${UI.icon('building')} Start company research</button>`;
    const savedSearches = storage.data.savedSearches || [];
    const savedSearchHtml = `<div class="library-subheading">SAVED SEARCHES</div>${savedSearches.length ? `<div class="recent-list">${savedSearches.slice(0, 4).map((entry) => `<a class="recent-chip" href="#/discover?q=${encodeURIComponent(entry.query)}">${UI.icon('search')} ${esc(entry.query)}</a>`).join('')}</div>` : '<p class="muted-copy">Save a search from the discovery results.</p>'}`;
    const customDashboards = storage.data.customDashboards || [];
    const dashboardHtml = customDashboards.length ? `<div class="library-subheading">SAVED VIEWS</div><div class="recent-list">${customDashboards.slice(0, 3).map((entry) => `<button class="recent-chip" data-action="open-dashboard" data-id="${esc(entry.id)}">${UI.icon('dashboard')} ${esc(entry.name)}</button>`).join('')}</div>` : '';
    const technologyArticles = articles.filter((article) => article.category === 'Technology' || (article.tags || []).some((tag) => /technology|artificial intelligence|semiconductor|quantum/i.test(tag)));
    const businessArticles = articles.filter((article) => article.category === 'Business');
    const indiaArticles = articles.filter((article) => article.category === 'India' || article.country === 'IN' || article.countryName === 'India');
    const announcementArticles = articles.filter((article) => article.official);
    const bookmarkedArticles = storage.data.bookmarks || [];
    const extraHtml = `<div class="dashboard-extra-grid"><section class="panel"><div class="panel-header"><div><h2>Development desks</h2><p>Focused views of the same retrieved coverage</p></div></div><div class="panel-body desk-list">${deskRow('Technology developments', technologyArticles, 'No technology headlines in this retrieval.')}${deskRow('Business developments', businessArticles, 'No business headlines in this retrieval.')}${deskRow('Indian business news', indiaArticles, 'No Indian headlines in this retrieval.')}${deskRow('Company announcements', announcementArticles, 'No official announcements in this retrieval.')}</div></section><section class="panel"><div class="panel-header"><div><h2>Bookmarked articles</h2><p>Your local reading list</p></div><a class="text-button" href="#/bookmarks">Open library ${UI.icon('arrow')}</a></div><div class="panel-body">${bookmarkedArticles.length ? `<div class="bookmark-mini-list">${bookmarkedArticles.slice(0, 4).map(bookmarkMini).join('')}</div>` : `<p class="muted-copy">Bookmark a retrieved article to keep it here.</p><a class="button button--ghost" href="#/discover">${UI.icon('compass')} Discover articles</a>`}</div></section></div>`;

    els.root.innerHTML = `
      ${pageHeading('GLOBAL INTELLIGENCE / OVERVIEW', 'Intelligence, without the noise.', 'Discover what publishers are reporting across technology, business, science and Indian markets — retrieved directly in your browser.', `<button class="button button--primary" data-action="focus-search">${UI.icon('search')} Explore a topic</button><button class="button" data-action="navigate-company">${UI.icon('building')} Research company</button><button class="button button--ghost" data-action="save-dashboard">${UI.icon('bookmark')} Save view</button>`, `<span class="status-dot"></span><strong>Browser aggregation</strong><small data-last-update>${esc(lastUpdateText())}</small>`)}
      ${snapshotNotice()}
      <div class="stat-grid">${stats}</div>
      <div class="dashboard-grid">
        <section class="panel coverage-panel"><div class="panel-header"><div><h2>Coverage pulse</h2><p>Retrieved article volume over the last seven days</p></div><span class="chart-note">${UI.icon('trend')} Daily count</span></div><div class="panel-body">${Orbit.Charts.coverageByDay(articles)}<div class="chart-note">${UI.icon('alert')} News coverage measurements, not business performance.</div></div></section>
        <div class="dashboard-side-column">
          <section class="panel category-panel"><div class="panel-header"><div><h2>Coverage mix</h2><p>Articles by retrieved category</p></div></div><div class="panel-body">${Orbit.Charts.categoryDonut(articles)}</div></section>
          <section class="panel"><div class="panel-header"><div><h2>Publisher distribution</h2><p>Where the retrieved coverage comes from</p></div></div><div class="panel-body">${Orbit.Charts.publisherBars(articles)}</div></section>
        </div>
      </div>
      <div class="dashboard-content-grid">
        <section class="panel feed-panel"><div class="panel-header"><div><h2>Latest global developments</h2><p>Newest retrieved headlines, with original source attribution</p></div><a class="text-button" href="#/discover">View discovery ${UI.icon('arrow')}</a></div><div class="panel-body">${latest ? `<div class="feed-list">${latest}</div>` : UI.emptyState('Waiting for retrieved coverage', `No headlines are available yet. ORBIT will keep the other providers visible if one source fails.${retrievalError ? ` First retrieval error: ${retrievalError.name}: ${retrievalError.error}` : ''}`, `<button class="button" data-action="refresh">${UI.icon('refresh')} Refresh sources</button>`)}</div></section>
        <div class="dashboard-side-column">
          <section class="panel"><div class="panel-header"><div><h2>Trending topics</h2><p>Local headline frequency · last 7 days</p></div><a class="text-button" href="#/trends">Analyze ${UI.icon('arrow')}</a></div><div class="panel-body">${trendItems ? `<div class="trend-list">${trendItems}</div>` : '<p class="muted-copy">Run a search or retrieve global coverage to discover topics.</p>'}</div></section>
          <section class="panel"><div class="panel-header"><div><h2>Source health</h2><p>Independent adapter status</p></div><a class="text-button" href="#/sources">Details ${UI.icon('arrow')}</a></div><div class="panel-body"><div class="source-mini-list">${sourceItems || '<p class="muted-copy">No provider responses yet.</p>'}</div></div></section>
          <section class="panel"><div class="panel-header"><div><h2>Recent research</h2><p>Your local company workspace</p></div></div><div class="panel-body">${recentHtml}${savedSearchHtml}${dashboardHtml}</div></section>
        </div>
      </div>${extraHtml}`;
    updateLibraryCounts();
    updateLastUpdate();
  }

  function byLatest(a, b) {
    const left = Utils.toDate(a.publishedAt || a.retrievedAt);
    const right = Utils.toDate(b.publishedAt || b.retrievedAt);
    return (right ? right.getTime() : 0) - (left ? left.getTime() : 0);
  }

  function groupMap(articles) {
    const map = new Map();
    Orbit.NewsAggregator.groupCoverage(articles || []).forEach((group) => {
      group.articles.forEach((article) => map.set(article.id, group.articles.length));
    });
    return map;
  }

  function trendRow(entity, index) {
    const deltaClass = entity.delta < 0 ? 'negative' : entity.delta === 0 ? 'neutral' : '';
    const delta = entity.isNew ? 'New' : `${entity.delta > 0 ? '+' : ''}${entity.delta}%`;
    return `<div class="trend-item"><span class="trend-rank">${String(index + 1).padStart(2, '0')}</span><div class="trend-item-copy"><strong>${esc(entity.name)}</strong><small>${esc(entity.type)} · ${entity.current} retrieved ${entity.current === 1 ? 'article' : 'articles'}</small></div><span class="trend-delta ${deltaClass}">${esc(delta)}</span></div>`;
  }

  function filterSelect(name, label, options, selected) {
    const values = Utils.unique([...(options || []), ...(selected && selected !== 'all' ? [selected] : [])]);
    return `<div class="filter-group"><label for="filter-${esc(name)}">${esc(label)}</label><select class="select-control" id="filter-${esc(name)}" name="${esc(name)}" data-filter="${esc(name)}"><option value="all">All ${esc(label.toLowerCase())}</option>${values.map((value) => `<option value="${esc(value)}" ${String(selected) === String(value) ? 'selected' : ''}>${esc(value)}</option>`).join('')}</select></div>`;
  }

  function timeRangeOptions(selected) {
    return [['any', 'Any time'], ['hour', 'Last hour'], ['24h', 'Last 24 hours'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days'], ['custom', 'Custom range']].map(([value, label]) => `<option value="${value}" ${selected === value ? 'selected' : ''}>${label}</option>`).join('');
  }

  function activeFilterChips(filters) {
    const labels = { timeRange: 'Time', country: 'Country', publisher: 'Publisher', language: 'Language', industry: 'Industry', category: 'Category', company: 'Company' };
    const chips = [];
    Object.keys(labels).forEach((key) => {
      const value = filters[key];
      if ((key === 'timeRange' && value !== 'any') || (key !== 'timeRange' && value !== 'all')) {
        const display = key === 'timeRange' ? ({ hour: 'Last hour', '24h': 'Last 24 hours', '7d': 'Last 7 days', '30d': 'Last 30 days', custom: 'Custom range' }[value] || value) : value;
        chips.push(`<span class="filter-chip">${esc(labels[key])}: ${esc(display)}<button data-action="remove-filter" data-key="${key}" aria-label="Remove ${esc(labels[key])} filter">${UI.icon('close')}</button></span>`);
      }
    });
    if (filters.timeRange === 'custom' && (filters.startDate || filters.endDate)) chips.push(`<span class="filter-chip">${esc(filters.startDate || 'Start')} → ${esc(filters.endDate || 'End')}<button data-action="remove-filter" data-key="startDate" aria-label="Remove custom date filter">${UI.icon('close')}</button></span>`);
    return chips.length ? `<div class="active-filters">${chips.join('')}</div>` : '';
  }

  function filteredArticles() {
    const filtered = Orbit.FilterEngine.apply(state.articles || [], state.filters);
    if (state.sort === 'relevance') {
      return filtered.sort((a, b) => searchEngine.relevance(b, state.query) - searchEngine.relevance(a, state.query) || byLatest(a, b));
    }
    return filtered.sort(byLatest);
  }

  function renderDiscover() {
    state.loading = false;
    if (!state.query) {
      const recent = storage.recentSearches().slice(0, 6);
      els.root.innerHTML = `${pageHeading('UNIVERSAL SEARCH / DISCOVER', 'Follow any thread of information.', 'Search a company, founder, industry, technology, scientific subject, product or economic event. Queries are sent dynamically to available public providers.', `<button class="button" data-action="navigate-company">${UI.icon('building')} Company research</button>`)}<div class="panel"><div class="panel-body">${UI.emptyState('What would you like to understand?', 'Use the global search above. Try an exact phrase in quotes, multiple keywords, or -exclusion to narrow a search.', `<button class="button button--primary" data-action="focus-search">${UI.icon('search')} Start a universal search</button>`)}${recent.length ? `<div class="recent-list" style="justify-content:center;margin-top:10px">${recent.map((query) => `<a class="recent-chip" href="#/discover?q=${encodeURIComponent(query)}">${UI.icon('clock')} ${esc(query)}</a>`).join('')}</div>` : ''}</div></div><div class="company-disclaimer">${UI.icon('shield')}<span>ORBIT does not create example news. If a provider cannot be reached, its status and error are shown instead of substituted results.</span></div>`;
      return;
    }

    const all = state.articles || [];
    const filtered = filteredArticles();
    const visible = filtered.slice(0, state.visibleCount);
    const groups = groupMap(all);
    const cards = visible.map((article) => UI.articleCard(article, { groupCount: groups.get(article.id) || 0, bookmarked: storage.isBookmarked(article.id) })).join('');
    const f = state.filters;
    const filterPanel = `<aside class="filter-panel panel ${state.filtersOpen ? 'mobile-open' : ''}" id="filter-panel"><div class="filter-panel__header"><h2>${UI.icon('filter')} Filters <span class="result-count">${Orbit.FilterEngine.activeCount(f)}</span></h2><button data-action="reset-filters">Reset all</button></div><form id="filter-form">
      <div class="filter-group"><label for="filter-timeRange">Publication window</label><select class="select-control" id="filter-timeRange" name="timeRange" data-filter="timeRange">${timeRangeOptions(f.timeRange)}</select></div>
      <div class="filter-date-row ${f.timeRange === 'custom' ? '' : 'is-hidden'}" id="custom-date-row"><div><label for="filter-startDate">From</label><input class="input-control" id="filter-startDate" name="startDate" data-filter="startDate" type="date" value="${esc(f.startDate)}"></div><div><label for="filter-endDate">To</label><input class="input-control" id="filter-endDate" name="endDate" data-filter="endDate" type="date" value="${esc(f.endDate)}"></div></div>
      ${filterSelect('country', 'Country', Orbit.FilterEngine.options(all, 'country'), f.country)}
      ${filterSelect('publisher', 'Publisher', Orbit.FilterEngine.options(all, 'publisher'), f.publisher)}
      ${filterSelect('language', 'Language', Orbit.FilterEngine.options(all, 'language'), f.language)}
      ${filterSelect('industry', 'Industry', Orbit.FilterEngine.options(all, 'industry'), f.industry)}
      ${filterSelect('category', 'Category', Orbit.FilterEngine.options(all, 'category'), f.category)}
      ${filterSelect('company', 'Company / topic', Orbit.FilterEngine.options(all, 'company'), f.company)}
      <div class="filter-panel__footer">Filters combine with AND logic. Dates use the publication timestamp when supplied, otherwise the retrieval timestamp.</div>
    </form></aside>`;
    const retrievalError = state.providers.find((provider) => provider.status === 'error' && provider.error);
    const empty = all.length
      ? UI.emptyState('No coverage matches these filters', 'Try resetting a filter or widening the publication window. The original retrieved results are preserved.', `<button class="button" data-action="reset-filters">${UI.icon('refresh')} Reset filters</button>`)
      : UI.emptyState('No results from available sources', `The query was sent to the available providers, but none returned a matching article.${retrievalError ? ` First retrieval error: ${retrievalError.name}: ${retrievalError.error}` : ' Inspect source health before trying another query.'}`, `<button class="button" data-action="refresh">${UI.icon('refresh')} Retry providers</button><a class="button button--ghost" href="#/sources">Source details</a>`);
    els.root.innerHTML = `
      ${pageHeading('UNIVERSAL SEARCH / RESULTS', `Results for “${state.query}”`, 'Multi-source headlines and source metadata. Select a headline to inspect retrieval provenance and compare possible coverage clusters.', `<button class="button" data-action="open-company" data-company="${esc(state.query)}">${UI.icon('building')} Research as company</button><button class="button" data-action="save-search" data-query="${esc(state.query)}">${UI.icon('bookmark')} Save search</button><button class="button button--primary" data-action="refresh">${UI.icon('refresh')} Refresh</button>`, `<span class="status-dot ${state.providers.some((provider) => provider.status === 'error') ? 'status-dot--error' : ''}"></span><strong>${state.providers.filter((provider) => provider.status === 'online').length} providers online</strong><small data-last-update>${esc(lastUpdateText())}</small>`)}
      <div class="discover-toolbar"><div class="result-context"><span class="result-count">${filtered.length} ${filtered.length === 1 ? 'article' : 'articles'}</span><span>from <strong>${all.length}</strong> retrieved</span>${state.providers.some((provider) => provider.status === 'error') ? `<span title="One or more providers failed">${UI.icon('alert')} Some sources unavailable</span>` : ''}</div><div class="toolbar-actions"><button class="button button--ghost mobile-filter-button" data-action="toggle-filters">${UI.icon('filter')} Filters</button><select class="select-control" id="sort-select" aria-label="Sort articles"><option value="latest" ${state.sort === 'latest' ? 'selected' : ''}>Latest first</option><option value="relevance" ${state.sort === 'relevance' ? 'selected' : ''}>Relevance</option></select></div></div>
      ${activeFilterChips(f)}
      <div class="discover-layout">${filterPanel}<section class="feed-results"><div class="feed-results-header"><h2>Retrieved coverage</h2><span>Showing ${visible.length} of ${filtered.length}</span></div>${cards ? `<div class="feed-list">${cards}</div>` : empty}${filtered.length > state.visibleCount ? `<div class="load-more-wrap"><button class="button" data-action="load-more">Load ${Math.min(12, filtered.length - state.visibleCount)} more ${UI.icon('chevron')}</button></div>` : filtered.length ? '<div class="results-end">End of retrieved results · duplicate URLs are removed</div>' : ''}</section></div>`;
    updateLibraryCounts();
    updateLastUpdate();
  }

  function renderCompanyLanding() {
    const recent = Utils.unique([...(storage.data.recentlyViewed || []), ...(storage.data.savedCompanies || [])]).slice(0, 8);
    els.root.innerHTML = `${pageHeading('COMPANY INTELLIGENCE / RESEARCH', 'Research the source behind the headline.', 'Build a source-limited company profile from retrieved reporting, official announcements and public regulatory filings. No financial figures or corporate facts are invented.', `<button class="button" data-action="focus-search">${UI.icon('search')} Universal search</button>`)}<div class="company-landing-grid"><section class="panel company-search-card"><div class="eyebrow">NEW RESEARCH WORKSPACE</div><h2>Who or what are you investigating?</h2><p>Enter any company name. Company mode additionally checks configured official newsroom feeds and SEC EDGAR.</p><form class="company-search-form" id="company-search-form"><input class="input-control" name="company" type="search" placeholder="e.g. NVIDIA, Reliance Industries, a startup…" aria-label="Company name" required><button class="button button--primary" type="submit">${UI.icon('building')} Research company</button></form><div class="research-steps"><div class="research-step"><span>01</span><strong>Retrieve</strong><p>Independent adapters gather public records.</p></div><div class="research-step"><span>02</span><strong>Separate</strong><p>Official records stay distinct from reporting.</p></div><div class="research-step"><span>03</span><strong>Inspect</strong><p>Every section links back to its source.</p></div></div></section><section class="panel"><div class="panel-header"><div><h2>Your research library</h2><p>Saved on this device</p></div></div><div class="panel-body">${recent.length ? `<div class="saved-list">${recent.map((company) => `<div class="saved-company-row"><span>${UI.icon('building')}</span><strong>${esc(company)}</strong><a class="text-button" href="#/company?query=${encodeURIComponent(company)}">Open ${UI.icon('arrow')}</a></div>`).join('')}</div>` : UI.emptyState('No company research yet', 'Recently viewed and saved companies will appear here.', '')}</div></section></div><div class="company-disclaimer">${UI.icon('alert')}<span>Company profiles are assembled only from retrieved material. Empty sections mean information was not available; they are not evidence that a product, leader or financial fact does not exist.</span></div>`;
  }

  function companySection(number, title, iconName, articles, emptyMessage, options) {
    const opts = options || {};
    const list = (articles || []).slice(0, opts.limit || 3);
    let body;
    if (opts.timeline) {
      body = list.length ? `<div class="saved-list">${list.map((article) => `<div class="saved-company-row"><span>${UI.icon('clock')}</span><div><strong>${esc(Utils.formatDate(article.publishedAt || article.retrievedAt))}</strong><p class="timeline-headline">${esc(article.title)}</p></div><button class="text-button" data-action="open-article" data-id="${esc(article.id)}">Inspect ${UI.icon('arrow')}</button></div>`).join('')}</div>` : UI.emptyState('No dated coverage retrieved', emptyMessage, '');
    } else {
      body = list.length ? list.map((article) => UI.articleCard(article, { compact: true, bookmarked: storage.isBookmarked(article.id) })).join('') : UI.emptyState('Not available in this retrieval', emptyMessage, '');
    }
    return `<section class="panel company-section"><div class="company-section__header"><h2>${UI.icon(iconName)} <span class="section-number">${esc(number)}.</span> ${esc(title)}</h2><span>${(articles || []).length} retrieved</span></div><div class="company-section__body">${body}</div></section>`;
  }

  function renderCompany() {
    const company = state.companyQuery;
    if (!company) { renderCompanyLanding(); return; }
    state.companyLoading = false;
    const analysis = state.companyAnalysis || companyIntelligence.analyze(company, state.companyArticles || []);
    const overview = analysis.overview;
    const saved = (storage.data.savedCompanies || []).some((item) => item.toLowerCase() === company.toLowerCase());
    const latestDate = overview.latestPublication ? Utils.formatDate(overview.latestPublication) : 'Not available';
    const hero = `<section class="company-hero"><div class="company-hero__top"><div><div class="eyebrow">COMPANY RESEARCH / SOURCE-LIMITED PROFILE</div><h1>${esc(company)}</h1><p>Assembled only from retrieved headlines, official feeds and regulatory records. Third-party reporting is never promoted to verified corporate fact.</p></div><span class="badge ${overview.articleCount ? 'badge--category' : ''}">${overview.articleCount ? `${overview.articleCount} relevant records` : 'No retrieved matches'}</span></div><div class="company-hero__actions"><button class="button ${saved ? '' : 'button--primary'}" data-action="save-company" data-company="${esc(company)}">${UI.icon('bookmark')} ${saved ? 'Saved to library' : 'Save company'}</button><button class="button" data-action="favorite-topic" data-topic="${esc(company)}">${UI.icon('plus')} Favorite topic</button><button class="button button--ghost" data-action="refresh">${UI.icon('refresh')} Refresh research</button></div><div class="company-stats"><div class="company-stat"><span>RETRIEVED RECORDS</span><strong>${overview.articleCount}</strong></div><div class="company-stat"><span>OFFICIAL RECORDS</span><strong>${overview.officialCount}</strong></div><div class="company-stat"><span>PUBLISHERS</span><strong>${overview.sourceCount}</strong></div><div class="company-stat"><span>LATEST PUBLICATION</span><strong style="font-size:13px">${esc(latestDate)}</strong></div></div></section>`;
    const overviewSection = `<section class="panel company-section"><div class="company-section__header"><h2>${UI.icon('building')} 1. Company Overview</h2><span>Source-limited</span></div><div class="company-section__body"><div class="company-overview-grid"><div class="overview-item"><span>Research basis</span><strong>Retrieved coverage only</strong><p>No unverified corporate biography or financial figures are added.</p></div><div class="overview-item"><span>Official / independent split</span><strong>${overview.officialCount} official · ${Math.max(0, overview.articleCount - overview.officialCount)} third-party</strong><p>Source classification is attached to every record.</p></div><div class="overview-item"><span>Publishers in this profile</span><strong>${esc(overview.sources.slice(0, 3).join(', ') || 'None retrieved')}</strong><p>${overview.sourceCount > 3 ? `+ ${overview.sourceCount - 3} more publisher${overview.sourceCount - 3 === 1 ? '' : 's'}` : 'Original URLs are available on each card.'}</p></div><div class="overview-item"><span>Last retrieval</span><strong>${esc(overview.lastRetrieved ? Utils.formatDateTime(overview.lastRetrieved) : 'Not available')}</strong><p>Retrieval time is separate from publication time.</p></div></div></div></section>`;
    els.root.innerHTML = `${pageHeading('COMPANY INTELLIGENCE / PROFILE', company, 'A transparent research workspace built from the current provider response.', `<a class="button button--ghost" href="#/discover?q=${encodeURIComponent(company)}">${UI.icon('compass')} View universal results</a>`, `<span class="status-dot"></span><strong>Local research workspace</strong><small data-last-update>${esc(lastUpdateText())}</small>`)}${hero}<div class="company-disclaimer">${UI.icon('alert')}<span><strong>Read before relying on this profile:</strong> headlines are reports, not independent verification. Official means the record came from a configured company feed or SEC EDGAR; all other records remain third-party reporting.</span></div>${overviewSection}${companySection('2', 'Latest News', 'compass', analysis.latest, 'No matching third-party headlines were retrieved for this company.', { limit: 4 })}${companySection('3', 'Official Announcements', 'shield', analysis.official, 'No official company feed or matching SEC filing was retrieved. Third-party reports are not promoted to official status.', { limit: 3 })}${companySection('4', 'Products and Services', 'layers', analysis.products, 'No product or service details were asserted in the retrieved coverage.', { limit: 2 })}${companySection('5', 'Leadership', 'users', analysis.leadership, 'No leadership information was asserted in the retrieved coverage.', { limit: 2 })}${companySection('6', 'Financial Developments', 'trend', analysis.financial, 'No financial developments or filings were retrieved. No figures are estimated.', { limit: 3 })}${companySection('7', 'Competitors', 'globe', analysis.competitors, 'No competitor relationships were asserted in the retrieved coverage. Competitor names are not inferred.', { limit: 2 })}${companySection('8', 'Industry Developments', 'globe', analysis.industry, 'No industry developments were retrieved for this company.', { limit: 2 })}${companySection('9', 'Technology and Innovation', 'spark', analysis.technology, 'No technology or innovation details were retrieved for this company.', { limit: 2 })}${companySection('10', 'Historical Timeline', 'clock', analysis.timeline, 'This is a timeline of retrieved coverage, not a complete corporate history.', { limit: 6, timeline: true })}`;
    updateLibraryCounts();
    updateLastUpdate();
  }

  function renderTrends() {
    const articles = Utils.dedupe([...(state.dashboardArticles || []), ...(state.articles || []), ...(state.companyArticles || [])]);
    const analysis = trendAnalyzer.analyze(articles, state.trendPeriod);
    const entities = analysis.entities.slice(0, 9);
    const totalArticles = articles.length;
    els.root.innerHTML = `${pageHeading('LOCAL ANALYSIS / TREND DISCOVERY', 'See what coverage keeps returning to.', 'Frequently appearing companies, technologies, industries, people and topics are identified locally from retrieved headlines. Frequency describes coverage — not success or importance.', `<select class="select-control" id="trend-period" aria-label="Trend period"><option value="7d" ${state.trendPeriod === '7d' ? 'selected' : ''}>Last 7 days vs prior 7</option><option value="30d" ${state.trendPeriod === '30d' ? 'selected' : ''}>Last 30 days vs prior 30</option></select><button class="button button--primary" data-action="refresh">${UI.icon('refresh')} Refresh analysis</button>`, `<span class="status-dot"></span><strong>${totalArticles} headlines analyzed</strong><small>Computed in your browser</small>`)}${snapshotNotice()}${articles.length ? `<div class="trend-overview"><section class="panel coverage-panel"><div class="panel-header"><div><h2>Coverage over time</h2><p>Retrieved article count by publication or retrieval day</p></div><span class="chart-note">${UI.icon('trend')} ${esc(analysis.period)} view</span></div><div class="panel-body">${Orbit.Charts.coverageByDay(articles)}<div class="chart-note">${UI.icon('alert')} Coverage volume is not a business performance metric.</div></div></section><section class="panel"><div class="panel-header"><div><h2>How to read this</h2><p>Transparent local heuristics</p></div></div><div class="panel-body"><p class="muted-copy">Entities are matched from headlines and tags. Capitalized phrases and leadership patterns are heuristic signals, so inspect the original reporting before drawing conclusions.</p><div class="tag-row">${analysis.topics.slice(0, 5).map((topic) => `<span class="topic-tag">${esc(topic.name)} · ${topic.count}</span>`).join('') || '<span class="topic-tag">No topic signals</span>'}</div></div></section></div><div class="section-heading"><div><div class="eyebrow">FREQUENCY SIGNALS</div><h2>Recurring entities & topics</h2><p>Current period compared with the immediately preceding period.</p></div></div>${entities.length ? `<div class="trend-grid">${entities.map((entity) => `<article class="trend-card"><div class="trend-card__top">${UI.badge(entity.type, entity.type === 'Company' ? 'category' : '')}<span class="trend-delta ${entity.delta < 0 ? 'negative' : entity.delta === 0 ? 'neutral' : ''}">${entity.isNew ? 'New' : `${entity.delta > 0 ? '+' : ''}${entity.delta}%`}</span></div><h3>${esc(entity.name)}</h3><p>${entity.current} current · ${entity.previous} previous period</p><div class="trend-card__bottom"><div class="trend-card__count"><strong>${entity.current}</strong><small>retrieved articles</small></div>${Orbit.Charts.sparkline(entity.series)}</div></article>`).join('')}</div>` : UI.emptyState('No entity signals yet', 'Retrieve global coverage or run a search to analyze headlines locally.', `<button class="button" data-action="load-global">${UI.icon('globe')} Load global coverage</button>`)}<p class="trend-disclaimer">An increase in article frequency can reflect publisher attention, duplication, events or indexing changes. It does not establish that a subject is becoming more successful, important or verified.</p>` : UI.emptyState('No headlines to analyze', 'ORBIT will analyze only real retrieved headlines. Load global coverage to begin.', `<button class="button button--primary" data-action="load-global">${UI.icon('globe')} Load global coverage</button>`)}`;
  }

  function renderWatchlist() {
    const lists = storage.data.watchlists || [];
    const cards = lists.map((list) => `<section class="panel watchlist-card"><div class="watchlist-card__header"><div><h2>${esc(list.name)}</h2><p>${(list.topics || []).length} topics · created ${esc(Utils.formatDate(list.createdAt))}</p></div><button class="icon-button" data-action="delete-watchlist" data-id="${esc(list.id)}" aria-label="Delete ${esc(list.name)}">${UI.icon('trash')}</button></div><div class="watchlist-topics">${(list.topics || []).map((topic) => `<span class="watchlist-topic"><span data-action="search-topic" data-topic="${esc(topic)}">${esc(topic)}</span><button data-action="remove-topic" data-id="${esc(list.id)}" data-topic="${esc(topic)}" aria-label="Remove ${esc(topic)}">${UI.icon('close')}</button></span>`).join('') || '<span class="muted-copy">Add a company, technology or topic below.</span>'}</div><form class="watchlist-add watchlist-add-form" data-id="${esc(list.id)}"><input class="input-control" name="topic" placeholder="Add a topic…" aria-label="Topic for ${esc(list.name)}" required><button class="button" type="submit">${UI.icon('plus')} Add</button></form></section>`).join('');
    const updates = state.watchlistUpdates || [];
    els.root.innerHTML = `${pageHeading('PERSONALIZATION / WATCHLISTS', 'Keep your own intelligence threads.', 'Create custom watchlists for companies, technologies and industries. Matching developments are retrieved when you check or refresh.', `<button class="button" data-action="check-watchlist" ${state.watchlistChecking ? 'disabled' : ''}>${UI.icon('refresh')} ${state.watchlistChecking ? 'Checking…' : 'Check for updates'}</button>`)}<form class="panel create-watchlist" id="watchlist-create-form"><input class="input-control" name="name" placeholder="Name a new watchlist, e.g. AI Industry" aria-label="New watchlist name" required><button class="button button--primary" type="submit">${UI.icon('plus')} Create watchlist</button></form>${updates.length ? `<section class="panel" style="margin-bottom:18px"><div class="panel-header"><div><h2>New matching developments</h2><p>From the latest watchlist check · inspect before relying on them</p></div></div><div class="panel-body"><div class="feed-list">${updates.slice(0, 6).map((article) => UI.articleCard(article, { compact: true, bookmarked: storage.isBookmarked(article.id) })).join('')}</div></div></section>` : ''}<div class="library-grid">${cards || `<div class="panel library-empty">${UI.emptyState('Create your first watchlist', 'Group related companies or topics together, then check for matching developments without losing your place.', '')}</div>`}</div><div class="library-grid" style="margin-top:18px"><section class="panel"><div class="panel-header"><div><h2>Saved companies</h2><p>Your company research shortcuts</p></div></div><div class="panel-body">${(storage.data.savedCompanies || []).length ? `<div class="saved-list">${storage.data.savedCompanies.map((company) => `<div class="saved-company-row"><span>${UI.icon('building')}</span><strong>${esc(company)}</strong><button class="text-button" data-action="remove-saved-company" data-company="${esc(company)}">Remove</button><a class="text-button" href="#/company?query=${encodeURIComponent(company)}">Open</a></div>`).join('')}</div>` : '<p class="muted-copy">Save a company from its research page.</p>'}</div></section><section class="panel"><div class="panel-header"><div><h2>Favorite topics</h2><p>Your saved search threads</p></div></div><div class="panel-body">${(storage.data.favoriteTopics || []).length ? `<div class="recent-list">${storage.data.favoriteTopics.map((topic) => `<a class="recent-chip" href="#/discover?q=${encodeURIComponent(topic)}">${UI.icon('search')} ${esc(topic)}</a>`).join('')}</div>` : '<p class="muted-copy">Use “Favorite topic” on a company or search result.</p>'}</div></section></div>`;
    updateLibraryCounts();
  }

  function renderBookmarks() {
    const bookmarks = storage.data.bookmarks || [];
    els.root.innerHTML = `${pageHeading('PERSONAL LIBRARY / BOOKMARKS', 'Your reading list, kept local.', 'Bookmarked articles retain their original publisher, URL and retrieval metadata in this browser.', bookmarks.length ? `<button class="button button--danger" data-action="clear-bookmarks">${UI.icon('trash')} Clear library</button>` : '')}${bookmarks.length ? `<div class="feed-list">${bookmarks.map((article) => UI.articleCard(article, { bookmarked: true, groupCount: groupMap(bookmarks).get(article.id) || 0 })).join('')}</div>` : `<div class="panel">${UI.emptyState('No bookmarked articles', 'Use the bookmark icon on any news card to keep it here. Bookmarks never leave this browser.', `<a class="button button--primary" href="#/discover">${UI.icon('compass')} Discover news</a>`)}</div>`}`;
    updateLibraryCounts();
  }

  function renderSources() {
    let providers = state.providers.length ? state.providers : state.dashboardProviders;
    if (!providers.length) {
      providers = [{ id: 'gdelt', name: 'GDELT DOC 2.0', type: 'gdelt', description: 'Global article index', status: 'not-requested', articleCount: 0 }, ...Config.FEEDS.map((feed) => ({ id: feed.id, name: feed.name, type: feed.type, description: feed.description, status: 'not-requested', articleCount: 0 }))];
    }
    if (!providers.some((provider) => provider.id === 'sec-edgar')) {
      providers = [...providers, { id: 'sec-edgar', name: 'SEC EDGAR', type: 'sec', description: 'Official company filings · available in company research mode', status: 'not-requested', articleCount: 0 }];
    }
    const online = providers.filter((provider) => provider.status === 'online' || provider.status === 'cached').length;
    const errors = providers.filter((provider) => provider.status === 'error').length;
    const cards = providers.map((provider) => `<section class="panel source-card"><div class="source-card__header"><div><h3>${esc(provider.name)}</h3><p>${esc(provider.description || (provider.type === 'gdelt' ? 'Global news index' : provider.type === 'sec' ? 'Public regulatory filings' : 'Public RSS / Atom feed'))}</p></div>${UI.badge(provider.status === 'online' ? 'Online' : provider.status === 'cached' ? 'Cached fallback' : provider.status === 'error' ? 'Unavailable' : provider.status === 'loading' ? 'Loading' : 'Not requested', provider.status === 'online' ? 'official' : provider.status === 'error' ? 'claim' : '')}</div><div class="source-card__meta"><span>${UI.icon('file')} ${provider.articleCount || 0} articles</span><span>${UI.icon('globe')} ${esc(provider.type || 'provider')}</span>${provider.retrievedVia ? `<span>${UI.icon('link')} ${esc(provider.retrievedVia === 'relay' ? 'public relay' : 'direct')}</span>` : ''}</div>${provider.error ? `<div class="source-error">${esc(provider.error)}</div>` : ''}${provider.retrievedAt ? `<div class="source-card__meta"><span>${UI.icon('clock')} ${esc(Utils.relativeTime(provider.retrievedAt))}</span></div>` : ''}</section>`).join('');
    els.root.innerHTML = `${pageHeading('SOURCE TRANSPARENCY / SETTINGS', 'Know where every record comes from.', 'Independent adapters fail in isolation. Cached successful results remain available when a provider cannot be reached.', `<button class="button button--primary" data-action="refresh">${UI.icon('refresh')} Refresh sources</button>`, `<span class="status-dot ${errors ? 'status-dot--error' : ''}"></span><strong>${online} responding · ${errors} unavailable</strong><small data-last-update>${esc(lastUpdateText())}</small>`)}${snapshotNotice()}<div class="source-summary">${UI.statCard('RESPONDING', `${online}/${providers.length}`, 'Current adapter responses', 'shield', 'teal')}${UI.statCard('RETRIEVAL ERRORS', errors, 'Errors are never replaced with fabricated news', 'alert', errors ? 'purple' : '')}${UI.statCard('CACHE', Object.keys(storage.cache || {}).length, 'Saved retrieval responses · library preserved', 'database')}</div><div class="source-grid">${cards}</div><section class="panel settings-panel"><div class="panel-header"><div><h2>Retrieval & personalization</h2><p>Static hosting · browser storage · no API keys</p></div></div><div class="panel-body"><div class="settings-row"><div><strong>Automatic refresh</strong><p>Checks the current news view every 5–15 minutes when the tab is visible.</p></div><select class="select-control" id="refresh-interval" aria-label="Automatic refresh interval">${[5, 10, 15].map((value) => `<option value="${value}" ${Number(storage.data.refreshMinutes) === value ? 'selected' : ''}>Every ${value} minutes</option>`).join('')}</select></div><div class="settings-row"><div><strong>Color theme</strong><p>Preference is saved in LocalStorage.</p></div><button class="button" data-action="toggle-theme">${UI.icon(storage.data.theme === 'light' ? 'moon' : 'sun')} Switch theme</button></div><div class="settings-row"><div><strong>Provider retrieval</strong><p>Direct requests are attempted first. An optional public CORS relay fallback is disabled by default; if explicitly enabled in config, it is labeled on the article.</p></div><div class="settings-actions"><button class="button" data-action="clear-cache">${UI.icon('trash')} Clear retrieval cache</button></div></div><div class="settings-row"><div><strong>Your data</strong><p>Search history, bookmarks, watchlists and preferences use LocalStorage. Clear retrieval cache does not delete your library.</p></div><span class="badge badge--official">On this device</span></div></div></section>`;
    updateLastUpdate();
  }

  function renderCurrentView() {
    if (state.route === 'dashboard') renderDashboard();
    else if (state.route === 'discover') renderDiscover();
    else if (state.route === 'company') state.companyQuery ? renderCompany() : renderCompanyLanding();
    else if (state.route === 'trends') renderTrends();
    else if (state.route === 'watchlist') renderWatchlist();
    else if (state.route === 'bookmarks') renderBookmarks();
    else if (state.route === 'sources') renderSources();
  }

  function findArticle(id) {
    const all = Utils.dedupe([...(state.articles || []), ...(state.dashboardArticles || []), ...(state.companyArticles || []), ...(storage.data.bookmarks || [])]);
    return all.find((article) => article.id === id || Utils.articleKey(article) === id);
  }

  function openModal(content, wide) {
    els.modalRoot.innerHTML = `<div class="modal-backdrop" data-action="close-modal"><section class="modal ${wide ? 'modal--wide' : ''}" role="dialog" aria-modal="true" aria-label="Article details" data-modal-panel><div class="modal__header"><div class="eyebrow">SOURCE TRANSPARENCY</div><button class="icon-button" data-action="close-modal" aria-label="Close dialog">${UI.icon('close')}</button></div>${content}</section></div>`;
    const closeButton = els.modalRoot.querySelector('[data-action="close-modal"].icon-button');
    if (closeButton) closeButton.focus();
  }

  function closeModal() {
    state.modalArticleId = null;
    els.modalRoot.innerHTML = '';
  }

  function openArticleModal(article) {
    if (!article) return;
    state.modalArticleId = article.id;
    const url = Utils.safeUrl(article.url);
    const verification = Utils.verificationLabel(article);
    const claim = /Unverified|Analysis/.test(verification);
    const groups = Orbit.NewsAggregator.groupCoverage([...(state.articles || []), ...(state.dashboardArticles || []), ...(state.companyArticles || []), ...(storage.data.bookmarks || [])]);
    const group = groups.find((candidate) => candidate.articles.some((item) => item.id === article.id));
    const bookmarked = storage.isBookmarked(article.id);
    const content = `<div class="modal__body"><h2>${esc(article.title)}</h2><div class="modal__tags">${UI.badge(article.category || 'General', 'category')}${UI.badge(article.official ? 'Official source' : 'Independent / third-party', article.official ? 'official' : 'independent')}</div><p class="modal__summary">${esc(article.summary || 'This record contains a headline and source metadata only. Open the original publisher for the complete report; ORBIT does not reproduce full copyrighted articles.')}</p><div class="verification-box ${claim ? 'verification-box--claim' : ''}"><strong>${UI.icon(article.official ? 'shield' : 'alert')} ${esc(verification)}</strong><p>Publication and retrieval timestamps are distinct. Allegations and analysis are labeled for review, not presented as established fact.</p></div><div class="metadata-grid"><div class="metadata-item"><span>Original publisher</span><strong>${esc(article.publisher || 'Unknown')}</strong></div><div class="metadata-item"><span>Source type</span><strong>${esc(Utils.sourceTypeLabel(article))}</strong></div><div class="metadata-item"><span>Publication timestamp</span><strong>${esc(publicationLabel(article))}</strong></div><div class="metadata-item"><span>Retrieval timestamp</span><strong>${esc(Utils.formatDateTime(article.retrievedAt))}</strong></div><div class="metadata-item"><span>Original article URL</span>${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(url)} ${UI.icon('external')}</a>` : '<strong>Unavailable</strong>'}</div><div class="metadata-item"><span>Attribution route</span><strong>${esc(article.sourceAttribution || article.sourceName || 'Public source')}</strong></div></div><div class="modal__actions"><button class="button ${bookmarked ? '' : 'button--primary'}" data-action="bookmark" data-id="${esc(article.id)}">${UI.icon('bookmark')} ${bookmarked ? 'Remove bookmark' : 'Bookmark'}</button><button class="button" data-action="share" data-id="${esc(article.id)}">${UI.icon('share')} Share</button>${group ? `<button class="button" data-action="compare-coverage" data-id="${esc(article.id)}">${UI.icon('layers')} Compare ${group.articles.length} reports</button>` : ''}${url ? `<a class="button button--primary" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Read original ${UI.icon('external')}</a>` : ''}</div></div>`;
    openModal(content, Boolean(group));
  }

  function openCoverageModal(article) {
    const articles = [...(state.articles || []), ...(state.dashboardArticles || []), ...(state.companyArticles || []), ...(storage.data.bookmarks || [])];
    const group = Orbit.NewsAggregator.groupCoverage(articles).find((candidate) => candidate.articles.some((item) => item.id === article.id));
    if (!group) { toast('No similar coverage cluster was found in the current retrieval.'); return; }
    const content = `<div class="modal__body"><div class="eyebrow">POSSIBLE COVERAGE CLUSTER</div><h2 style="margin:7px 0 8px">Compare ${group.articles.length} reports</h2><p class="muted-copy">These headlines have similar normalized wording. This is a comparison aid, not proof that every report describes the same event.</p><div class="coverage-compare-list">${group.articles.map((item) => `<div class="coverage-compare-item"><h3>${esc(item.title)}</h3><p>${esc(item.publisher)} · ${esc(Utils.formatDateTime(item.publishedAt))} · ${item.official ? 'Official source' : 'Third-party report'}</p>${Utils.safeUrl(item.url) ? `<a href="${esc(Utils.safeUrl(item.url))}" target="_blank" rel="noopener noreferrer">Open original report ${UI.icon('external')}</a>` : ''}</div>`).join('')}</div></div>`;
    openModal(content, true);
  }

  async function shareArticle(article) {
    if (!article) return;
    const url = Utils.safeUrl(article.url);
    const shareData = { title: article.title || 'ORBIT Intelligence article', text: `${article.title} — ${article.publisher || 'original publisher'}`, url: url || window.location.href };
    if (navigator.share) {
      try { await navigator.share(shareData); return; } catch (error) { if (error.name === 'AbortError') return; }
    }
    try {
      if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(`${article.title}\n${url || window.location.href}`);
      else {
        const textarea = document.createElement('textarea');
        textarea.value = `${article.title}\n${url || window.location.href}`;
        textarea.style.position = 'fixed'; textarea.style.opacity = '0';
        document.body.appendChild(textarea); textarea.select(); document.execCommand('copy'); textarea.remove();
      }
      toast('Article link copied to clipboard.');
    } catch (error) {
      toast('Sharing is unavailable in this browser. Use the original article link.', 'error');
    }
  }

  function toast(message, type) {
    if (!els.toastRoot) return;
    const element = document.createElement('div');
    element.className = `toast ${type === 'error' ? 'toast--error' : ''}`;
    element.innerHTML = `${UI.icon(type === 'error' ? 'alert' : 'check')}<span>${esc(message)}</span>`;
    els.toastRoot.appendChild(element);
    window.setTimeout(() => element.remove(), 4200);
  }

  function refreshCurrent(auto) {
    if (state.route === 'dashboard') return loadDashboard(true);
    if (state.route === 'discover' && state.query) return performSearch(state.query, { force: true, remember: false });
    if (state.route === 'company' && state.companyQuery) return loadCompany(state.companyQuery, true);
    if (state.route === 'trends') return loadDashboard(true).then(() => { if (state.route === 'trends') renderTrends(); });
    if (state.route === 'watchlist') return checkWatchlistUpdates(true);
    if (state.route === 'sources') return loadDashboard(true);
    if (!auto) toast('This library is stored locally; no retrieval is needed.');
    return Promise.resolve();
  }

  function autoRefresh() {
    if (document.hidden) return;
    const interval = Number(storage.data.refreshMinutes || Config.DEFAULT_REFRESH_MINUTES) * 60000;
    if (Date.now() - state.lastAutoRefresh < interval) return;
    if (!['dashboard', 'discover', 'company', 'trends', 'watchlist', 'sources'].includes(state.route)) return;
    state.lastAutoRefresh = Date.now();
    refreshCurrent(true);
  }

  async function checkWatchlistUpdates(force) {
    if (state.watchlistChecking) return;
    const topics = Utils.unique((storage.data.watchlists || []).flatMap((list) => list.topics || [])).slice(0, 6);
    if (!topics.length) { toast('Add a topic to a watchlist before checking for updates.'); return; }
    state.watchlistChecking = true;
    if (state.route === 'watchlist') renderWatchlist();
    setConnection('loading', 'Checking watchlists');
    try {
      const settled = await Promise.allSettled(topics.map((topic) => aggregator.search(topic, { force: Boolean(force) })));
      const retrieved = settled.filter((entry) => entry.status === 'fulfilled').flatMap((entry) => entry.value.articles || []);
      const previousSeen = new Set(storage.data.watchlistSeen || []);
      const newArticles = Utils.dedupe(retrieved).filter((article) => !previousSeen.has(Utils.articleKey(article)));
      const seen = Utils.unique([...(storage.data.watchlistSeen || []), ...Utils.dedupe(retrieved).map((article) => Utils.articleKey(article))]).slice(-2000);
      storage.data.watchlistSeen = seen;
      storage.save();
      state.watchlistUpdates = newArticles.length ? newArticles : Utils.dedupe(retrieved).slice(0, 12);
      state.watchlistChecked = true;
      state.watchlistChecking = false;
      setConnection('online', 'Watchlist checked');
      if (state.route === 'watchlist') renderWatchlist();
      toast(newArticles.length ? `${newArticles.length} new matching developments retrieved.` : 'Watchlist check complete; no new unseen articles.');
    } catch (error) {
      state.watchlistChecking = false;
      setConnection('error', 'Watchlist error');
      if (state.route === 'watchlist') renderWatchlist();
      toast(error.message || 'Watchlist check failed.', 'error');
    }
  }

  function submitSearch(event) {
    event.preventDefault();
    const query = els.searchInput.value.trim();
    if (!query) { els.searchInput.focus(); return; }
    storage.addSearch(query);
    hideSuggestions();
    if (els.searchMode.value === 'company') navigate('company', { query });
    else navigate('discover', { q: query });
  }

  function showSuggestions() {
    const query = els.searchInput.value.trim();
    const recent = storage.recentSearches();
    const suggestions = searchEngine.suggest(query, recent);
    if (!suggestions.length && !query) { hideSuggestions(); return; }
    els.suggestions.innerHTML = `<div class="suggestion-label">${query ? 'SEARCH SUGGESTIONS' : 'RECENT SEARCHES'}</div>${suggestions.map((suggestion) => `<button class="suggestion-item" type="button" role="option" data-suggestion="${esc(suggestion)}">${UI.icon(query ? 'search' : 'clock')}<span>${esc(suggestion)}</span>${recent.includes(suggestion) ? '<small>Recent</small>' : ''}</button>`).join('')}${recent.length ? `<button class="suggestion-item suggestion-clear" type="button" data-action="clear-history">${UI.icon('trash')} Clear search history</button>` : ''}`;
    els.suggestions.hidden = false;
    els.suggestions.querySelectorAll('[data-suggestion]').forEach((button) => {
      button.addEventListener('click', () => {
        els.searchInput.value = button.dataset.suggestion;
        els.searchForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      });
    });
  }

  function hideSuggestions() {
    if (els.suggestions) els.suggestions.hidden = true;
  }

  function openSidebar() {
    els.sidebar.classList.add('open');
    els.scrim.hidden = false;
  }

  function closeSidebar() {
    if (!els.sidebar) return;
    els.sidebar.classList.remove('open');
    if (els.scrim) els.scrim.hidden = true;
  }

  function bindEvents() {
    els.searchForm.addEventListener('submit', submitSearch);
    els.searchInput.addEventListener('input', Utils.debounce(() => {
      els.searchClear.hidden = !els.searchInput.value;
      showSuggestions();
    }, 140));
    els.searchInput.addEventListener('focus', showSuggestions);
    els.searchInput.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') { hideSuggestions(); els.searchInput.blur(); }
      if (event.key === 'ArrowDown' && !els.suggestions.hidden) {
        const first = els.suggestions.querySelector('.suggestion-item:not(.suggestion-clear)');
        if (first) { event.preventDefault(); first.focus(); }
      }
    });
    els.searchClear.addEventListener('click', () => { els.searchInput.value = ''; els.searchClear.hidden = true; hideSuggestions(); els.searchInput.focus(); });
    document.getElementById('mobile-menu').addEventListener('click', openSidebar);
    els.scrim.addEventListener('click', closeSidebar);
    els.refreshButton.addEventListener('click', () => refreshCurrent(false));
    document.getElementById('theme-toggle').addEventListener('click', toggleTheme);
    document.getElementById('sidebar-theme').addEventListener('click', toggleTheme);
    window.addEventListener('hashchange', handleRoute);
    document.addEventListener('click', handleDocumentClick);
    document.addEventListener('change', handleDocumentChange);
    document.addEventListener('submit', handleDocumentSubmit);
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') { closeModal(); hideSuggestions(); closeSidebar(); }
    });
    document.addEventListener('error', (event) => {
      if (event.target && event.target.tagName === 'IMG') {
        const container = event.target.closest('.news-card__image');
        if (container) container.remove();
        else event.target.style.display = 'none';
      }
    }, true);
    document.addEventListener('click', (event) => {
      if (!event.target.closest('.topbar-search-wrap')) hideSuggestions();
    });
  }

  function handleDocumentClick(event) {
    const routeLink = event.target.closest('a[data-route]');
    if (routeLink) closeSidebar();
    const actionElement = event.target.closest('[data-action]');
    if (!actionElement) return;
    const action = actionElement.dataset.action;
    const id = actionElement.dataset.id;
    const article = id ? findArticle(id) : null;
    if (action === 'close-modal') {
      if (actionElement.classList.contains('modal-backdrop') && event.target !== actionElement) return;
      event.preventDefault(); closeModal(); return;
    }
    if (actionElement.tagName === 'BUTTON' || actionElement.tagName === 'A') event.preventDefault();
    if (action === 'open-article' && article) openArticleModal(article);
    else if (action === 'bookmark' && article) {
      const added = storage.toggleBookmark(article);
      updateLibraryCounts();
      toast(added ? 'Article saved to your local library.' : 'Bookmark removed.');
      renderCurrentView();
      if (state.modalArticleId === article.id) openArticleModal(findArticle(article.id) || article);
    } else if (action === 'share' && article) shareArticle(article);
    else if (action === 'compare-coverage' && article) openCoverageModal(article);
    else if (action === 'refresh') refreshCurrent(false);
    else if (action === 'toggle-theme') toggleTheme();
    else if (action === 'focus-search') { els.searchInput.focus(); els.searchInput.select(); }
    else if (action === 'navigate-company') navigate('company', state.query ? { query: state.query } : {});
    else if (action === 'open-company') navigate('company', { query: actionElement.dataset.company || state.query });
    else if (action === 'load-global') { if (state.route === 'trends') loadDashboard(true); else navigate('dashboard'); }
    else if (action === 'load-more') { state.visibleCount += 12; renderDiscover(); }
    else if (action === 'toggle-filters') {
      state.filtersOpen = !state.filtersOpen;
      const panel = document.getElementById('filter-panel');
      if (panel) panel.classList.toggle('mobile-open', state.filtersOpen);
    }
    else if (action === 'reset-filters') { state.filters = Orbit.FilterEngine.defaults(); storage.setFilters(state.filters); state.visibleCount = 12; renderDiscover(); }
    else if (action === 'remove-filter') {
      const key = actionElement.dataset.key;
      if (key === 'startDate' || key === 'endDate') { state.filters.startDate = ''; state.filters.endDate = ''; state.filters.timeRange = 'any'; }
      else state.filters[key] = key === 'timeRange' ? 'any' : 'all';
      storage.setFilters(state.filters); state.visibleCount = 12; renderDiscover();
    } else if (action === 'clear-history') { storage.clearHistory(); hideSuggestions(); toast('Search history cleared.'); }
    else if (action === 'clear-cache') { storage.clearCache(); toast('Retrieval cache cleared. Your bookmarks and watchlists were preserved.'); }
    else if (action === 'save-company') { storage.saveCompany(actionElement.dataset.company); toast('Company saved to your local library.'); renderCurrentView(); }
    else if (action === 'save-search') { storage.saveSearch(actionElement.dataset.query); toast('Search saved to your local library.'); renderCurrentView(); }
    else if (action === 'save-dashboard') { storage.saveDashboardConfig({ name: `Dashboard ${new Date().toLocaleDateString()}`, filters: state.filters }); toast('Dashboard view saved.'); renderDashboard(); }
    else if (action === 'open-dashboard') {
      const dashboard = (storage.data.customDashboards || []).find((entry) => entry.id === id);
      if (dashboard) { state.filters = Orbit.FilterEngine.normalize(dashboard.config.filters || dashboard.config); storage.setFilters(state.filters); navigate('dashboard'); toast(`Opened ${dashboard.name}.`); }
    }
    else if (action === 'remove-saved-company') { storage.removeSavedCompany(actionElement.dataset.company); renderWatchlist(); toast('Company removed from saved companies.'); }
    else if (action === 'favorite-topic') { storage.addFavoriteTopic(actionElement.dataset.topic); toast('Topic added to favorites.'); renderCurrentView(); }
    else if (action === 'delete-watchlist') { storage.deleteWatchlist(id); state.watchlistUpdates = []; renderWatchlist(); toast('Watchlist deleted.'); }
    else if (action === 'remove-topic') { storage.removeTopicFromWatchlist(id, actionElement.dataset.topic); renderWatchlist(); }
    else if (action === 'search-topic') navigate('discover', { q: actionElement.dataset.topic });
    else if (action === 'check-watchlist') checkWatchlistUpdates(true);
    else if (action === 'clear-bookmarks') { storage.data.bookmarks = []; storage.save(); updateLibraryCounts(); renderBookmarks(); toast('Bookmark library cleared.'); }
  }

  function handleDocumentChange(event) {
    const target = event.target;
    if (target.id === 'sort-select') { state.sort = target.value; state.visibleCount = 12; renderDiscover(); }
    else if (target.id === 'trend-period') { state.trendPeriod = target.value; renderTrends(); }
    else if (target.id === 'refresh-interval') { const value = storage.setRefreshMinutes(target.value); state.lastAutoRefresh = Date.now(); toast(`Automatic refresh set to every ${value} minutes.`); }
    else if (target.matches('[data-filter]')) {
      state.filters[target.dataset.filter] = target.value;
      if (target.dataset.filter === 'timeRange' && target.value !== 'custom') { state.filters.startDate = ''; state.filters.endDate = ''; }
      storage.setFilters(state.filters); state.visibleCount = 12; renderDiscover();
    }
  }

  function handleDocumentSubmit(event) {
    const form = event.target;
    if (form.id === 'filter-form') {
      event.preventDefault();
      const data = new FormData(form);
      state.filters = Orbit.FilterEngine.normalize(Object.fromEntries(data.entries()));
      storage.setFilters(state.filters); state.visibleCount = 12; renderDiscover();
    } else if (form.id === 'company-search-form') {
      event.preventDefault();
      const company = String(new FormData(form).get('company') || '').trim();
      if (company) navigate('company', { query: company });
    } else if (form.id === 'watchlist-create-form') {
      event.preventDefault();
      try {
        const name = String(new FormData(form).get('name') || '').trim();
        storage.createWatchlist(name); form.reset(); renderWatchlist(); toast('Watchlist created.');
      } catch (error) { toast(error.message, 'error'); }
    } else if (form.classList.contains('watchlist-add-form')) {
      event.preventDefault();
      const topic = String(new FormData(form).get('topic') || '').trim();
      if (topic) { storage.addTopicToWatchlist(form.dataset.id, topic); renderWatchlist(); toast('Topic added to watchlist.'); }
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
