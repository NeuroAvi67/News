(function () {
  'use strict';

  const Orbit = (window.Orbit = window.Orbit || {});

  // Feeds are deliberately independent adapter configurations. A feed can fail
  // without affecting any other provider. Relay fallback is disabled by default
  // and is only used if explicitly enabled after a browser blocks a direct feed
  // because of CORS; the article always retains the original publisher and URL.
  const feeds = [
    {
      id: 'rss-techcrunch', name: 'TechCrunch', type: 'rss',
      url: 'https://techcrunch.com/feed/', category: 'Technology',
      country: 'US', countryName: 'United States', language: 'en', official: false,
      description: 'Technology, startups and product coverage'
    },
    {
      id: 'rss-the-verge', name: 'The Verge', type: 'rss',
      url: 'https://www.theverge.com/rss/index.xml', category: 'Technology',
      country: 'US', countryName: 'United States', language: 'en', official: false,
      description: 'Technology and science reporting'
    },
    {
      id: 'rss-ars', name: 'Ars Technica', type: 'rss',
      url: 'https://feeds.arstechnica.com/arstechnica/index', category: 'Technology',
      country: 'US', countryName: 'United States', language: 'en', official: false,
      description: 'Technology policy and engineering'
    },
    {
      id: 'rss-cnbc', name: 'CNBC', type: 'rss',
      url: 'https://www.cnbc.com/id/100003114/device_id/rss/rss.html', category: 'Business',
      country: 'US', countryName: 'United States', language: 'en', official: false,
      description: 'Business and markets headlines'
    },
    {
      id: 'rss-bbc-world', name: 'BBC World', type: 'rss',
      url: 'https://feeds.bbci.co.uk/world/rss.xml', category: 'World',
      country: 'GB', countryName: 'United Kingdom', language: 'en', official: false,
      description: 'International news'
    },
    {
      id: 'rss-bbc-india', name: 'BBC India', type: 'rss',
      url: 'https://feeds.bbci.co.uk/news/world/asia/india/rss.xml', category: 'India',
      country: 'IN', countryName: 'India', language: 'en', official: false,
      description: 'Indian news and business'
    },
    {
      id: 'rss-business-standard', name: 'Business Standard', type: 'rss',
      url: 'https://www.business-standard.com/rss/industry-217.rss', category: 'India',
      country: 'IN', countryName: 'India', language: 'en', official: false,
      description: 'Indian business and industry'
    },
    {
      id: 'rss-aljazeera', name: 'Al Jazeera', type: 'rss',
      url: 'https://www.aljazeera.com/xml/rss/all.xml', category: 'World',
      country: 'QA', countryName: 'Qatar', language: 'en', official: false,
      description: 'International affairs'
    },
    {
      id: 'rss-sciencedaily', name: 'ScienceDaily', type: 'rss',
      url: 'https://www.sciencedaily.com/rss/top/science.xml', category: 'Science',
      country: 'US', countryName: 'United States', language: 'en', official: false,
      description: 'Science and research reporting'
    },
    {
      id: 'rss-startups', name: 'TechCrunch Startups', type: 'rss',
      url: 'https://techcrunch.com/category/startups/feed/', category: 'Business',
      country: 'US', countryName: 'United States', language: 'en', official: false,
      description: 'Startup funding and company coverage'
    }
  ];

  // These are official feeds, not a closed company search list. Universal
  // search remains query-driven; company mode additionally tries these feeds
  // and SEC EDGAR when a matching company is found.
  const companyFeeds = {
    apple: [
      { id: 'company-apple-newsroom', name: 'Apple Newsroom', url: 'https://www.apple.com/newsroom/rss-feed.rss', category: 'Official announcements' }
    ],
    google: [
      { id: 'company-google-blog', name: 'Google Blog', url: 'https://blog.google/feed/', category: 'Official announcements' }
    ],
    microsoft: [
      { id: 'company-microsoft-blog', name: 'Microsoft Blog', url: 'https://blogs.microsoft.com/feed/', category: 'Official announcements' }
    ],
    nvidia: [
      { id: 'company-nvidia-newsroom', name: 'NVIDIA Newsroom', url: 'https://nvidianews.nvidia.com/releases.xml', category: 'Official announcements' }
    ]
  };

  Orbit.Config = {
    APP_NAME: 'ORBIT INTELLIGENCE',
    STORAGE_KEY: 'orbit.intelligence.v1',
    CACHE_KEY: 'orbit.intelligence.cache.v1',
    CACHE_TTL_MS: 10 * 60 * 1000,
    DEFAULT_REFRESH_MINUTES: 10,
    FEEDS: feeds,
    COMPANY_FEEDS: companyFeeds,
    GDELT_ENDPOINT: 'https://api.gdeltproject.org/api/v2/doc/doc',
    SEC_TICKERS_URL: 'https://www.sec.gov/files/company_tickers.json',
    SEC_SUBMISSIONS_URL: 'https://data.sec.gov/submissions/',
    // Disabled by default for a direct-browser, no-backend deployment.
    // Enable only if you explicitly accept the external public relay fallback.
    ALLOW_PUBLIC_RELAY: false,
    RELAY_ENDPOINT: 'https://api.allorigins.win/raw?url=',
    CATEGORIES: ['General', 'Technology', 'Business', 'Science', 'India', 'World', 'Official announcements'],
    FILTER_DEFAULTS: {
      timeRange: 'any', startDate: '', endDate: '', country: 'all', publisher: 'all',
      language: 'all', industry: 'all', category: 'all', company: 'all'
    }
  };
})();
