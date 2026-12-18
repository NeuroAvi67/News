(function () {
  'use strict';

  const Orbit = (window.Orbit = window.Orbit || {});
  const Utils = Orbit.Utils;

  const LEXICON = [
    { name: 'Artificial intelligence', type: 'Technology', aliases: ['artificial intelligence', 'ai'] },
    { name: 'Quantum computing', type: 'Technology', aliases: ['quantum computing', 'quantum computer'] },
    { name: 'Semiconductors', type: 'Industry', aliases: ['semiconductor', 'semiconductors', 'chip manufacturing'] },
    { name: 'Electric vehicles', type: 'Industry', aliases: ['electric vehicle', 'electric vehicles', 'ev market'] },
    { name: 'Startup funding', type: 'Business', aliases: ['startup funding', 'venture funding', 'funding round'] },
    { name: 'Cybersecurity', type: 'Technology', aliases: ['cybersecurity', 'cyber attack', 'data breach'] },
    { name: 'Cloud computing', type: 'Technology', aliases: ['cloud computing', 'cloud infrastructure'] },
    { name: 'Space exploration', type: 'Science', aliases: ['space exploration', 'moon mission', 'mars mission'] },
    { name: 'Renewable energy', type: 'Industry', aliases: ['renewable energy', 'solar power', 'wind power'] },
    { name: 'NVIDIA', type: 'Company', aliases: ['nvidia'] },
    { name: 'OpenAI', type: 'Company', aliases: ['openai', 'open ai'] },
    { name: 'Google', type: 'Company', aliases: ['google', 'alphabet'] },
    { name: 'Tesla', type: 'Company', aliases: ['tesla'] },
    { name: 'Microsoft', type: 'Company', aliases: ['microsoft'] },
    { name: 'Apple', type: 'Company', aliases: ['apple'] },
    { name: 'Amazon', type: 'Company', aliases: ['amazon', 'aws'] },
    { name: 'AMD', type: 'Company', aliases: ['amd'] },
    { name: 'Intel', type: 'Company', aliases: ['intel'] },
    { name: 'Reliance Industries', type: 'Company', aliases: ['reliance industries', 'reliance'] },
    { name: 'Tata Group', type: 'Company', aliases: ['tata group', 'tata'] }
  ];

  const STOPWORDS = new Set(('a an and are as at be been but by can could did do does for from had has have how if in into is it its may might more most no not of on or our over said say says should so than that the their them then there these they this to was we were what when where which while who will with would you your latest news new news report reports says said according company companies').split(/\s+/));

  class TrendAnalyzer {
    constructor() {
      this.lexicon = LEXICON;
    }

    escapeRegExp(value) {
      return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    extract(article) {
      const found = new Map();
      const text = `${article.title || ''} ${article.summary || ''} ${(article.tags || []).join(' ')}`;
      this.lexicon.forEach((entity) => {
        const matched = entity.aliases.some((alias) => new RegExp(`\\b${this.escapeRegExp(alias)}\\b`, 'i').test(text));
        if (matched) found.set(entity.name, { name: entity.name, type: entity.type });
      });

      // Capitalized multi-word phrases provide a local, heuristic entity
      // signal for companies and people not present in the small lexicon.
      const phrases = text.match(/\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,3}\b/g) || [];
      phrases.forEach((phrase) => {
        if (/^(Latest|Breaking|News|Global|Tech|Business|India|World|Local|Top|New)\b/.test(phrase)) return;
        const known = Array.from(found.values()).some((entity) => entity.name.toLowerCase() === phrase.toLowerCase());
        if (!known && phrase.split(/\s+/).length <= 4) found.set(phrase, { name: phrase, type: 'People / entities' });
      });

      const peoplePatterns = [
        /\b(?:CEO|CTO|CFO|founder|chairman|president|director)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})/g
      ];
      peoplePatterns.forEach((pattern) => {
        let match;
        while ((match = pattern.exec(text)) !== null) {
          found.set(match[1], { name: match[1], type: 'Person' });
        }
      });
      return Array.from(found.values());
    }

    topics(articles) {
      const counts = new Map();
      (articles || []).forEach((article) => {
        const words = String(article.title || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((word) => word.length > 3 && !STOPWORDS.has(word));
        const unique = new Set(words);
        unique.forEach((word) => counts.set(word, (counts.get(word) || 0) + 1));
        for (let index = 0; index < words.length - 1; index += 1) {
          const phrase = `${words[index]} ${words[index + 1]}`;
          counts.set(phrase, (counts.get(phrase) || 0) + 1);
        }
      });
      return Array.from(counts.entries()).map(([name, count]) => ({ name, type: 'Topic', count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, 8);
    }

    analyze(articles, period) {
      const days = period === '30d' ? 30 : 7;
      const now = Date.now();
      const currentStart = now - days * 86400000;
      const previousStart = now - days * 2 * 86400000;
      const entities = new Map();
      const topicEntities = new Map();
      const series = new Map();

      const bucket = (date) => {
        const value = Utils.toDate(date);
        if (!value) return null;
        if (value.getTime() >= currentStart) return 'current';
        if (value.getTime() >= previousStart) return 'previous';
        return null;
      };
      const dayKey = (date) => {
        const value = Utils.toDate(date);
        return value ? value.toISOString().slice(0, 10) : '';
      };

      (articles || []).forEach((article) => {
        const date = article.publishedAt || article.retrievedAt;
        const bucketName = bucket(date);
        const entitiesInArticle = this.extract(article);
        entitiesInArticle.forEach((entity) => {
          if (!entities.has(entity.name)) entities.set(entity.name, { ...entity, current: 0, previous: 0, articles: new Set() });
          const entry = entities.get(entity.name);
          if (bucketName) entry[bucketName] += 1;
          entry.articles.add(Utils.articleKey(article));
          if (!series.has(entity.name)) series.set(entity.name, Array(7).fill(0));
          const key = dayKey(date);
          const today = new Date().toISOString().slice(0, 10);
          const daysAgo = Math.round((new Date(today).getTime() - new Date(`${key}T00:00:00Z`).getTime()) / 86400000);
          if (daysAgo >= 0 && daysAgo < 7) series.get(entity.name)[6 - daysAgo] += 1;
        });
      });

      this.topics(articles).forEach((topic) => {
        // Topic counts are calculated over the supplied retrieval window. The
        // dashboard also exposes the selected period through entity counts.
        topicEntities.set(topic.name, { ...topic, current: topic.count, previous: 0 });
      });

      const finalize = (entry) => ({
        name: entry.name,
        type: entry.type,
        current: entry.current,
        previous: entry.previous,
        delta: entry.previous ? Math.round(((entry.current - entry.previous) / entry.previous) * 100) : (entry.current ? 100 : 0),
        isNew: !entry.previous && entry.current > 0,
        articleCount: entry.articles ? entry.articles.size : entry.current,
        series: series.get(entry.name) || Array(7).fill(0)
      });
      const entityList = Array.from(entities.values()).map(finalize).sort((a, b) => b.current - a.current || b.previous - a.previous || a.name.localeCompare(b.name));
      const topicList = Array.from(topicEntities.values()).map((entry) => ({ ...entry, delta: 0, isNew: false, series: Array(7).fill(0) })).slice(0, 6);
      return { entities: entityList, topics: topicList, period: `${days}d`, generatedAt: new Date().toISOString() };
    }
  }

  Orbit.TrendAnalyzer = TrendAnalyzer;
})();
