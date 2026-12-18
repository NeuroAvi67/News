(function () {
  'use strict';

  const Orbit = (window.Orbit = window.Orbit || {});
  const Utils = Orbit.Utils;

  class CompanyIntelligence {
    constructor() {
      this.engine = new Orbit.SearchEngine();
    }

    analyze(company, articles) {
      const name = String(company || '').trim();
      const all = Utils.dedupe(articles || []);
      const relevant = all.filter((article) => {
        if (!name) return false;
        if (this.engine.matches(article, name)) return true;
        const articleCompany = String(article.company || '').toLowerCase();
        return articleCompany.includes(name.toLowerCase()) || name.toLowerCase().includes(articleCompany);
      });
      const has = (article, pattern) => pattern.test(`${article.title || ''} ${article.summary || ''} ${(article.tags || []).join(' ')}`);
      const byDate = (a, b) => {
        const left = Utils.toDate(a.publishedAt || a.retrievedAt);
        const right = Utils.toDate(b.publishedAt || b.retrievedAt);
        return (right ? right.getTime() : 0) - (left ? left.getTime() : 0);
      };
      const latest = [...relevant].sort(byDate);
      const official = relevant.filter((article) => article.official);
      const products = relevant.filter((article) => has(article, /\b(product|products|launch|introduces|service|services|platform|chip|hardware|software)\b/i));
      const leadership = relevant.filter((article) => has(article, /\b(ceo|cto|cfo|founder|leadership|executive|board|chairman|president|appointed|appointment)\b/i));
      const financial = relevant.filter((article) => article.sourceType === 'sec' || has(article, /\b(revenue|profit|loss|earnings|financial|finance|funding|investment|merger|acquisition|shares|stock|dividend|sec|filing)\b/i));
      const competitors = relevant.filter((article) => has(article, /\b(competitor|competitors|competition|rival|rivals|market share)\b/i));
      const industry = relevant.filter((article) => has(article, /\b(industry|industries|market|markets|economy|economic|regulation|regulatory|supply chain|semiconductor|electric vehicle)\b/i));
      const technology = relevant.filter((article) => has(article, /\b(technology|technologies|ai|artificial intelligence|quantum|semiconductor|chip|software|innovation|research|product)\b/i));
      const sources = Utils.unique(relevant.map((article) => article.publisher).filter(Boolean));
      const latestPublication = latest.length ? (latest[0].publishedAt || latest[0].retrievedAt) : null;
      const lastRetrieved = relevant.length ? relevant.map((article) => article.retrievedAt).filter(Boolean).sort().pop() : null;

      return {
        company: name,
        relevant,
        latest,
        official,
        products,
        leadership,
        financial,
        competitors,
        industry,
        technology,
        timeline: [...relevant].sort((a, b) => {
          const left = Utils.toDate(a.publishedAt || a.retrievedAt);
          const right = Utils.toDate(b.publishedAt || b.retrievedAt);
          return (right ? right.getTime() : 0) - (left ? left.getTime() : 0);
        }),
        overview: {
          name,
          articleCount: relevant.length,
          officialCount: official.length,
          sourceCount: sources.length,
          sources,
          latestPublication,
          lastRetrieved,
          status: relevant.length ? 'source-limited' : 'no-results'
        }
      };
    }
  }

  Orbit.CompanyIntelligence = CompanyIntelligence;
})();
