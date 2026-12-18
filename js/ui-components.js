(function () {
  'use strict';

  const Orbit = (window.Orbit = window.Orbit || {});
  const Utils = Orbit.Utils;
  const esc = Utils.escapeHtml;

  const paths = {
    dashboard: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5 5-2Z"/>',
    building: '<path d="M4 21V5l8-3 8 3v16M8 7h2m4 0h2M8 11h2m4 0h2M8 15h2m4 0h2M9 21v-3h6v3"/>',
    trend: '<path d="M3 17l5-5 4 4 8-9"/><path d="M15 7h5v5"/>',
    bookmark: '<path d="M6 3h12v18l-6-4-6 4V3Z"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14-4L3 10m0-5v5h5M4 13a8 8 0 0 0 14 4l3-3m0 5v-5h-5"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M20 15.5A8.5 8.5 0 0 1 8.5 4 8.5 8.5 0 1 0 20 15.5Z"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    filter: '<path d="M4 5h16l-6 7v6l-4 2v-8L4 5Z"/>',
    arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 13v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h6"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/>',
    shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6l-8-3Z"/><path d="m8 12 3 3 5-6"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    alert: '<path d="M12 3 2 21h20L12 3Z"/><path d="M12 9v5m0 3v.1"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3m3 0-1 14H7L6 7m4 4v6m4-6v6"/>',
    chevron: '<path d="m9 6 6 6-6 6"/>',
    share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 10.5 6.8-4M8.6 13.5l6.8 4"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.1.1l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1M14 11a5 5 0 0 0-7.1-.1l-2 2A5 5 0 0 0 12 20l1.1-1.1"/>',
    eye: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/>',
    database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
    spark: '<path d="m12 3 1.5 5.5L19 10l-5.5 1.5L12 17l-1.5-5.5L5 10l5.5-1.5L12 3Z"/><path d="m19 16 .7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7L19 16Z"/>',
    file: '<path d="M6 3h8l4 4v14H6V3Z"/><path d="M14 3v5h5M9 13h6m-6 4h6"/>',
    users: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v2M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 4v2"/>'
  };

  function icon(name, className) {
    return `<svg class="icon ${esc(className || '')}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.globe}</svg>`;
  }

  function badge(text, kind) {
    return `<span class="badge ${kind ? `badge--${esc(kind)}` : ''}">${esc(text)}</span>`;
  }

  function articleCard(article, options) {
    const opts = options || {};
    const url = Utils.safeUrl(article.url);
    const image = Utils.safeImageUrl(article.image);
    const id = esc(article.id);
    const official = article.official;
    const groupCount = opts.groupCount || 0;
    const tags = (article.tags || []).filter((tag) => tag && tag !== article.category).slice(0, 3);
    return `<article class="news-card ${opts.compact ? 'news-card--compact' : ''}" data-article-id="${id}">
      <div class="news-card__topline">
        <div class="card-badges">${badge(article.category || 'General', 'category')}${badge(official ? 'Official source' : 'Independent', official ? 'official' : 'independent')}</div>
        <button class="icon-button bookmark-button ${opts.bookmarked ? 'is-bookmarked' : ''}" data-action="bookmark" data-id="${id}" aria-label="${opts.bookmarked ? 'Remove bookmark' : 'Bookmark article'}" title="${opts.bookmarked ? 'Remove bookmark' : 'Bookmark article'}">${icon('bookmark')}</button>
      </div>
      <div class="news-card__body ${image ? 'has-image' : ''}">
        <div class="news-card__copy">
          <button class="headline-button" data-action="open-article" data-id="${id}">${esc(article.title || 'Untitled source item')}</button>
          ${article.summary ? `<p class="news-card__summary">${esc(Utils.truncate(Utils.plainText(article.summary), 220))}</p>` : ''}
          <div class="tag-row">${tags.map((tag) => `<span class="topic-tag">${esc(tag)}</span>`).join('')}</div>
        </div>
        ${image ? `<a class="news-card__image" href="${esc(url)}" target="_blank" rel="noopener noreferrer" tabindex="-1" aria-hidden="true"><img src="${esc(image)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"/></a>` : ''}
      </div>
      <div class="news-card__meta">
        <div class="publisher-line"><span class="publisher-dot"></span><span>${esc(article.publisher || 'Unknown publisher')}</span><span class="meta-separator">·</span><time datetime="${esc(article.publishedAt || '')}">${esc(Utils.formatDate(article.publishedAt))}</time>${article.publishedAt ? `<span class="meta-separator">·</span><span>${esc(Utils.formatTime(article.publishedAt))}</span>` : ''}</div>
        <div class="card-actions">
          ${groupCount > 1 ? `<button class="text-button compare-button" data-action="compare-coverage" data-id="${id}">${icon('layers')} ${groupCount} reports</button>` : ''}
          <button class="text-button" data-action="share" data-id="${id}">${icon('share')} Share</button>
          ${url ? `<a class="text-button original-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Original ${icon('external')}</a>` : ''}
        </div>
      </div>
      <div class="news-card__source">${icon(official ? 'shield' : 'globe')} ${esc(Utils.sourceTypeLabel(article))}<span>·</span>${esc(article.sourceAttribution || article.sourceName || '')}</div>
    </article>`;
  }

  function emptyState(title, message, action) {
    return `<div class="empty-state"><div class="empty-state__icon">${icon('search')}</div><h3>${esc(title)}</h3><p>${esc(message)}</p>${action || ''}</div>`;
  }

  function statCard(label, value, detail, iconName, tone) {
    return `<div class="stat-card ${tone ? `stat-card--${esc(tone)}` : ''}"><div class="stat-card__top"><span>${esc(label)}</span><span class="stat-icon">${icon(iconName || 'globe')}</span></div><strong>${esc(value)}</strong><small>${esc(detail || '')}</small></div>`;
  }

  function sectionHeading(eyebrow, title, description, action) {
    return `<div class="section-heading"><div><div class="eyebrow">${esc(eyebrow)}</div><h2>${esc(title)}</h2>${description ? `<p>${esc(description)}</p>` : ''}</div>${action || ''}</div>`;
  }

  Orbit.UI = { icon, badge, articleCard, emptyState, statCard, sectionHeading };
})();
