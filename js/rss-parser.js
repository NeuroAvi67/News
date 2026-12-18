(function () {
  'use strict';

  const Orbit = (window.Orbit = window.Orbit || {});
  const Utils = Orbit.Utils;

  class RssParser {
    parse(xml, feedUrl) {
      if (typeof DOMParser === 'undefined') throw new Error('This browser does not support XML parsing.');
      const documentNode = new DOMParser().parseFromString(String(xml || ''), 'application/xml');
      const parserErrors = documentNode.getElementsByTagName('parsererror');
      if (parserErrors.length) throw new Error('The feed returned malformed XML.');
      const root = documentNode.documentElement;
      if (!root) throw new Error('The feed is empty.');

      const localName = (node) => String(node.localName || node.nodeName || '').split(':').pop().toLowerCase();
      const children = (node) => Array.from(node.childNodes || []).filter((child) => child.nodeType === 1);
      const child = (node, names) => children(node).find((item) => names.includes(localName(item)));
      const childrenNamed = (node, names) => children(node).filter((item) => names.includes(localName(item)));
      const text = (node) => node ? String(node.textContent || '').trim() : '';
      const childText = (node, names) => text(child(node, names));
      const attr = (node, name) => node && node.getAttribute ? (node.getAttribute(name) || '') : '';
      const resolve = (value) => Utils.safeUrl(value, feedUrl);
      const parseDate = (value) => {
        const date = Utils.toDate(value);
        return date ? date.toISOString() : null;
      };

      const isAtom = localName(root) === 'feed';
      const channel = isAtom ? root : (child(root, ['channel']) || root);
      const nodes = isAtom ? childrenNamed(root, ['entry']) : childrenNamed(channel, ['item']);
      if (!nodes.length && !['rss', 'feed', 'rdf'].includes(localName(root))) {
        throw new Error('The response is not a recognized RSS or Atom feed.');
      }

      return nodes.map((node, index) => {
        const title = childText(node, ['title']);
        let url = '';
        if (isAtom) {
          const links = childrenNamed(node, ['link']);
          const alternate = links.find((link) => !attr(link, 'rel') || attr(link, 'rel') === 'alternate');
          const chosen = alternate || links[0];
          url = attr(chosen, 'href') || childText(node, ['link', 'guid', 'id']);
        } else {
          url = childText(node, ['link', 'guid']);
          if (!url) url = attr(child(node, ['guid']), 'ispermalink') === 'false' ? '' : childText(node, ['guid']);
        }
        url = resolve(url);
        if (!title || !url) return null;

        const descriptionNode = child(node, ['description', 'summary', 'encoded', 'content']);
        const summary = Utils.truncate(Utils.plainText(text(descriptionNode)), 300);
        const dateValue = childText(node, ['pubdate', 'published', 'updated', 'date']);
        const categories = childrenNamed(node, ['category']).map((category) => attr(category, 'term') || text(category)).filter(Boolean);
        const authorNode = child(node, ['creator', 'author']);
        const author = authorNode ? (childText(authorNode, ['name']) || text(authorNode)) : '';

        let image = '';
        const enclosures = childrenNamed(node, ['enclosure']);
        const imageEnclosure = enclosures.find((enclosure) => /^image\//i.test(attr(enclosure, 'type')) || /\.(jpe?g|png|webp|gif)(\?|$)/i.test(attr(enclosure, 'url')));
        if (imageEnclosure) image = attr(imageEnclosure, 'url');
        if (!image && isAtom) {
          const enclosure = childrenNamed(node, ['link']).find((link) => attr(link, 'rel') === 'enclosure' && /^image\//i.test(attr(link, 'type')));
          if (enclosure) image = attr(enclosure, 'href');
        }
        if (!image) {
          const media = childrenNamed(node, ['content', 'thumbnail']).find((item) => attr(item, 'url'));
          if (media) image = attr(media, 'url');
        }

        return {
          id: childText(node, ['guid', 'id']) || `${feedUrl}#${index}`,
          title: Utils.plainText(title),
          url,
          publishedAt: parseDate(dateValue),
          summary,
          image: Utils.safeImageUrl(image, feedUrl) || '',
          author: Utils.plainText(author),
          categories
        };
      }).filter(Boolean);
    }
  }

  Orbit.RssParser = RssParser;
})();
