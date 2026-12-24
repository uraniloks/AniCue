'use strict';
// A single image pipeline for the cast, the season picker and PNG exports.
// Inline images never come from page messages. They are either user files or cache hits.
const portraits = (() => {
  const localById = new Map(),
    localByName = new Map(),
    localByUrl = new Map(),
    cache = new Map();
  const archives = new Map(),
    checked = new Map(),
    resolved = new Map(),
    activeLoads = new WeakMap(),
    failedUrls = new Set(),
    pageLinks = new WeakMap();
  const norm = (s) =>
    String(s || '')
      .trim()
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[\s,.'’_-]+/g, '');
  const CDN = 'https://cdn.anidb.net/images/main/';
  const cdnPath = /^https:\/\/cdn\.anidb\.net\/images\/main\/\d+\.(?:png|jpe?g|webp|gif|avif)$/i;
  const dataImage = /^data:image\/(?:jpeg|png|gif|webp|avif);base64,[A-Za-z0-9+/]+=*$/;
  const localPaths = new Set();
  function configure(bundled) {
    for (const entry of includedPortraits) {
      const url = '/portraits/' + entry.file;
      if (bundled) {
        localById.set(String(entry.id), url);
        localByName.set(norm(entry.name), url);
        localByUrl.set(CDN + entry.file, url);
        localPaths.add(url);
      } else {
        // Use the ordinary photo cache and CDN fallback in source builds.
        portraitHints[entry.id] = entry.file;
        localByName.set(norm(entry.name), CDN + entry.file);
      }
    }
  }
  function canonical(s) {
    if (typeof s !== 'string') return '';
    const trimmed = s.trim();
    const match = trimmed.match(
      /^(?:(?:(?:https?:)?\/\/(?:cdn\.|www\.)?anidb\.net)?\/?images\/(?:[\w.-]+\/)*)?(\d+\.(?:png|jpe?g|webp|gif|avif))(?:[?#].*)?$/i,
    );
    if (match) return CDN + match[1];
    return /^https:\/\/(?:static\.yani\.tv|shikimori\.(?:one|io|me)|static\.tvmaze\.com|image\.tmdb\.org|media\.themoviedb\.org)\//.test(
      trimmed,
    )
      ? trimmed
      : '';
  }
  function source(r) {
    if (r.customPhoto && r.customPhoto.length < 180000 && dataImage.test(r.customPhoto))
      return r.customPhoto;
    const url = canonical(r.photo);
    return (
      localById.get(String(r.id)) ||
      localByUrl.get(url) ||
      (!r.id && localByName.get(norm(r.orig || r.name))) ||
      url ||
      (Object.hasOwn(portraitHints, r.id) && CDN + portraitHints[r.id]) ||
      ''
    );
  }
  function crop(w, h) {
    // Many AniDB images are tall character sheets. Use the top portion on both surfaces.
    const tall = h / w >= 1.72;
    const size = Math.min(w, h) / (tall ? 1.64 : 1);
    return { x: (w - size) / 2, y: tall ? 0 : (h - size) * 0.16, size, tall };
  }
  async function decode(src) {
    if (!src) throw Error('Нет изображения');
    const im = new Image();
    im.src = src;
    await im.decode();
    if (!im.naturalWidth || !im.naturalHeight) throw Error('Пустое изображение');
    return im;
  }
  const asData = (blob) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  async function boundedBlob(response, limit) {
    if (!response.ok || !response.body || Number(response.headers.get('content-length')) > limit)
      throw Error('Недоступный ответ');
    const reader = response.body.getReader(), chunks = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw Error('Слишком большой ответ');
      }
      chunks.push(value);
    }
    return new Blob(chunks, { type: (response.headers.get('content-type') || '').split(';')[0].trim() });
  }
  // Start the alternate transport only on failure or a stall. A fast error
  // from either one must not discard the other request's successful reply.
  function withFallback(primary, fallback, delay) {
    let timer;
    const start = new Promise(resolve => {
      timer = setTimeout(() => resolve(true), delay);
      primary.then(() => resolve(false), () => resolve(true));
    });
    const backup = start.then(needed => {
      clearTimeout(timer);
      return needed ? fallback() : primary;
    });
    return Promise.any([primary, backup]);
  }
  async function browserPhoto(url) {
    if (!cdnPath.test(url)) return '';
    const resp = await fetch(url, {
      credentials: 'omit',
      mode: 'cors',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(9000),
    });
    const blob = await boundedBlob(resp, 3145728);
    if (blob.size > 3145728 || !/^image\/(?:png|jpeg|gif|avif|webp)$/.test(blob.type)) return '';
    const data = await asData(blob);
    await decode(data);
    send('storePortrait', { url, image: data });
    return data;
  }
  async function load(url, refresh) {
    if (localPaths.has(url) || dataImage.test(url)) return url;
    if (!canonical(url)) return '';
    const native = ask('photo', { url, refresh }, 32000).then(async (data) => {
      if (!data || !dataImage.test(data)) throw Error('Не удалось получить фото');
      await decode(data);
      return data;
    });
    // WebView2 can reach the CDN when WinHTTP cannot. Only call it if the native path
    // has failed or stalled. Never place a cross-origin image directly on the canvas.
    if (!cdnPath.test(url)) return native;
    return withFallback(native, async () => {
      const data = await browserPhoto(url);
      if (!data) throw Error('Портрет недоступен');
      return data;
    }, 1700);
  }
  function get(url, refresh = false) {
    if (!url) return Promise.resolve('');
    if (!refresh && cache.has(url)) return cache.get(url);
    if (cache.size >= 100) cache.delete(cache.keys().next().value);
    const promise = load(url, refresh)
      .catch(() => '')
      .then((value) => {
        // An error is never a successful cache entry.
        if (cache.get(url) === promise) {
          if (value) failedUrls.delete(url);
          else {
            cache.delete(url);
            if (failedUrls.size >= 300) failedUrls.delete(failedUrls.values().next().value);
            failedUrls.add(url);
          }
        }
        return value;
      });
    cache.set(url, promise);
    return promise;
  }
  async function show(node, refresh = false) {
    const token = {},
      url = node.dataset.photo;
    activeLoads.set(node, token);
    const data = await get(url, refresh);
    if (!node.isConnected || activeLoads.get(node) !== token) return false;
    if (!data) {
      node.parentElement.title = 'Фото недоступно. Нажми на имя, чтобы выбрать файл.';
      if (!refresh && state.fetch && node.closest('#roleList .role')) {
        const role = record.roles[+node.closest('.role').dataset.index];
        if (role?.id && !role.customPhoto && source(role) === url)
          recoverFailed(project, record, role, url);
      }
      return false;
    }
    node.src = data;
    try {
      await node.decode();
      if (activeLoads.get(node) !== token) return false;
      node.classList.toggle('tall', crop(node.naturalWidth, node.naturalHeight).tall);
      node.parentElement?.removeAttribute('title');
      return true;
    } catch {
      if (activeLoads.get(node) === token) {
        node.removeAttribute('src');
        cache.delete(url);
      }
      return false;
    }
  }
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries)
        if (entry.isIntersecting) {
          observer.unobserve(entry.target);
          show(entry.target);
        }
    },
    { rootMargin: '140px' },
  );
  function watch(node) {
    if (
      (node.closest('#roleList') && Number(node.closest('.role')?.dataset.index) < 40) ||
      localPaths.has(node.dataset.photo)
    )
      show(node);
    else observer.observe(node);
  }
  const forImages = (n, f) => {
    if (n.nodeType !== 1) return;
    if (n.matches('img[data-photo]')) f(n);
    n.querySelectorAll('img[data-photo]').forEach(f);
  };
  new MutationObserver((records) => {
    for (const m of records) {
      for (const n of m.addedNodes) forImages(n, watch);
      for (const n of m.removedNodes) forImages(n, (x) => observer.unobserve(x));
    }
  }).observe(document.body, { childList: true, subtree: true });

  // Only update photo fields on roles already in the project. Season cast must never
  // be merged into the episode as a side effect of resolving a portrait.
  function fill(p, rows, overwrite = false, repairDead = false) {
    const byId = new Map(),
      byName = new Map();
    for (const r of rows) {
      const url = canonical(r.photo);
      if (!url) continue;
      if (r.id) byId.set(String(r.id), url);
      for (const n of [r.orig, r.name].map(norm).filter(Boolean)) {
        if (byName.has(n) && byName.get(n) !== url) byName.set(n, null);
        else byName.set(n, url);
      }
    }
    let changed = false;
    for (const list of [p.pool || [], ...Object.values(p.episodes).map((rec) => rec.roles)]) {
      for (const r of list) {
        if (r.customPhoto || localPaths.has(source(r))) continue;
        if (!overwrite && canonical(r.photo) && !(repairDead && failedUrls.has(source(r)))) continue;
        const value = r.id ? byId.get(String(r.id)) : byName.get(norm(r.orig || r.name));
        if (value && r.photo !== value) {
          r.photo = value;
          changed = true;
        }
      }
    }
    return changed;
  }
  function fromProject(p) {
    const rows = [...(p.pool || [])];
    for (const rec of Object.values(p.episodes))
      for (const r of rec.roles) if (r.photo && r.id) rows.push(r);
    return fill(p, rows);
  }
  function parseArchive(xml, aid) {
    if (!xml || typeof xml !== 'string' || /<!DOCTYPE/i.test(xml)) throw Error('Нет XML');
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const root = doc.documentElement;
    if (root.nodeName !== 'anime' || +root.getAttribute('id') !== aid || doc.querySelector('parsererror'))
      throw Error('Не тот сезон');
    const rows = Array.from(doc.querySelectorAll('characters > character'))
      .map((node) => ({
        id: +node.getAttribute('id'),
        name: node.querySelector('name')?.textContent?.trim(),
        photo: canonical(node.querySelector('picture')?.textContent),
        ...aniCueTraits.xmlTraits(node),
      }))
      .filter((e) => Number.isSafeInteger(e.id) && e.id > 0);
    if (!rows.length) throw Error('Нет персонажей');
    return rows;
  }
  async function browserArchive(aid) {
    const response = await fetch('https://animap.id/api/anidb/' + aid + '/raw/xml', {
      credentials: 'omit', mode: 'cors', redirect: 'error', referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(10000),
    });
    const blob = await boundedBlob(response, 4 * 1024 * 1024);
    return parseArchive(await blob.text(), aid);
  }
  async function archive(aid, force = false) {
    if (!Number.isSafeInteger(aid) || aid < 1 || aid > 9999999) return [];
    if (archives.has(aid)) return archives.get(aid);
    if (!force && resolved.has(aid)) return resolved.get(aid);
    if (!force && Date.now() - (checked.get(aid) || 0) < 90000) return [];
    checked.set(aid, Date.now());
    const native = ask('archive', { aid }, 16000).then(xml => parseArchive(xml, aid));
    const task = withFallback(native, () => browserArchive(aid), 1800).catch(() => []);
    archives.set(aid, task);
    const rows = await task;
    archives.delete(aid);
    if (rows.length) {
      if (resolved.size >= 12) resolved.delete(resolved.keys().next().value);
      resolved.set(aid, rows);
    }
    return rows;
  }
  async function recoverFailed(p, rec, role, failed) {
    const aid = Number(p.show.aid) || 0;
    const alternative = url => url && url !== failed && !failedUrls.has(url) ? url : '';
    const fromPage = () => alternative(pageLinks.get(p)?.get(+role.id));
    const hint = Object.hasOwn(portraitHints, role.id) && CDN + portraitHints[role.id];
    let fresh = fromPage() || alternative(hint);
    if (!fresh && aid) {
      const rows = await archive(aid);
      fresh = fromPage() || alternative(rows.find(row => row.id === +role.id)?.photo);
    }
    if (!fresh || fresh === failed || p !== project || rec !== record ||
        (Number(p.show.aid) || 0) !== aid || !rec.roles.includes(role) || role.customPhoto || source(role) !== failed) return;
    role.photo = fresh;
    save();
    repaint(rec);
  }
  function pagePhotos(rows) {
    // Only use an exact ID from a matching page. A late page may repair a dead
    // link, but must never override a custom photo or a working cached one.
    if (!pageLinks.has(project)) pageLinks.set(project, new Map());
    const links = pageLinks.get(project);
    const photos = [];
    for (const {id, photo} of rows) {
      if (!id || !cdnPath.test(photo)) continue;
      links.set(+id, photo);
      photos.push({id, photo});
    }
    if (photos.length && fill(project, photos, false, true)) {
      save();
      repaint(record);
    }
  }
  function cached(url) {
    if (!cdnPath.test(url)) return;
    const nodes = [...document.querySelectorAll('img[data-photo]')].filter(
      img => img.dataset.photo === url && !img.naturalWidth);
    if (!nodes.length) return;
    cache.delete(url);
    for (const img of nodes) show(img);
  }
  function repaint(rec, force = false) {
    const nodes = Array.from(document.querySelectorAll('#roleList .role'));
    for (const row of nodes) {
      const r = rec.roles[+row.dataset.index],
        box = row.querySelector('.portraitBox');
      if (!r || !box) continue;
      const img = box.querySelector('img'),
        url = source(r);
      if (url !== img?.dataset.photo && url) box.outerHTML = face(r);
      else if (img && force && !img.naturalWidth) show(img, true);
    }
  }
  async function repair(force = false) {
    const p = project,
      rec = record;
    if (!rec?.roles?.length) return;
    let aid = Number(p.show.aid) || 0;
    const initialAid = aid;
    const needsMetadata = rec.roles.some(
      (r) => !r.customPhoto && !localPaths.has(source(r)) && (force || (r.id && !canonical(r.photo))),
    );
    if (needsMetadata && (state.fetch || force)) {
      if (!aid) {
        aid = await ask('lookup', lookupArgs(p.show)).catch(() => 0);
      }
      if (Number.isSafeInteger(aid) && aid > 0) {
        const rows = await archive(aid, force);
        if ((Number(p.show.aid) || 0) !== initialAid || !state.projects.includes(p)) return;
        // An inferred season is used for exact character IDs only, never to change the project binding.
        const matching = initialAid ? rows : rows.map((r) => ({ ...r, name: '' }));
        if (matching.length && fill(p, matching, force)) save();
      }
    }
    if (p !== project || rec !== record) return;
    repaint(rec, force);
    if (force) {
      const loaded = await Promise.all(rec.roles.map(r => get(source(r))));
      if (project !== p || record !== rec) return;
      const available = loaded.filter(Boolean).length;
      const missing = rec.roles.filter(r => !source(r)).length;
      const failed = Math.max(0, rec.roles.length - available - missing);
      const info = ['Портреты · ' + available + ' из ' + rec.roles.length];
      if (missing) info.push('нет ссылки · ' + missing);
      if (failed) info.push('не удалось загрузить · ' + failed);
      say(info.join('  /  '), !available);
    }
  }
  async function prepareUserFile(file) {
    if (!file || file.size > 10 * 1024 * 1024 || !/^image\/(?:jpeg|png|webp|avif)$/i.test(file.type))
      throw Error('Выбери PNG, JPEG, WebP или AVIF до 10 МБ.');
    const url = URL.createObjectURL(file);
    try {
      const img = await decode(url);
      const cv = document.createElement('canvas');
      cv.width = cv.height = 224;
      const c = cv.getContext('2d');
      const { x, y, size } = crop(img.naturalWidth, img.naturalHeight);
      c.fillStyle = '#25252a';
      c.fillRect(0, 0, 224, 224);
      c.drawImage(img, x, y, size, size, 0, 0, 224, 224);
      return cv.toDataURL('image/jpeg', 0.91);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  return { configure, get, source, canonical, crop, repair, fromProject, prepareUserFile, pagePhotos, cached, archive };
})();
