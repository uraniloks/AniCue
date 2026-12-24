// Deliberately limited to the top-level page. No iframe access, cookies or HTTP API.
(() => {
  'use strict';
  if (window !== window.top) return;
  const text = (el) => (el?.textContent || '').trim().replace(/\s+/g, ' ');
  const sites = ['animejoy.ru', 'yummyani.me', 'old.yummyani.me', 'yummyanime.tv'];
  const hostname = location.hostname.replace(/^www\./, '');
  const AJ = hostname === 'animejoy.ru',
    TV = hostname === 'yummyanime.tv';
  const number = (s) =>
    +String(s || '')
      .trim()
      .match(/^(?:(?:ep(?:isode)?|серия)\.?\s*)?#?\s*(\d{1,5})(?:\s*(?:серия|эпизод|of\s+\d+))?$/i)?.[1] ||
    0;
  function dbID(href, kind) {
    try {
      const url = new URL(href || '', 'https://anidb.net/');
      if (!/^(www\.)?anidb\.net$/i.test(url.hostname)) return 0;
      const [_, type, value] = url.pathname.split('/');
      if (type === kind && /^\d+$/.test(value)) return +value;
      if (url.searchParams.get('show') === kind) {
        for (const k of { episode: ['eid'], anime: ['aid'], character: ['charid', 'characterid', 'cid'] }[
          kind
        ] || []) {
          const v = url.searchParams.get(k);
          if (/^\d+$/.test(v || '')) return +v;
        }
      }
    } catch {}
    return 0;
  }
  function photo(el) {
    if (!el) return '';
    for (const a of [
      'data-original',
      'data-src',
      'data-lazy-src',
      'data-image',
      'data-url',
      'currentSrc',
      'src',
      'href',
      'srcset',
      'data-srcset',
      'style',
    ]) {
      const raw = a === 'currentSrc' ? el.currentSrc : el.getAttribute(a);
      if (!raw) continue;
      let paths = [raw.trim()];
      if (a.endsWith('srcset')) paths = raw.split(',').map((p) => p.trim().split(/\s+/)[0]);
      if (a === 'style') paths = [...raw.matchAll(/url\(\s*['"]?([^'")\s]+)['"]?\s*\)/gi)].map((m) => m[1]);
      for (const path of paths) {
        const m = path.match(
          /^(?:(?:https?:)?\/\/(?:cdn\.|www\.)?anidb\.net)?\/?images\/(?:[\w.-]+\/)*(\d+\.(?:jpg|jpeg|webp|png|gif|avif))(?:[?#].*)?$/i,
        );
        if (m) return 'https://cdn.anidb.net/images/main/' + m[1];
      }
    }
    return '';
  }
  // Only use explicit AniDB metadata. A name or the voice actor's gender is
  // never enough to classify a character.
  function gender(value) {
    const raw = String(value || '').trim().toLowerCase();
    return /^(male|female)$/.test(raw) ? raw : '';
  }
  function roleType(value) {
    const raw = String(value || '').trim().toLowerCase().replace(/[-_]+/g, ' ')
      .replace(/\s*[:(【\[]?\s*\d+[\])】]?\s*$/, '').trim();
    if (/^main(?: characters?| cast| roles?)?(?: in)?$/.test(raw)) return 'main';
    if (/^(?:second|secondary|supporting)(?: characters?| cast| roles?)?(?: in)?$/.test(raw)) return 'second';
    if (/^(?:other|appears?(?: in)?|minor characters?|cameos?)$/.test(raw)) return 'other';
    return '';
  }
  function xmlTraits(node) {
    return {
      gender: gender(text(node.querySelector('gender'))),
      type: roleType(node.getAttribute('type')),
    };
  }
  function cardGender(row, id) {
    // Some views only have a wrapper for the whole section. The gender of a
    // neighbouring character must never leak to a role with no explicit tag.
    for (const role of row.querySelectorAll('a[href*="/character/"],a[href*="show=character"]')) {
      const other = dbID(role.getAttribute('href'), 'character');
      if (other && other !== id) return '';
    }
    const values = new Set();
    const add = (value) => {
      const g = gender(value);
      if (g) values.add(g);
    };
    add(row.getAttribute('data-gender'));
    for (const tag of row.querySelectorAll(
      '[data-gender],.gender,.sex,.tags,.tag,.male,.female,[title="male" i],[title="female" i],a[href*="/tag/"]',
    )) {
      if (tag.closest('.creator,.seiyuu,.voice,a[href*="/creator/"],a[href*="show=creator"]')) continue;
      const owner = tag.closest('a[href*="/character/"],a[href*="show=character"]');
      if (owner && dbID(owner.getAttribute('href'), 'character') !== id) continue;
      add(tag.getAttribute('data-gender'));
      add(tag.title);
      if (tag.classList.contains('male')) add('male');
      if (tag.classList.contains('female')) add('female');
      for (const part of text(tag).split(/[,;·|]/)) add(part);
    }
    return values.size === 1 ? [...values][0] : '';
  }
  // Some AniDB cards link the picture to a gallery, with the character
  // link in a sibling. Stop as soon as the container spans multiple IDs.
  function cardPhoto(link, id) {
    let box = link.parentElement;
    for (let depth = 0; box && depth < 5; depth++, box = box.parentElement) {
      if (box.matches('body,main,section,ul,ol,table,tbody,.g_section')) break;
      const anchors = box.querySelectorAll('a[href*="/character/"],a[href*="show=character"]');
      if ([...anchors].some(a => dbID(a.getAttribute('href'), 'character') !== id)) break;
      for (const el of box.querySelectorAll('img,source,[data-src],[data-original],[data-image],[data-lazy-src],[style*="url("]')) {
        if (el.closest('.creator,.seiyuu,.voice,.staff,.producer,.avatar')) continue;
        const owner = el.closest('a[href]');
        if (owner && owner !== link) {
          const href = owner.getAttribute('href');
          if (dbID(href, 'character') !== id && !photo(owner) &&
              !/^#(?:image|picture|gallery)/i.test(href)) continue;
        }
        const src = photo(el);
        if (src) return src;
      }
    }
    return '';
  }
  function extract(doc, href) {
    const eid = dbID(href, 'episode'),
      aid = dbID(href, 'anime');
    const eps = {},
      characters = new Map();
    let group = '';
    const links = doc.querySelectorAll(
      'h2,h3,h4,h5,h6,legend,caption,th[colspan],.g_section > .title,' +
      'a[href*="/character/"],a[href*="show=character"],a[href*="/episode/"],a[href*="show=episode"]',
    );
    for (const link of links) {
      if (link.tagName !== 'A') {
        const type = roleType(text(link));
        if (type || (!link.querySelector('a[href]') && link.matches('h2,h3,legend,caption'))) group = type;
        continue;
      }
      const ref = link.getAttribute('href');
      const e = dbID(ref, 'episode');
      if (e && !eid) {
        const row = link.closest('tr,li,[data-epno]') || link.parentElement || link;
        const label = row.querySelector(
          'td.epno,td.id,.eprange,.epno,.episode-number,[itemprop=episodeNumber]',
        );
        const n =
          number(row.getAttribute('data-epno')) ||
          number(text(label)) ||
          number(text(row.querySelector('td:first-child'))) ||
          number(text(link));
        if (n && n <= 15000 && !eps[n]) eps[n] = e;
        continue;
      }
      const id = dbID(ref, 'character');
      if (
        !id ||
        characters.size >= 900 ||
        link.closest('footer,nav,#layout-menu,#layout-footer,.comments,.recommendations')
      )
        continue;
      const row =
        link.closest('tr,li,.character,.g_odd,.g_even,.g_entity,.character-item,.g_card,.g_section') ||
        link.parentElement ||
        link;
      const old = characters.get(id) || { id };
      old.type ||= roleType(link.closest('[data-role-type]')?.getAttribute('data-role-type')) ||
        roleType(row.getAttribute('data-type')) || group;
      old.gender ||= cardGender(row, id);
      const media = 'img,source,[data-src],[data-original],[data-image],[data-lazy-src],[style*="url("]';
      const candidates = [...link.querySelectorAll(media), link];
      let singleRole;
      for (const item of row.querySelectorAll(media)) {
        const owner = item.closest('a[href]');
        if (owner && dbID(owner.getAttribute('href'), 'character') !== id) continue;
        if (!owner) {
          // A single cast card can put the portrait beside the name without a link.
          singleRole ??= new Set([...row.querySelectorAll('a[href*="/character/"],a[href*="show=character"]')]
            .map(a => dbID(a.getAttribute('href'), 'character')).filter(Boolean));
          if (singleRole.size !== 1 || !singleRole.has(id) || item.closest('.creator,.seiyuu,.voice')) continue;
        }
        candidates.push(item);
      }
      const face = candidates.find((x) => x.tagName === 'IMG');
      const label = text(link),
        fallback = face?.alt || link.title || '';
      const name = label || fallback;
      if (
        (!old.name || label) &&
        name &&
        name.length < 121 &&
        !/^(?:show|view|edit|image|details|picture)$/i.test(name)
      )
        old.name = old.orig = name.trim();
      old.photo = old.photo || candidates.map(photo).find(Boolean) || cardPhoto(link, id);
      old.voice =
        old.voice || text(row.querySelector('a[href*="/creator/"],a[href*="show=creator"]')).slice(0, 100);
      characters.set(id, old);
    }
    const roles = [...characters.values()].filter((r) => r.name);
    return {
      kind: 'db',
      aid,
      eid,
      eps,
      roles,
      title: text(doc.querySelector('h1 .name,h1')).slice(0, 200),
      gate:
        !!doc.querySelector('#challenge-form,#cf-wrapper,#cf-challenge-running,.cf-error-details') ||
        /Just a moment|Attention Required|Cloudflare|Проверка безопасности/i.test(doc.title || ''),
    };
  }
  if (hostname === 'app.anicue.invalid' || hostname === 'localhost' || hostname === '127.0.0.1') {
    window.aniCueExtract = extract;
    window.aniCueTraits = { gender, roleType, xmlTraits };
    return;
  }
  const db = hostname === 'anidb.net';
  if (!db && !sites.includes(hostname)) return;
  // old.yummyani.me React player v0.12.1 uses CSS modules for its episode strip.
  const query = AJ
    ? '.playlists-videos li[data-file]'
    : '#video .Yqy0 .Y56k, #video .video-button, #video [data-episode], #video .episodes .episode, #video .block-episodes > [data-id], #video .episode-button, [data-player-anime-id] [data-episode]';
  const selected = el => el.matches('.active,.selected,.Y56k.pQCG,[aria-current=true],[aria-selected=true]');
  const no = (el) =>
    number(el?.getAttribute('data-episode')) ||
    number(text(el)) ||
    number(el?.getAttribute('data-epno')) ||
    (!AJ && el?.matches('.block-episodes > [data-id]') && number(el.getAttribute('data-id'))) ||
    0;
  const send = (obj) => window.chrome?.webview?.postMessage({ anicue: 2, ...obj });
  function show() {
    const raw = text(document.querySelector(AJ ? 'h1.ntitle' : 'h1[itemprop=name],.titles h1') ||
      document.querySelector('h1'));
    if (
      !raw ||
      (!AJ && !TV && !location.pathname.includes('/catalog/item/')) ||
      (TV && !document.querySelector('[data-player-anime-id],.inner-page__header--main [itemprop=alternativeHeadline]')) ||
      (AJ && !document.querySelector('.playlists-ajax,h2.romanji'))
    )
      return { kind: 'other' };
    const title = raw
      .replace(/\s*\[([^\]]+)\]\s*$/, (_, label) => /сезон|часть|season|part/i.test(label) ? ' ' + label : '')
      .replace(/\s*\(1 сезон\)\s*$/i, '')
      .trim();
    const aliases = AJ
      ? [text(document.querySelector('h2.romanji'))]
      : TV
        ? [text(document.querySelector('[itemprop=alternativeHeadline]'))]
        : Array.from(document.querySelectorAll('ul.alt-names-list li:not(.more-alt-names)')).map(text);
    const date = document.querySelector('[itemprop=datePublished],[itemprop=startDate]');
    const yearText = text(document.querySelector('a[href*="from_year="],.inner-page__list a[href*="/catalog/20"]')) ||
      date?.getAttribute('content') || text(date) ||
      document.body.textContent.match(/(?:Год (?:выхода|выпуска)|Премьера):\s*([^\n]{0,40})/i)?.[1];
    const year = +yearText?.match(/\b(?:19|20)\d{2}\b/)?.[0] || 0;
    const mal = +document.querySelector('.content-ref-ids a[href*="myanimelist.net/anime/"],a.mal-color[href*="myanimelist.net/anime/"]')?.href
      .match(/^https?:\/\/(?:www\.)?myanimelist\.net\/anime\/(\d+)(?:[/?#]|$)/i)?.[1] || 0;
    const items = Array.from(document.querySelectorAll(query));
    const active =
      items.find((n) => n.classList.contains('active') && (!AJ || n.classList.contains('visible'))) ||
      items.find(selected);
    const tvCount = TV ? number(text(document.querySelector('.inner-page__img .movie-item__label') ||
      document.querySelector('.movie-item__label')).split(' ')[0]) : 0;
    const countLabel = Array.from(document.querySelectorAll('span,dt')).find(
      node => !node.childElementCount && /^Количество серий\s*:?$/i.test(text(node)));
    const count = +(
      tvCount ||
      raw.match(/из\s+(\d+)/i)?.[1] ||
      text(countLabel?.nextElementSibling).match(/^\d{1,5}/)?.[0] ||
      document.body.innerText.match(/Количество серий:\s*(\d{1,5})/i)?.[1] ||
      0
    );
    const id =
      +(AJ
        ? document.querySelector('.playlists-ajax')?.getAttribute('data-news_id')
        : TV
          ? document.querySelector('[data-player-anime-id]')?.getAttribute('data-player-anime-id')
          : document.querySelector('.rating-info')?.getAttribute('data-id')) || 0;
    return {
      kind: 'show',
      title,
      year, mal,
      aliases: aliases.filter(Boolean).slice(0, 24),
      ep: no(active),
      count: Math.max(count, ...items.slice(0, 15000).map(no), 1),
      site: AJ ? 'aj' : 'y',
      id,
    };
  }
  let prev = '',
    timer;
  function read(force = false) {
    const page = db ? extract(document, location.href) : show();
    if (AJ && page.kind === 'other' &&
      /доступ (?:к .{1,60} )?(?:ограничен|заблокирован)|access denied|недоступен в вашем регионе|по вашему запросу ничего не найдено/i.test(
        document.title + ' ' + document.body.textContent.trim().slice(0, 1200)))
      page.kind = 'unavailable';
    const next = JSON.stringify(page);
    if (prev !== next || force) {
      prev = next;
      send({ ...page, forced: !!force });
    }
  }
  function changed() {
    clearTimeout(timer);
    timer = setTimeout(() => read(), 300);
  }
  window.__aniCueRead = read;
  window.__aniCueEpisode = (n) => {
    if (db) return;
    const items = [...document.querySelectorAll(query)].filter((x) => no(x) === n);
    const row =
      items.find((x) => x.classList.contains('visible') && x.getClientRects().length) ||
      items.find((x) => x.getClientRects().length);
    if (!row) return send({ kind: 'manual', n });
    if (!selected(row)) row.click();
    setTimeout(() => read(true), 150);
  };
  function init() {
    read();
    const target = db
      ? document.querySelector('#layout-main,#layout-content,main') || document.body
      : document.querySelector('.playlists-ajax,#video,.playlists-player,[data-player-anime-id]') || document.body;
    if (target) {
      const observer = new MutationObserver(changed);
      observer.observe(target, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: db ? ['src', 'data-src', 'srcset', 'style', 'data-lazy-src','data-original','data-image','data-srcset'] : ['class','data-episode','aria-selected','aria-current'],
      });
    }
    document.addEventListener(
      'click',
      (e) => {
        if (e.target.closest?.('a,button,li,.video-button')) changed();
      },
      true,
    );
    window.addEventListener('popstate', changed);
    window.addEventListener('pageshow', changed);
    window.addEventListener('load', changed);
  }
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
