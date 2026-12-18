(function () {
  'use strict';

  const Orbit = (window.Orbit = window.Orbit || {});
  const Config = Orbit.Config;
  const Utils = Orbit.Utils;

  class NewsAggregator {
    constructor(storage) {
      this.storage = storage;
      this.engine = new Orbit.SearchEngine();
      this.listeners = new Set();
    }

    subscribe(listener) {
      this.listeners.add(listener);
      return () => this.listeners.delete(listener);
    }

    emit(statuses) {
      this.listeners.forEach((listener) => {
        try { listener(statuses); } catch (error) { /* A UI listener must not break retrieval. */ }
      });
    }

    companyFeedConfigs(query) {
      const clean = String(query || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      const aliases = {
        'nvidia corporation': 'nvidia', 'nvidia corp': 'nvidia',
        'alphabet': 'google', 'google llc': 'google',
        'microsoft corporation': 'microsoft', 'apple inc': 'apple'
      };
      const key = aliases[clean] || clean;
      return (Config.COMPANY_FEEDS[key] || []).map((feed) => ({
        ...feed,
        type: 'company_rss',
        providerId: feed.id,
        language: 'en',
        country: 'US',
        countryName: 'United States',
        official: true
      }));
    }

    providerConfigs(query, options) {
      const opts = options || {};
      const configs = [
        { id: 'gdelt', providerId: 'gdelt', name: 'GDELT DOC 2.0', type: 'gdelt', description: 'Global article index' },
        ...Config.FEEDS.map((feed) => ({ ...feed, providerId: feed.id }))
      ];
      if (opts.companyMode && String(query || '').trim()) {
        this.companyFeedConfigs(query).forEach((feed) => configs.push(feed));
        configs.push({ id: 'sec-edgar', providerId: 'sec-edgar', name: 'SEC EDGAR', type: 'sec', description: 'Official company filings' });
      }
      return configs;
    }

    cacheKey(query, options) {
      const opts = options || {};
      return Utils.hash(JSON.stringify({
        query: String(query || '').trim().toLowerCase(),
        companyMode: Boolean(opts.companyMode),
        timeRange: opts.timeRange || 'any',
        startDate: opts.startDate || '',
        endDate: opts.endDate || ''
      }));
    }

    freshCache(entry) {
      return entry && entry.createdAt && Date.now() - new Date(entry.createdAt).getTime() < Config.CACHE_TTL_MS;
    }

    cachedResult(entry, key) {
      return {
        articles: Utils.dedupe(entry.articles || []),
        providers: entry.providers || [],
        fromCache: true,
        stale: !this.freshCache(entry),
        lastSuccessfulUpdate: entry.lastSuccessfulUpdate || entry.createdAt || null,
        cacheKey: key
      };
    }

    async search(query, options) {
      const clean = String(query || '').trim();
      const opts = options || {};
      const key = this.cacheKey(clean, opts);
      const cached = this.storage.cacheGet(key);
      if (!opts.force && this.freshCache(cached)) return this.cachedResult(cached, key);

      const configs = this.providerConfigs(clean, opts);
      const initialStatuses = configs.map((config) => ({
        id: config.id, name: config.name, type: config.type, status: 'loading', articleCount: 0, error: ''
      }));
      this.emit(initialStatuses);

      // Each adapter has its own promise. allSettled is intentional: a CORS
      // failure, malformed feed, or rate-limit response cannot erase other
      // providers' successful results.
      const tasks = configs.map((config) => {
        let provider;
        try {
          provider = Orbit.Providers.createProvider(config, clean, { ...opts, company: clean });
        } catch (error) {
          return Promise.resolve({ config, articles: [], error });
        }
        return Promise.resolve()
          .then(() => provider.fetch(clean, opts))
          .then((articles) => ({ config, articles: Array.isArray(articles) ? articles : [], error: null }))
          .catch((error) => ({ config, articles: [], error }));
      });
      const settled = await Promise.allSettled(tasks);
      const results = settled.map((entry, index) => {
        if (entry.status === 'fulfilled') return entry.value;
        return { config: configs[index], articles: [], error: entry.reason || new Error('Provider failed.') };
      });

      const cachedByProvider = new Map();
      if (cached && Array.isArray(cached.articles)) {
        cached.articles.forEach((article) => {
          if (!cachedByProvider.has(article.providerId)) cachedByProvider.set(article.providerId, { id: article.providerId, articles: [] });
          cachedByProvider.get(article.providerId).articles.push(article);
        });
      }
      if (cached && Array.isArray(cached.providerResults)) {
        cached.providerResults.forEach((result) => {
          const old = cachedByProvider.get(result.id) || { id: result.id, articles: [] };
          cachedByProvider.set(result.id, { ...old, ...result, articles: old.articles });
        });
      }

      const mergedResults = results.map((result) => {
        const old = cachedByProvider.get(result.config.id);
        if (result.error && old && Array.isArray(old.articles) && old.articles.length) {
          return { ...result, articles: old.articles, reusedCache: true };
        }
        return result;
      });

      const articles = Utils.dedupe(mergedResults.flatMap((result) => result.articles || []));
      const providerResults = mergedResults.map((result) => ({
        id: result.config.id,
        name: result.config.name,
        type: result.config.type,
        description: result.config.description || '',
        status: result.error ? (result.reusedCache ? 'cached' : 'error') : 'online',
        articleCount: (result.articles || []).length,
        error: result.error ? String(result.error.message || result.error) : '',
        retrievedAt: new Date().toISOString(),
        retrievedVia: (result.articles || [])[0] ? (result.articles[0].retrievalMethod || 'direct') : '',
        reusedCache: Boolean(result.reusedCache)
      }));
      const successful = mergedResults.filter((result) => !result.error);
      const lastSuccessfulUpdate = successful.length
        ? new Date().toISOString()
        : (cached && cached.lastSuccessfulUpdate) || null;
      const fromCache = successful.length === 0 && Boolean(cached);

      if (successful.length) {
        this.storage.cacheSet(key, {
          query: clean,
          createdAt: new Date().toISOString(),
          lastSuccessfulUpdate,
          articles,
          providerResults
        });
        this.storage.setLastSuccessfulUpdate(lastSuccessfulUpdate);
      }

      this.emit(providerResults);
      return {
        articles,
        providers: providerResults,
        fromCache,
        stale: fromCache && Boolean(cached && !this.freshCache(cached)),
        lastSuccessfulUpdate,
        cacheKey: key
      };
    }

    static groupCoverage(articles) {
      const groups = [];
      const tokenSet = (title) => new Set(String(title || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((token) => token.length > 2));
      (articles || []).forEach((article) => {
        const title = String(article.title || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
        if (!title) return;
        const tokens = tokenSet(title);
        let group = groups.find((candidate) => {
          if (candidate.title === title) return true;
          if (tokens.size < 3 || candidate.tokens.size < 3) return false;
          const intersection = Array.from(tokens).filter((token) => candidate.tokens.has(token)).length;
          const union = new Set([...tokens, ...candidate.tokens]).size;
          return union > 0 && intersection / union >= 0.62;
        });
        if (!group) {
          group = { title, tokens, articles: [] };
          groups.push(group);
        }
        group.articles.push(article);
      });
      return groups.filter((group) => group.articles.length > 1).sort((a, b) => b.articles.length - a.articles.length);
    }
  }

  Orbit.NewsAggregator = NewsAggregator;
})();
