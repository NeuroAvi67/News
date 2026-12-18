(function () {
  'use strict';

  const Orbit = (window.Orbit = window.Orbit || {});
  const Config = Orbit.Config;
  const Utils = Orbit.Utils;

  async function fetchWithTimeout(url, options, timeout) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout || 9000);
    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: { Accept: '*/*', ...(options && options.headers ? options.headers : {}) },
        signal: controller.signal,
        mode: 'cors',
        credentials: 'omit',
        cache: 'no-store'
      });
      if (!response.ok) throw new Error(`Source returned HTTP ${response.status}.`);
      return response;
    } finally {
      clearTimeout(timer);
    }
  }

  function gdeltDate(date) {
    if (!date) return '';
    const value = new Date(date);
    if (Number.isNaN(value.getTime())) return '';
    return value.toISOString().replace(/[-:]/g, '').replace('T', '').replace(/\.\d{3}Z$/, '');
  }

  function parseGdeltDate(value) {
    if (!value) return null;
    const text = String(value);
    if (/^\d{14}$/.test(text)) {
      const iso = `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}T${text.slice(8, 10)}:${text.slice(10, 12)}:${text.slice(12, 14)}Z`;
      return Utils.toDate(iso);
    }
    if (/^\d{8}$/.test(text)) {
      const iso = `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}T00:00:00Z`;
      return Utils.toDate(iso);
    }
    return Utils.toDate(text);
  }

  function languageCode(value) {
    const codes = { eng: 'en', hin: 'hi', spa: 'es', fre: 'fr', ger: 'de', ita: 'it', por: 'pt', rus: 'ru', chi: 'zh', zho: 'zh' };
    const code = String(value || '').toLowerCase();
    return codes[code] || value || 'en';
  }

  function dateRangeParams(options) {
    const params = {};
    const opts = options || {};
    const range = opts.timeRange || (opts.filters && opts.filters.timeRange) || 'any';
    const durations = { hour: 3600000, '24h': 86400000, '7d': 604800000, '30d': 2592000000 };
    let start = null;
    let end = null;
    if (durations[range]) start = Date.now() - durations[range];
    if (range === 'custom') {
      const filters = opts.filters || opts;
      if (filters.startDate) start = new Date(`${filters.startDate}T00:00:00`).getTime();
      if (filters.endDate) end = new Date(`${filters.endDate}T23:59:59.999`).getTime();
    }
    if (start && !Number.isNaN(start)) params.startdatetime = gdeltDate(start);
    if (end && !Number.isNaN(end)) params.enddatetime = gdeltDate(end);
    return params;
  }

  function baseArticle(raw, config) {
    const retrievedAt = new Date().toISOString();
    const publisher = raw.publisher || config.name || 'Unknown publisher';
    const publisherUrl = raw.publisherUrl || (config.url ? Utils.safeUrl(config.url) : '');
    return {
      id: `article-${Utils.hash(raw.url || `${publisher}-${raw.title}`)}`,
      title: raw.title,
      url: raw.url,
      publisher,
      publisherUrl,
      publishedAt: raw.publishedAt || null,
      indexedAt: raw.indexedAt || null,
      retrievedAt,
      sourceType: config.sourceType || config.type || 'rss',
      sourceName: config.sourceName || config.name || 'Public source',
      providerId: config.providerId || config.id,
      official: Boolean(config.official),
      category: raw.category || config.category || 'General',
      industry: raw.industry || config.category || '',
      company: raw.company || config.company || '',
      tags: Utils.unique(raw.tags || []),
      language: raw.language || config.language || 'en',
      country: raw.country || config.country || '',
      countryName: raw.countryName || config.countryName || '',
      summary: raw.summary || '',
      image: raw.image || '',
      author: raw.author || '',
      retrievalMethod: config.retrievalMethod || 'direct',
      sourceAttribution: `${config.name || publisher} · ${config.retrievalMethod === 'relay' ? 'public CORS relay' : 'direct source'}`
    };
  }

  class GdeltProvider {
    static lastRequestAt = 0;

    constructor(config) {
      this.config = config || { id: 'gdelt', name: 'GDELT DOC 2.0', type: 'gdelt' };
    }

    async fetch(query, options) {
      const opts = options || {};
      const wait = Math.max(0, 5000 - (Date.now() - GdeltProvider.lastRequestAt));
      if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
      GdeltProvider.lastRequestAt = Date.now();
      const engine = new Orbit.SearchEngine();
      const params = new URLSearchParams({
        query: engine.buildGdeltQuery(query, opts),
        mode: 'ArtList',
        maxrecords: String(opts.maxrecords || (query ? 100 : 60)),
        format: 'json',
        sort: query ? 'HybridRel' : 'DateDesc',
        ...dateRangeParams(opts)
      });
      const response = await fetchWithTimeout(`${Config.GDELT_ENDPOINT}?${params.toString()}`, { headers: { Accept: 'application/json' } }, opts.timeout || 12000);
      const payload = await response.text();
      let data;
      try { data = JSON.parse(payload); }
      catch (error) { throw new Error('GDELT returned a non-JSON response (it may be rate-limited or unavailable).'); }
      if (!data || !Array.isArray(data.articles)) throw new Error('GDELT returned an unexpected response.');
      const retrievedAt = new Date().toISOString();
      return data.articles.map((raw) => {
        const url = Utils.safeUrl(raw.url || raw.url_mobile);
        const title = Utils.plainText(raw.title || '');
        if (!url || !title) return null;
        const published = parseGdeltDate(raw.seendatepublication);
        const indexed = parseGdeltDate(raw.seendate);
        const queryTags = engine.parse(query).terms.slice(0, 4);
        const themes = String(raw.themes || '').split(/[;|]/).map((item) => item.trim()).filter(Boolean).slice(0, 5);
        const topics = String(raw.topics || '').split(/[;|]/).map((item) => item.trim()).filter(Boolean).slice(0, 5);
        const category = Utils.categoryForText(`${title} ${themes.join(' ')} ${topics.join(' ')}`);
        const article = baseArticle({
          title,
          url,
          publisher: raw.domain || 'GDELT index',
          publisherUrl: raw.domain ? Utils.safeUrl(`https://${raw.domain}`) : '',
          publishedAt: published ? published.toISOString() : null,
          indexedAt: indexed ? indexed.toISOString() : null,
          category,
          industry: category === 'General' ? '' : category,
          company: opts.companyMode ? query : '',
          tags: Utils.unique([...queryTags, ...topics, ...themes].slice(0, 10)),
          language: languageCode(raw.language),
          country: raw.sourcecountry || '',
          countryName: raw.sourcecountryname || '',
          summary: Utils.plainText(raw.socialimage_caption || '').slice(0, 300),
          image: Utils.safeImageUrl(raw.socialimage)
        }, {
          ...this.config,
          sourceType: 'gdelt',
          sourceName: 'GDELT DOC 2.0',
          official: false,
          retrievalMethod: 'direct'
        });
        article.retrievedAt = retrievedAt;
        return article;
      }).filter(Boolean).filter((article) => engine.matches(article, query));
    }
  }

  class RssFeedProvider {
    constructor(feed) {
      this.feed = feed;
    }

    async load(url, method) {
      const response = await fetchWithTimeout(url, { headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*' } }, this.feed.timeout || 9000);
      const xml = await response.text();
      const parser = new Orbit.RssParser();
      return { items: parser.parse(xml, this.feed.url), method };
    }

    async fetch(query, options) {
      let loaded;
      let directError;
      try {
        loaded = await this.load(this.feed.url, 'direct');
      } catch (error) {
        directError = error;
        if (!Config.ALLOW_PUBLIC_RELAY) throw error;
        const relayUrl = `${Config.RELAY_ENDPOINT}${encodeURIComponent(this.feed.url)}`;
        try {
          loaded = await this.load(relayUrl, 'relay');
        } catch (relayError) {
          throw new Error(`${error.message} Relay fallback also failed: ${relayError.message}`);
        }
      }
      const engine = new Orbit.SearchEngine();
      // An official company feed is already scoped to that company. Other
      // feeds are filtered locally so a universal query never returns unrelated
      // headlines just because a feed is available.
      const shouldFilter = query && !this.feed.official;
      return loaded.items.filter((item) => !shouldFilter || engine.matches(item, query)).map((item) => baseArticle({
        title: item.title,
        url: item.url,
        publisher: this.feed.name,
        publisherUrl: Utils.safeUrl(this.feed.url),
        publishedAt: item.publishedAt,
        category: this.feed.category || 'General',
        industry: this.feed.category || '',
        company: this.feed.official ? (options && options.company ? options.company : this.feed.name) : '',
        tags: Utils.unique([this.feed.category, ...(item.categories || []), ...(query ? engine.parse(query).terms.slice(0, 3) : [])]),
        language: this.feed.language || 'en',
        country: this.feed.country || '',
        countryName: this.feed.countryName || '',
        summary: item.summary,
        image: item.image,
        author: item.author
      }, {
        ...this.feed,
        providerId: this.feed.id,
        sourceType: this.feed.official ? 'company_rss' : 'rss',
        sourceName: this.feed.name,
        official: Boolean(this.feed.official),
        retrievalMethod: loaded.method
      }));
    }
  }

  class CompanyNewsroomProvider extends RssFeedProvider {
    constructor(feed, company) {
      super({ ...feed, official: true, company, sourceType: 'company_rss' });
      this.company = company;
    }

    async fetch(query, options) {
      return super.fetch('', { ...(options || {}), company: this.company });
    }
  }

  class SecEdgarProvider {
    static tickerCache = null;

    constructor(config) {
      this.config = config || { id: 'sec-edgar', name: 'SEC EDGAR', type: 'sec' };
    }

    async fetch(query, options) {
      const clean = String(query || '').trim();
      if (!clean) return [];
      let companies;
      if (SecEdgarProvider.tickerCache && Date.now() - SecEdgarProvider.tickerCache.at < 86400000) {
        companies = SecEdgarProvider.tickerCache.companies;
      } else {
        const tickerResponse = await fetchWithTimeout(Config.SEC_TICKERS_URL, { headers: { Accept: 'application/json' } }, 10000);
        const tickerData = await tickerResponse.json();
        companies = Object.values(tickerData || {});
        SecEdgarProvider.tickerCache = { at: Date.now(), companies };
      }
      const needle = clean.toLowerCase();
      const match = companies.find((company) => String(company.title || '').toLowerCase() === needle)
        || companies.find((company) => String(company.ticker || '').toLowerCase() === needle)
        || (needle.length >= 3 ? companies.find((company) => String(company.title || '').toLowerCase().includes(needle)) : null);
      if (!match) return [];
      const cik = String(match.cik_str).padStart(10, '0');
      const submissionsResponse = await fetchWithTimeout(`${Config.SEC_SUBMISSIONS_URL}${cik}.json`, { headers: { Accept: 'application/json' } }, 10000);
      const submissions = await submissionsResponse.json();
      const recent = submissions && submissions.filings && submissions.filings.recent;
      if (!recent || !Array.isArray(recent.form)) return [];
      const count = Math.min(12, recent.form.length);
      const retrievedAt = new Date().toISOString();
      const articles = [];
      for (let index = 0; index < count; index += 1) {
        const form = recent.form[index];
        const accession = recent.accessionNumber && recent.accessionNumber[index];
        const document = recent.primaryDocument && recent.primaryDocument[index];
        if (!form || !accession || !document) continue;
        const url = Utils.safeUrl(`https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${String(accession).replace(/-/g, '')}/${document}`);
        if (!url) continue;
        const description = recent.primaryDocDescription && recent.primaryDocDescription[index];
        const filingDate = recent.filingDate && recent.filingDate[index];
        const title = `${match.title} — Form ${form}${description ? ` · ${description}` : ''}`;
        const article = baseArticle({
          title,
          url,
          publisher: 'U.S. Securities and Exchange Commission',
          publisherUrl: 'https://www.sec.gov/edgar/search/',
          publishedAt: filingDate ? new Date(`${filingDate}T00:00:00Z`).toISOString() : null,
          category: 'Financial developments',
          industry: 'Financial regulation',
          company: match.title,
          tags: ['SEC EDGAR', 'Financial developments', match.title, match.ticker].filter(Boolean),
          language: 'en',
          country: 'US',
          countryName: 'United States',
          summary: `Official ${form} filing retrieved from SEC EDGAR. Open the filing for the complete regulatory document.`,
          image: ''
        }, {
          ...this.config,
          sourceType: 'sec',
          sourceName: 'SEC EDGAR',
          official: true,
          retrievalMethod: 'direct'
        });
        article.retrievedAt = retrievedAt;
        articles.push(article);
      }
      return articles;
    }
  }

  function createProvider(config, query, options) {
    if (config.type === 'gdelt') return new GdeltProvider(config);
    if (config.type === 'sec') return new SecEdgarProvider(config);
    if (config.type === 'company_rss') return new CompanyNewsroomProvider(config, (options && options.company) || query);
    return new RssFeedProvider(config);
  }

  Orbit.Providers = {
    GdeltProvider,
    RssFeedProvider,
    CompanyNewsroomProvider,
    SecEdgarProvider,
    createProvider,
    fetchWithTimeout,
    parseGdeltDate,
    dateRangeParams
  };
})();
