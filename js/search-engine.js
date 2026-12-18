(function () {
  'use strict';

  const Orbit = (window.Orbit = window.Orbit || {});

  class SearchEngine {
    parse(query) {
      const raw = String(query || '').trim();
      const tokens = raw.match(/-?"[^"]*"|exclude:"[^"]*"|\S+/gi) || [];
      const terms = [];
      const phrases = [];
      const exclusions = [];

      tokens.forEach((token) => {
        let value = token;
        let excluded = false;
        if (value.startsWith('-')) {
          excluded = true;
          value = value.slice(1);
        } else if (/^exclude:/i.test(value)) {
          excluded = true;
          value = value.replace(/^exclude:/i, '');
        }
        if (value.startsWith('"') && value.endsWith('"')) {
          const phrase = value.slice(1, -1).trim();
          if (!phrase) return;
          if (excluded) exclusions.push(phrase.toLowerCase());
          else {
            phrases.push(phrase.toLowerCase());
            terms.push(phrase.toLowerCase());
          }
          return;
        }
        if (!value) return;
        if (excluded) exclusions.push(value.toLowerCase());
        else terms.push(value.toLowerCase());
      });

      return { raw, terms, phrases, exclusions, isEmpty: terms.length === 0 && exclusions.length === 0 };
    }

    buildGdeltQuery(query, options) {
      const parsed = this.parse(query);
      const opts = options || {};
      if (!parsed.raw) return 'technology OR business OR economy';
      const tokens = parsed.raw.match(/-?"[^"]*"|exclude:"[^"]*"|\S+/gi) || [];
      const positiveTokens = [];
      const negativeTokens = [];
      tokens.forEach((token) => {
        const excluded = token.startsWith('-') || /^exclude:/i.test(token);
        if (excluded) {
          let term = token.replace(/^-/, '').replace(/^exclude:/i, '');
          if (term.startsWith('"') && term.endsWith('"')) term = term.slice(1, -1);
          if (term) negativeTokens.push(`-${/\s/.test(term) ? `"${term}"` : term}`);
        } else positiveTokens.push(token);
      });
      // GDELT uses a minus sign for exclusion. If the user supplied only
      // exclusions, a broad news term keeps the request valid; local matching
      // still applies the exclusion to every returned record.
      let positive = positiveTokens.join(' ') || 'news';
      positive += negativeTokens.length ? ` ${negativeTokens.join(' ')}` : '';
      const languages = { en: 'english', eng: 'english', hi: 'hindi', hin: 'hindi', es: 'spanish', spa: 'spanish', fr: 'french', fre: 'french', de: 'german', ger: 'german' };
      if (opts.language && opts.language !== 'all' && opts.language !== 'any') positive += ` sourcelang:${languages[opts.language] || opts.language}`;
      if (opts.country && opts.country !== 'all') positive += ` sourcecountry:${String(opts.country).toLowerCase()}`;
      return positive.trim() || 'technology OR business OR economy';
    }

    matches(article, query) {
      const parsed = this.parse(query);
      if (parsed.isEmpty) return true;
      const haystack = [
        article && article.title, article && article.summary, article && article.publisher,
        article && article.category, article && article.industry,
        ...(article && article.tags ? article.tags : [])
      ].filter(Boolean).join(' ').toLowerCase();
      const normalized = haystack.replace(/[’']/g, '');
      const everyTerm = parsed.terms.every((term) => normalized.includes(term.replace(/[’']/g, '')));
      const noExclusions = parsed.exclusions.every((term) => !normalized.includes(term.replace(/[’']/g, '')));
      return everyTerm && noExclusions;
    }

    relevance(article, query) {
      const parsed = this.parse(query);
      if (parsed.isEmpty) return 0;
      const title = String((article && article.title) || '').toLowerCase();
      const all = `${title} ${String((article && article.summary) || '').toLowerCase()}`;
      let score = 0;
      parsed.terms.forEach((term) => {
        if (title.includes(term)) score += 5;
        else if (all.includes(term)) score += 2;
      });
      parsed.phrases.forEach((phrase) => { if (title.includes(phrase)) score += 4; });
      if (article && article.official) score += 1;
      return score;
    }

    suggest(query, recentSearches) {
      const clean = String(query || '').trim();
      const recent = (recentSearches || []).filter((item) => !clean || item.toLowerCase().includes(clean.toLowerCase())).slice(0, 5);
      if (!clean) return recent;
      const suggestions = [
        `${clean} latest news`,
        `${clean} company research`,
        `${clean} funding`,
        `${clean} technology`
      ];
      return [...recent, ...suggestions.filter((item) => item.toLowerCase() !== clean.toLowerCase())].slice(0, 8);
    }
  }

  Orbit.SearchEngine = SearchEngine;
})();
