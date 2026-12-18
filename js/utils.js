(function () {
  'use strict';

  const Orbit = (window.Orbit = window.Orbit || {});

  const Utils = {
    escapeHtml(value) {
      return String(value == null ? '' : value).replace(/[&<>"']/g, (character) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
      }[character]));
    },

    safeUrl(value, base) {
      if (!value) return '';
      try {
        const fallbackBase = typeof window !== 'undefined' && window.location
          ? window.location.href
          : 'https://orbit.local/';
        const url = new URL(String(value), base || fallbackBase);
        if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
        if (url.username || url.password) return '';
        return url.href;
      } catch (error) {
        return '';
      }
    },

    safeImageUrl(value, base) {
      const url = this.safeUrl(value, base);
      if (!url) return '';
      try {
        const parsed = new URL(url);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return parsed.href;
      } catch (error) {
        return '';
      }
      return '';
    },

    toDate(value) {
      if (!value) return null;
      if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
      const date = new Date(value);
      return Number.isNaN(date.getTime()) ? null : date;
    },

    formatDate(value, options) {
      const date = this.toDate(value);
      if (!date) return 'Date unavailable';
      try {
        return new Intl.DateTimeFormat('en', options || {
          month: 'short', day: 'numeric', year: 'numeric'
        }).format(date);
      } catch (error) {
        return date.toISOString().slice(0, 10);
      }
    },

    formatDateTime(value) {
      return this.formatDate(value, {
        month: 'short', day: 'numeric', year: 'numeric',
        hour: 'numeric', minute: '2-digit'
      });
    },

    formatTime(value) {
      const date = this.toDate(value);
      if (!date) return '';
      try {
        return new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' }).format(date);
      } catch (error) {
        return '';
      }
    },

    relativeTime(value) {
      const date = this.toDate(value);
      if (!date) return 'unknown time';
      const seconds = Math.round((date.getTime() - Date.now()) / 1000);
      const formatter = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
      const ranges = [
        ['year', 31536000], ['month', 2592000], ['week', 604800],
        ['day', 86400], ['hour', 3600], ['minute', 60]
      ];
      for (const [unit, unitSeconds] of ranges) {
        if (Math.abs(seconds) >= unitSeconds) {
          return formatter.format(Math.round(seconds / unitSeconds), unit);
        }
      }
      return formatter.format(seconds, 'second');
    },

    hash(value) {
      let hash = 2166136261;
      const text = String(value || '');
      for (let index = 0; index < text.length; index += 1) {
        hash ^= text.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
      }
      return (hash >>> 0).toString(36);
    },

    normalizeUrl(value) {
      const safe = this.safeUrl(value);
      if (!safe) return String(value || '').trim().toLowerCase();
      try {
        const url = new URL(safe);
        url.hash = '';
        const tracking = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'fbclid', 'gclid', 'mc_cid', 'mc_eid'];
        tracking.forEach((key) => url.searchParams.delete(key));
        url.hostname = url.hostname.toLowerCase();
        url.pathname = url.pathname.replace(/\/+$/, '') || '/';
        return url.href;
      } catch (error) {
        return safe.toLowerCase();
      }
    },

    articleKey(article) {
      if (!article) return '';
      if (article.url) return `url:${this.normalizeUrl(article.url)}`;
      return `title:${String(article.title || '').toLowerCase().replace(/\s+/g, ' ').trim()}|${String(article.publisher || '').toLowerCase()}`;
    },

    dedupe(articles) {
      const positions = new Map();
      const result = [];
      (articles || []).forEach((article) => {
        if (!article) return;
        const key = this.articleKey(article);
        if (!key) return;
        if (!positions.has(key)) {
          positions.set(key, result.length);
          result.push(article);
          return;
        }
        const position = positions.get(key);
        const existing = result[position];
        // If syndication supplies the same URL as an official record, retain
        // the official classification rather than letting an aggregator hide it.
        if (article.official && !existing.official) result[position] = article;
        else if (article.official === existing.official) {
          result[position] = {
            ...existing,
            ...article,
            tags: this.unique([...(existing.tags || []), ...(article.tags || [])])
          };
        }
      });
      return result;
    },

    plainText(value) {
      const text = String(value || '');
      if (typeof DOMParser === 'undefined') return text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      try {
        const documentNode = new DOMParser().parseFromString(text, 'text/html');
        return (documentNode.body.textContent || '').replace(/\s+/g, ' ').trim();
      } catch (error) {
        return text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      }
    },

    truncate(value, length) {
      const text = String(value || '');
      const max = length || 240;
      if (text.length <= max) return text;
      return `${text.slice(0, max - 1).trimEnd()}…`;
    },

    debounce(callback, wait) {
      let timer = null;
      return function debounced(...args) {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => callback.apply(this, args), wait);
      };
    },

    unique(values) {
      return Array.from(new Set((values || []).filter(Boolean)));
    },

    categoryForText(value) {
      const text = String(value || '').toLowerCase();
      const rules = [
        ['Technology', /\b(technology|tech|software|artificial intelligence|ai|semiconductor|chip|quantum|cyber|startup|product|computer|robot)\b/],
        ['Business', /\b(business|company|corporate|market| markets|economy|economic|funding|investment|merger|acquisition|revenue|profit|stock|shares|bank|finance|financial)\b/],
        ['Science', /\b(science|research|study|clinical|space|nasa|health|medical|physics|biology|climate)\b/],
        ['India', /\b(india|indian|mumbai|delhi|bangalore|bengaluru|reliance|tata|adani|sensex|nifty)\b/],
        ['World', /\b(world|global|international|europe|asia|africa|americas|united nations|g7|g20)\b/]
      ];
      const match = rules.find(([, pattern]) => pattern.test(text));
      return match ? match[0] : 'General';
    },

    verificationLabel(article) {
      if (!article) return 'Unavailable';
      if (article.official) return 'Confirmed official announcement';
      const text = `${article.title || ''} ${article.summary || ''}`.toLowerCase();
      if (/\b(alleged|allegation|accused|denies|denial|claim(?:ed|s)?|report says|unverified)\b/.test(text)) {
        return 'Unverified claim reported — verify at source';
      }
      if (/\b(analysis|opinion|editorial|commentary|should|could|may)\b/.test(text)) {
        return 'Analysis / opinion — review original source';
      }
      return 'Reported development — not independently verified';
    },

    sourceTypeLabel(article) {
      if (!article) return 'Unknown';
      const labels = {
        gdelt: 'GDELT DOC 2.0 aggregation',
        rss: 'RSS / Atom feed',
        sec: 'SEC EDGAR filing',
        company_rss: 'Official company feed'
      };
      return labels[article.sourceType] || article.sourceType || 'Public source';
    }
  };

  Orbit.Utils = Utils;
})();
