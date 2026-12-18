(function () {
  'use strict';

  const Orbit = (window.Orbit = window.Orbit || {});
  const Config = Orbit.Config;

  const defaults = () => ({
    searchHistory: [],
    savedCompanies: [],
    favoriteTopics: [],
    savedSearches: [],
    bookmarks: [],
    watchlists: [],
    customDashboards: [],
    selectedFilters: { ...Config.FILTER_DEFAULTS },
    theme: 'dark',
    refreshMinutes: Config.DEFAULT_REFRESH_MINUTES,
    recentlyViewed: [],
    watchlistSeen: [],
    lastSuccessfulUpdate: null
  });

  class DataStorage {
    constructor() {
      this.memory = {};
      const saved = this.read(Config.STORAGE_KEY, {});
      this.data = {
        ...defaults(),
        ...saved,
        selectedFilters: { ...Config.FILTER_DEFAULTS, ...(saved.selectedFilters || {}) }
      };
      this.cache = this.read(Config.CACHE_KEY, {});
      this.applyTheme();
    }

    read(key, fallback) {
      try {
        const raw = window.localStorage.getItem(key);
        if (!raw) return fallback;
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? parsed : fallback;
      } catch (error) {
        return this.memory[key] ? JSON.parse(this.memory[key]) : fallback;
      }
    }

    write(key, value) {
      const serialized = JSON.stringify(value);
      this.memory[key] = serialized;
      try {
        window.localStorage.setItem(key, serialized);
        return true;
      } catch (error) {
        // The in-memory copy keeps the current session usable when storage is
        // disabled or full. The UI still reports that persistence may be limited.
        return false;
      }
    }

    save() {
      return this.write(Config.STORAGE_KEY, this.data);
    }

    update(patch) {
      this.data = { ...this.data, ...patch };
      this.save();
      return this.data;
    }

    applyTheme() {
      if (typeof document !== 'undefined') {
        document.documentElement.dataset.theme = this.data.theme === 'light' ? 'light' : 'dark';
      }
    }

    setTheme(theme) {
      this.update({ theme: theme === 'light' ? 'light' : 'dark' });
      this.applyTheme();
    }

    toggleTheme() {
      this.setTheme(this.data.theme === 'light' ? 'dark' : 'light');
      return this.data.theme;
    }

    addSearch(query) {
      const clean = String(query || '').trim();
      if (!clean) return;
      const entry = { query: clean, at: new Date().toISOString() };
      this.data.searchHistory = [entry, ...this.data.searchHistory.filter((item) => item.query.toLowerCase() !== clean.toLowerCase())].slice(0, 30);
      this.save();
    }

    clearHistory() {
      this.update({ searchHistory: [] });
    }

    recentSearches() {
      return (this.data.searchHistory || []).map((item) => item.query);
    }

    isBookmarked(urlOrId) {
      return (this.data.bookmarks || []).some((article) => article.url === urlOrId || article.id === urlOrId);
    }

    toggleBookmark(article) {
      const existing = (this.data.bookmarks || []).find((item) => item.id === article.id || (item.url && article.url && item.url === article.url));
      if (existing) {
        this.data.bookmarks = this.data.bookmarks.filter((item) => item !== existing);
      } else {
        this.data.bookmarks = [article, ...(this.data.bookmarks || [])].slice(0, 500);
      }
      this.save();
      return !existing;
    }

    removeBookmark(id) {
      this.data.bookmarks = (this.data.bookmarks || []).filter((article) => article.id !== id);
      this.save();
    }

    saveCompany(company) {
      const clean = String(company || '').trim();
      if (!clean) return;
      if (!this.data.savedCompanies.some((item) => item.toLowerCase() === clean.toLowerCase())) {
        this.data.savedCompanies.unshift(clean);
        this.data.savedCompanies = this.data.savedCompanies.slice(0, 100);
        this.save();
      }
    }

    removeSavedCompany(company) {
      this.data.savedCompanies = (this.data.savedCompanies || []).filter((item) => item.toLowerCase() !== String(company).toLowerCase());
      this.save();
    }

    addFavoriteTopic(topic) {
      const clean = String(topic || '').trim();
      if (!clean) return;
      if (!this.data.favoriteTopics.some((item) => item.toLowerCase() === clean.toLowerCase())) {
        this.data.favoriteTopics.unshift(clean);
        this.data.favoriteTopics = this.data.favoriteTopics.slice(0, 100);
        this.save();
      }
    }

    saveSearch(query) {
      const clean = String(query || '').trim();
      if (!clean) return;
      this.data.savedSearches = this.data.savedSearches || [];
      if (!this.data.savedSearches.some((item) => item.query.toLowerCase() === clean.toLowerCase())) {
        this.data.savedSearches.unshift({ query: clean, at: new Date().toISOString() });
        this.data.savedSearches = this.data.savedSearches.slice(0, 100);
        this.save();
      }
    }

    removeSavedSearch(query) {
      this.data.savedSearches = (this.data.savedSearches || []).filter((item) => item.query.toLowerCase() !== String(query).toLowerCase());
      this.save();
    }

    addRecentCompany(company) {
      const clean = String(company || '').trim();
      if (!clean) return;
      this.data.recentlyViewed = [clean, ...(this.data.recentlyViewed || []).filter((item) => item.toLowerCase() !== clean.toLowerCase())].slice(0, 12);
      this.save();
    }

    createWatchlist(name) {
      const clean = String(name || '').trim();
      if (!clean) throw new Error('Give your watchlist a name.');
      const watchlist = { id: `wl-${Date.now().toString(36)}`, name: clean, topics: [], createdAt: new Date().toISOString() };
      this.data.watchlists.push(watchlist);
      this.save();
      return watchlist;
    }

    deleteWatchlist(id) {
      this.data.watchlists = (this.data.watchlists || []).filter((list) => list.id !== id);
      this.save();
    }

    addTopicToWatchlist(id, topic) {
      const clean = String(topic || '').trim();
      const list = (this.data.watchlists || []).find((item) => item.id === id);
      if (!list || !clean) return;
      if (!list.topics.some((item) => item.toLowerCase() === clean.toLowerCase())) list.topics.push(clean);
      this.save();
    }

    removeTopicFromWatchlist(id, topic) {
      const list = (this.data.watchlists || []).find((item) => item.id === id);
      if (!list) return;
      list.topics = list.topics.filter((item) => item !== topic);
      this.save();
    }

    setFilters(filters) {
      this.data.selectedFilters = { ...Config.FILTER_DEFAULTS, ...filters };
      this.save();
    }

    setRefreshMinutes(minutes) {
      const value = Math.min(15, Math.max(5, Number(minutes) || Config.DEFAULT_REFRESH_MINUTES));
      this.update({ refreshMinutes: value });
      return value;
    }

    setLastSuccessfulUpdate(value) {
      this.update({ lastSuccessfulUpdate: value || new Date().toISOString() });
    }

    cacheGet(key) {
      return this.cache && this.cache[key] ? this.cache[key] : null;
    }

    cacheSet(key, value) {
      if (!this.cache || typeof this.cache !== 'object') this.cache = {};
      this.cache[key] = value;
      // Keep the local cache bounded; cached articles are never needed for
      // bookmarks or personalization, which have their own storage.
      const keys = Object.keys(this.cache);
      if (keys.length > 24) {
        keys.sort((a, b) => (this.cache[a].createdAt || 0) - (this.cache[b].createdAt || 0));
        keys.slice(0, keys.length - 24).forEach((oldKey) => delete this.cache[oldKey]);
      }
      return this.write(Config.CACHE_KEY, this.cache);
    }

    clearCache() {
      this.cache = {};
      return this.write(Config.CACHE_KEY, {});
    }

    saveDashboardConfig(config) {
      const entry = { id: `dash-${Date.now().toString(36)}`, name: config.name || 'My dashboard', config, createdAt: new Date().toISOString() };
      this.data.customDashboards = this.data.customDashboards || [];
      this.data.customDashboards.push(entry);
      this.save();
      return entry;
    }
  }

  Orbit.DataStorage = DataStorage;
})();
