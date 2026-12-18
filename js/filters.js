(function () {
  'use strict';

  const Orbit = (window.Orbit = window.Orbit || {});
  const Config = Orbit.Config;

  class FilterEngine {
    static defaults() {
      return { ...Config.FILTER_DEFAULTS };
    }

    static normalize(filters) {
      return { ...this.defaults(), ...(filters || {}) };
    }

    static apply(articles, filters) {
      const f = this.normalize(filters);
      const now = Date.now();
      const ranges = { hour: 3600000, '24h': 86400000, '7d': 7 * 86400000, '30d': 30 * 86400000 };
      let start = null;
      let end = null;
      if (ranges[f.timeRange]) start = now - ranges[f.timeRange];
      if (f.timeRange === 'custom') {
        if (f.startDate) {
          const date = new Date(`${f.startDate}T00:00:00`);
          if (!Number.isNaN(date.getTime())) start = date.getTime();
        }
        if (f.endDate) {
          const date = new Date(`${f.endDate}T23:59:59.999`);
          if (!Number.isNaN(date.getTime())) end = date.getTime();
        }
      }

      const includes = (actual, expected) => String(actual || '').toLowerCase() === String(expected || '').toLowerCase();
      const contains = (article, expected) => {
        const needle = String(expected || '').toLowerCase();
        return [article.title, article.summary, article.category, article.industry, article.company, ...(article.tags || [])]
          .filter(Boolean).join(' ').toLowerCase().includes(needle);
      };

      return (articles || []).filter((article) => {
        const published = Orbit.Utils.toDate(article.publishedAt || article.retrievedAt);
        const timestamp = published ? published.getTime() : (article.retrievedAt ? new Date(article.retrievedAt).getTime() : null);
        if (start != null && (timestamp == null || timestamp < start)) return false;
        if (end != null && (timestamp == null || timestamp > end)) return false;
        if (f.country !== 'all' && !includes(article.country || article.countryName, f.country) && !includes(article.countryName, f.country)) return false;
        if (f.publisher !== 'all' && !includes(article.publisher, f.publisher)) return false;
        if (f.language !== 'all' && !includes(article.language, f.language)) return false;
        if (f.category !== 'all' && !includes(article.category, f.category)) return false;
        if (f.industry !== 'all' && !contains(article, f.industry)) return false;
        if (f.company !== 'all' && !contains(article, f.company)) return false;
        return true;
      });
    }

    static options(articles, key) {
      const values = new Set();
      (articles || []).forEach((article) => {
        if (key === 'country') {
          if (article.countryName || article.country) values.add(article.countryName || article.country);
        } else if (key === 'publisher') {
          if (article.publisher) values.add(article.publisher);
        } else if (key === 'language') {
          if (article.language) values.add(article.language);
        } else if (key === 'category') {
          if (article.category) values.add(article.category);
        } else if (key === 'industry' || key === 'company') {
          if (article.industry) values.add(article.industry);
          if (article.company) values.add(article.company);
          (article.tags || []).forEach((tag) => values.add(tag));
        }
      });
      return Array.from(values).sort((a, b) => String(a).localeCompare(String(b)));
    }

    static activeCount(filters) {
      const f = this.normalize(filters);
      return Object.keys(Config.FILTER_DEFAULTS).filter((key) => {
        if (key === 'timeRange') return f[key] !== 'any';
        if (key === 'startDate' || key === 'endDate') return Boolean(f[key]);
        return f[key] !== 'all';
      }).length;
    }
  }

  Orbit.FilterEngine = FilterEngine;
})();
