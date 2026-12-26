'use strict';
const $ = (s) => document.querySelector(s),
  $$ = (s) => Array.from(document.querySelectorAll(s));
const el = (id) => document.getElementById(id);
const esc = (v) =>
  String(v ?? '').replace(
    /[<>&"']/g,
    (x) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[x],
  );
const pad = (n) => String(n).padStart(2, '0');
const key = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9\u3000-\u9fff]/g, '');
const plural = (n) =>
  n % 10 === 1 && n % 100 !== 11
    ? 'серия'
    : n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14)
      ? 'серии'
      : 'серий';
const matchRole = (a, b) => (a.id && b.id ? a.id === b.id : key(a.name) === key(b.name));
const loader = '<span class="loader"></span>';
const btn = (id, icon, label, cls = 'menu') =>
  `<button id="${id}" class="${cls}">${ic(icon, 18)}${label}</button>`;
const click = (id, fn) => {
  if (el(id)) el(id).onclick = fn;
};
const face = (r) => {
  const url = portraits.source(r);
  return `<div class="portraitBox"><span>${esc([...(r.name || '?')][0].toUpperCase())}</span>${url ? `<img data-photo="${esc(url)}" alt="">` : ''}</div>`;
};
const input = (id, placeholder, val = '', max = 80) =>
  `<input type="text" autocomplete="off" id="${id}" maxlength="${max}" placeholder="${esc(placeholder)}" value="${esc(val)}">`;
const findBox = (id, label) => `<div class="find">${ic('search')}${input(id, label, '', 160)}</div>`;
const modal = el('modal');
function say(text, warn = false) {
  const t = el('toast');
  clearTimeout(toastTimer);
  t.textContent = text;
  t.className = 'shown' + (warn ? ' warn' : '');
  toastTimer = setTimeout(() => (t.className = ''), 3600);
}
function popup(title, body, wide = false) {
  if (closeAction) closeAction();
  closeAction = null;
  modal.className = wide ? 'wide' : '';
  el('contents').innerHTML =
    `<div class="row dialogHead"><h2>${esc(title)}</h2><button class="icon" aria-label="Закрыть" id="dismiss">${ic('close')}</button></div>${body}<p id="modalError" class="danger" role="alert"></p>`;
  if (!modal.open) modal.showModal();
  bounds();
  click('dismiss', closeModal);
  modal.scrollTop = 0;
}
function closeModal() {
  modal.close();
  bounds();
  if (closeAction) closeAction();
  closeAction = null;
}
modal.addEventListener('cancel', (e) => {
  e.preventDefault();
  closeModal();
});
modal.addEventListener('click', (e) => {
  if (e.target === modal) closeModal();
});
function errorText(msg) {
  if (modal.open) el('modalError').textContent = msg;
  else say(msg, true);
}
function saveStatus(label, bad = false) {
  const saved = el('saved');
  saved.hidden = !bad;
  saved.classList.toggle('bad', bad);
  saved.textContent = label;
  saved.title = label;
  el('options').title = 'Настройки проекта · ' + label;
}
function newProject(show) {
  return {
    show: { ...show },
    episodes: {},
    last: 1,
    site: show.aj ? 'aj' : show.y ? 'y' : 'local',
    prefer: {},
    updated: Date.now(),
    uid: crypto.randomUUID(),
  };
}
function carry(roles) {
  const past = Object.keys(project.episodes)
    .map(Number)
    .filter((x) => x < ep)
    .sort((a, b) => b - a);
  let changed = 0;
  for (const r of roles) {
    if (r.actor?.trim()) continue;
    for (const n of past) {
      const old = project.episodes[n].roles.find((k) => k.actor?.trim() && matchRole(k, r));
      if (old) {
        r.actor = old.actor;
        changed++;
        break;
      }
    }
  }
  return changed;
}
const sample = {
  show: {
    title: 'Провожающая в последний путь Фрирен',
    roman: 'Sousou no Frieren',
    year: 2023,
    poster: 'https://static.yani.tv/posters/medium/1636668991.webp',
    aj: 3647,
    count: 28,
    linkAj: 'https://animejoy.ru/tv-serialy/3647-provozhayuschaya-v-posledniy-put-friren1.html',
    mal: 52991,
    y: 10661,
    linkY: 'https://yummyani.me/catalog/item/provozhayushchaya-posledniy-put-friren',
    aid: 17617,
  },
  first: {
    roles: [
      {
        id: 130947,
        name: 'Фрирен',
        orig: 'Frieren',
        photo: 'https://cdn.anidb.net/images/main/292832.jpg',
        gender: 'female',
        voice: 'Tanezaki Atsumi',
        type: 'main',
        maybe: false,
      },
      {
        id: 132899,
        name: 'Химмель',
        orig: 'Himmel',
        photo: 'https://cdn.anidb.net/images/main/292833.jpg',
        gender: 'male',
        voice: 'Okamoto Nobuhiko',
        type: 'second',
        maybe: false,
      },
      {
        id: 132898,
        name: 'Хайтер',
        orig: 'Heiter',
        photo: 'https://cdn.anidb.net/images/main/292834.jpg',
        gender: 'male',
        voice: 'Touchi Hiroki',
        type: 'second',
        maybe: false,
      },
      {
        id: 132897,
        name: 'Айзен',
        orig: 'Eisen',
        photo: 'https://cdn.anidb.net/images/main/292835.jpg',
        gender: 'male',
        voice: 'Ueda Youji',
        type: 'second',
        maybe: false,
      },
      {
        id: 136319,
        name: 'Король',
        orig: 'Ousama',
        photo: 'https://cdn.anidb.net/images/main/296597.jpg',
        gender: 'male',
        voice: 'Sasa Kenta',
        type: 'other',
        maybe: false,
      },
      {
        id: 135534,
        name: 'Хозяин магической лавки',
        orig: 'Majutsuten Tenshu',
        photo: 'https://cdn.anidb.net/images/main/295084.jpg',
        gender: 'male',
        voice: 'Kobatake Masafumi',
        type: 'other',
        maybe: false,
      },
    ],
    source: 'Пример · Фрирен, серия 01',
    ready: true,
    cached: true,
  },
  ep: {
    n: 1,
    id: 271418,
    name: "The Journey's End",
    date: '2023-09-29',
    still: 'https://static.tvmaze.com/uploads/images/original_untouched/616/1541670.jpg',
    tv: 2647250,
    season: 1,
    num: 1,
  },
};
let toastTimer,
  closeAction,
  saveTimer,
  revision = 0,
  local = null,
  legacy = null,
  state = null,
  project,
  ep,
  record,
  busy = '',
  hint = '',
  warning = false;
let tab = 'home',
  provider = 'aj',
  pending = null,
  prepareTimer,
  deadline,
  sequence = 0,
  job = 0,
  videoProject = '';
const channel = window.chrome?.webview,
  requests = new Map();
const pages = { 1: {}, 2: {} };
const send = (cmd, args = {}) => channel?.postMessage({ cmd, ...args });
function ask(cmd, args = {}, timeout = 35000) {
  const id = ++sequence;
  return new Promise((ok, fail) => {
    const t = setTimeout(() => {
      requests.delete(id);
      fail(Error('Приложение не ответило вовремя.'));
    }, timeout);
    requests.set(id, (data) => {
      clearTimeout(t);
      ok(data);
    });
    send(cmd, { id, ...args });
  });
}
async function flush() {
  clearTimeout(saveTimer);
  const stamp = revision;
  try {
    if (!(await ask('save', { data: state }))) throw Error();
    if (revision === stamp) saveStatus('Сохранено');
    return true;
  } catch {
    saveStatus('Не сохранено', true);
    say('Не удалось записать каст. Проверь место на диске.', true);
    return false;
  }
}
function save(now = false) {
  project.updated = Date.now();
  revision++;
  clearTimeout(saveTimer);
  saveStatus('Сохраняю…');
  if (now) flush();
  else saveTimer = setTimeout(flush, 300);
}
function updated() {
  record.ready = true;
  project.demo = false;
  el('demo').hidden = true;
  updateProgress();
  save();
}
function resultItem(v, i, extra) {
  return `<button data-index="${i}" class="result">${ic('screen', 23)}<span class="itemText"><strong>${esc(v.title)}</strong><small>${esc([v.roman, v.count ? v.count + ' ' + plural(v.count) : ''].filter(Boolean).join(' · '))}</small></span>${extra}</button>`;
}
function recent() {
  const list = [...state.projects].sort((a, b) => b.updated - a.updated).slice(0, 3);
  el('recent').innerHTML = list
    .map((p, i) => {
      const roles = p.episodes[p.last]?.roles || [];
      return `<button class="recent" data-item="${i}"><span class="symbol">${ic('play', 23)}</span><span class="itemText"><strong>${esc(p.show.title)}</strong><small>${p.demo ? 'Пример · ' : ''}Серия ${pad(p.last)} · Назначено ${roles.filter((r) => r.actor?.trim()).length} из ${roles.length}</small></span>${ic('right', 22)}</button>`;
    })
    .join('');
  $$('[data-item]').forEach((b) => (b.onclick = () => activate(list[+b.dataset.item])));
}
function updateProgress() {
  const filled = record.roles.filter((r) => !r.maybe && r.actor?.trim()).length,
    n = record.roles.length;
  el('progressLabel').innerHTML = `Назначено <b>${filled} из ${n}</b>`;
  el('unassigned').textContent = 'Без ника · ' + (n - filled);
  const pct = Math.round(n ? (filled / n) * 100 : 0) + '%';
  $('#progress>div').style.width = pct;
  el('progress').setAttribute('aria-valuenow', parseInt(pct, 10));
  el('source').innerHTML = ic('link', 17);
  el('source').title = project.show.aid ? 'Выбрать сезон · AniDB #' + project.show.aid : 'Связать с AniDB';
  el('copy').disabled = el('preview').disabled = !n;
  const note =
    busy || hint || record.source || (n ? 'Свои роли' : 'Загрузи из AniDB или добавь роли вручную');
  el('dbStatus').textContent = note;
  el('dbStatus').hidden = !!n && !busy && !warning;
  el('dbStatus').title = note;
  el('dbStatus').className = warning ? 'warn' : '';
  el('sync').disabled = !!busy;
  el('sync').innerHTML = busy ? loader : ic('refresh', 17);
}
function heading() {
  const name = project.show.title;
  el('title').textContent = name;
  el('title').title = name;
  el('demo').hidden = !project.demo || ep !== 1;
  el('all').innerHTML = 'Серия ' + pad(ep) + ic('down', 15);
  el('minus').disabled = ep <= 1;
  el('plus').disabled = ep >= 15000;
}
function status(s = '', warn = false, working = false) {
  busy = working ? s : '';
  hint = working ? '' : s;
  warning = warn;
  if (!record.roles.length) renderCast();
  else updateProgress();
}
function stopDB() {
  job++;
  pending = null;
  clearTimeout(prepareTimer);
  clearTimeout(deadline);
  busy = '';
  hint = '';
  warning = false;
}
// A generic alias often belongs to season one, even on a sequel's page.
function seasonTitle(name) {
  const raw = String(name || '').trim();
  const explicit = raw.match(/^(.*?)[\s.:(\[-]+(?:(?:сезон|часть|season|part|cour|s)\s*0?(\d{1,2})|0?(\d{1,2})(?:st|nd|rd|th|-й|-я)?\s*(?:сезон|часть|season|part|cour))[\])!.\s]*$/i);
  const bare = !explicit && raw.match(/^(.+?)\s+([2-9]|1\d)$/);
  const match = explicit || bare;
  const n = match ? +(match[2] || match[3]) : 0;
  const base = match ? match[1].trim() : raw;
  return { raw, base, n, key: key(base) + (n > 1 ? '#' + n : '') };
}
function lookupArgs(sh) {
  const titles = [...new Set([sh.originalTitle || sh.title, sh.roman, ...(sh.aliases || [])].filter(Boolean))].map(seasonTitle);
  const season = titles[0].n || titles.find(t => t.n > 1)?.n || 1;
  const names = new Set();
  for (const t of titles) {
    if (season > 1 && t.n !== season) continue;
    names.add(t.raw);
    if (sh.year) names.add(t.base + ' (' + sh.year + ')');
    if (season > 1) {
      const suffix = season >= 11 && season <= 13 ? 'th' : ['th','st','nd','rd'][season % 10] || 'th';
      for (const end of [season, 'Season ' + season, season + suffix + ' Season', 'Part ' + season, season + ' сезон'])
        names.add(t.base + ' ' + end);
    } else if (t.n === 1) names.add(t.base);
  }
  return { names: [...names].slice(0,128), year: sh.year, mal: sh.mal };
}
function related(p, s) {
  if (p.archivedSeason) return false;
  if (p.show.mal && s.mal && p.show.mal !== s.mal) return false;
  if (p.show.year && s.year && p.show.year !== s.year) return false;
  if (p.show.aj && s.aj && p.show.aj === s.aj) return true;
  if (p.show.y && s.y && p.show.y === s.y) return true;
  if (p.show.ytv && s.ytv && p.show.ytv === s.ytv) return true;
  if (p.show.aid && s.aid) return p.show.aid === s.aid;
  if ((s.aj && p.show.aj) || (s.y && p.show.y) || (s.ytv && p.show.ytv)) return false;
  if (p.show.mal && p.show.mal === s.mal) return true;
  const a = seasonTitle(p.show.originalTitle || p.show.title), b = seasonTitle(s.title);
  if (a.n > 1 && a.key === b.key) return true;
  return (
    key(p.show.title) === key(s.title) && (!p.show.roman || !s.roman || key(p.show.roman) === key(s.roman))
  );
}
function showProject(show) {
  const p = newProject(show);
  state.projects.push(p);
  activate(p);
}
function activate(p, options = {}) {
  if (modal.open) closeModal();
  cast.reset();
  if (local && project !== p) {
    unloadLocal();
    emptyPlayer();
  }
  project = p;
  state.active = p.uid;
  p.map = p.map || {};
  p.pool = p.pool || [];
  ep = 0;
  if (!options.fromWeb) {
    if (p.site === 'local' || (!p.show.linkAj && !p.show.linkY)) switchTab('local');
    else siteTab(p.site === 'y' ? 'y' : 'aj', true);
  }
  setEpisode(options.n || p.last || 1, { sync: false, initial: !!options.initial });
}
function setEpisode(n, { sync = true, initial = false } = {}) {
  if (!Number.isInteger(n) || n < 1 || n > 15000) return;
  if (n === ep) return;
  stopDB();
  ep = n;
  project.last = n;
  project.show.count = Math.max(n, project.show.count || 1);
  record = project.episodes[n] ??= { roles: [] };
  heading();
  renderCast();
  el('roleList').scrollTop = 0;
  if (sync && videoProject === project.uid && ['aj', 'y'].includes(tab)) send('episode', { tab: 1, n });
  if (!initial) save();
  if (state.fetch && !initial && ((!project.demo && needsSeasonCheck(project.show)) ||
     (!record.cached && !record.ready && !record.roles.length))) requestCast();
  else if (record.cached)
    status(
      project.demo && ep === 1
        ? 'Пример каста · обновить через AniDB'
        : 'Сохранено · ' + (record.source || 'серия ' + pad(n)),
    );
  if (tab === 'home') recent();
}
function chooseEpisode() {
  const count = Math.max(ep, +(project.show.count || 1));
  const start = Math.max(1, Math.min(ep - 65, count - 149)),
    end = Math.min(start + 149, count);
  popup(
    'Серии',
    `<div class="row"><input type="number" id="epJump" min="1" max="15000" value="${ep}">${btn('jump', 'right', 'Открыть', 'secondary')}<span class="muted">${count} ${plural(count)}</span></div>
 <div class="numbers" id="numbers">${Array.from({ length: end - start + 1 }, (_, i) => i + start)
   .map(
     (n) =>
       `<button class="number ${n === ep ? 'active' : ''} ${project.episodes[n]?.roles?.length ? 'has' : ''}" data-ep="${n}">${pad(n)}</button>`,
   )
   .join('')}</div>
 <p class="note">Точкой отмечены серии с кастом. Можно ввести любой номер от 1 до 15000.</p>`,
  );
  const go = (n) => {
    if (!Number.isInteger(n) || n < 1 || n > 15000) return errorText('Проверь номер серии.');
    closeModal();
    setEpisode(n);
  };
  click('jump', () => go(+el('epJump').value));
  el('epJump').onkeydown = (e) => {
    if (e.key === 'Enter') el('jump').click();
  };
  $$('[data-ep]').forEach((b) => (b.onclick = () => go(+b.dataset.ep)));
  $('#numbers .active')?.scrollIntoView({ block: 'center' });
}
click('minus', () => setEpisode(ep - 1));
click('plus', () => setEpisode(ep + 1));
click('all', chooseEpisode);
function emptyPlayer() {
  el('player').innerHTML =
    `<div class="center">${ic('screen', 41)}<h3>Видео с компьютера</h3><p>Перетащи сюда видео и субтитры или выбери файл. Подойдут SRT, VTT, ASS и SSA.</p>${btn('openMovie', 'folder', 'Открыть видео', 'secondary')}</div>`;
  click('openMovie', () => el('videoFile').click());
}
click('movie', () => el('videoFile').click());
click('cc', () => el('subsFile').click());
for (const id of ['videoFile', 'subsFile'])
  el(id).onchange = (e) => {
    loadFiles([...e.target.files]);
    e.target.value = '';
  };
window.addEventListener('dragover', (e) => {
  e.preventDefault();
  if (tab === 'local') el('player').classList.add('drop');
});
window.addEventListener('dragleave', () => el('player').classList.remove('drop'));
window.addEventListener('drop', (e) => {
  e.preventDefault();
  el('player').classList.remove('drop');
  if (!modal.open) loadFiles([...e.dataTransfer.files]);
});
function renderCast() {
  if (record.roles.length && record.roles.some((r) => !portraits.source(r) ||
      (r.id && !r.customPhoto && !r.photo && Object.hasOwn(portraitHints, r.id)))) {
    if (portraits.fromProject(project)) save();
    queueMicrotask(() => portraits.repair());
  }
  updateProgress();
  const area = el('roleList');

  if (!record.roles.length) {
    area.innerHTML = busy
      ? `<div class="center">${loader}<p>Ищу роли для серии ${pad(ep)}…</p></div>`
      : `<div class="center">${ic('users', 32)}<h3>Собери каст серии</h3><p>${record.ready ? 'Пока нет ролей.' : project.pool?.length ? 'Появления по сериям не указаны. Выбери персонажей из списка сезона.' : 'Добавь роль вручную или свяжи тайтл с AniDB.'}</p>${btn('pickRoles', 'plus', 'Выбрать роли', 'flat')}</div>`;
    click('pickRoles', () => addDialog());
    cast.rendered();
    return;
  }
  const may = record.roles.some((r) => r.maybe);
  area.innerHTML =
    (may
      ? `<div class="pending">«?» — возможная роль сезона. Впиши ник или подтверди роль нажатием на имя. До этого её нет на скрине.</div>`
      : '') +
    record.roles
      .map(
        (r, i) => `
 <div class="role" data-index="${i}">
  <button class="person">${face(r)}<span class="characterName"><span>${esc(r.name)}${r.maybe ? ' ?' : ''}</span>${r.orig && r.orig !== r.name ? `<small>${esc(r.orig)}</small>` : '<small class="roleMeta"></small>'}</span></button>
  <div class="actor ${r.actor?.trim() ? 'filled' : ''} ${r.maybe ? 'confirm' : ''}">${ic('person', 16)}<input maxlength="70" list="actors" autocomplete="off" placeholder="Вписать ник" aria-label="Кто озвучивает — ${esc(r.name)}" value="${esc(r.actor)}"></div>
  <button class="icon dots" aria-label="Изменить роль ${esc(r.name)}" title="Изменить, переместить или удалить">${ic('more', 16)}</button>
 </div>`,
      )
      .join('');
  area.querySelectorAll('.role').forEach((row, i) => {
    const field = row.querySelector('input'),
      r = record.roles[i];
    row.querySelectorAll('button').forEach((b) => (b.onclick = () => editRole(i)));
    field.onfocus = () => {
      el('actors').innerHTML = [
        ...new Set(
          Object.values(project.episodes).flatMap((rec) =>
            rec.roles.map((r) => r.actor?.trim()).filter(Boolean),
          ),
        ),
      ]
        .slice(0, 100)
        .map((s) => `<option value="${esc(s)}"></option>`)
        .join('');
    };
    field.oninput = () => {
      r.actor = field.value;
      field.parentElement.classList.toggle('filled', !!r.actor.trim());
      if (r.maybe && r.actor.trim()) {
        r.maybe = false;
        row.querySelector('.characterName span').textContent = r.name;
        field.parentElement.classList.remove('confirm');
        if (!record.roles.some((q) => q.maybe)) area.querySelector('.pending')?.remove();
      }
      updated();
    };
    field.onchange = () => save(true);
    field.onblur = () => {
      if (el('unassigned').getAttribute('aria-pressed') === 'true' || el('castSearch').value)
        requestAnimationFrame(() => cast.apply());
    };
    field.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        let target = e.shiftKey ? row.previousElementSibling : row.nextElementSibling;
        while (target?.hidden) target = e.shiftKey ? target.previousElementSibling : target.nextElementSibling;
        const next = target?.querySelector('input');
        if (next) next.focus();
        else field.blur();
      }
    };
  });
  cast.rendered();
}

function unloadLocal() {
  const video = $('#player video');
  if (video) {
    video.onerror = video.ontimeupdate = null;
    video.pause();
    video.removeAttribute('src');
    video.load();
  }
  if (local?.url) URL.revokeObjectURL(local.url);
  local = null;
  el('player').replaceChildren();
  el('subbar').hidden = true;
}
function playLocal() {
  switchTab('local');
  if (!local?.url) {
    emptyPlayer();
    return;
  }
  const video = document.createElement('video');
  video.controls = true;
  video.playsInline = true;
  video.preload = 'metadata';
  video.setAttribute('controlslist', 'noremoteplayback');
  video.onerror = () => say('Не удалось воспроизвести файл. Попробуй MP4 с H.264 и AAC или WebM.');
  video.src = local.url;
  el('player').replaceChildren(video);
  if (local.time) video.currentTime = local.time;
  video.ontimeupdate = () => {
    if (local) local.time = video.currentTime;
  };
  showSubs();
}
function showSubs() {
  const bar = el('subbar'),
    v = $('#player video');
  if (!v || !local?.url) return;
  bar.hidden = false;
  const subs = local.subs;
  if (!subs) {
    bar.innerHTML = `<strong>${esc(local.name)}</strong><span>Перетащи SRT, VTT или ASS в плеер</span>`;
    return;
  }
  bar.innerHTML = `<strong title="${esc(subs.name)}">${esc(subs.name)}</strong>${subs.names.length ? btn('importNames', 'users', '', 'icon') : ''}<label for="offset">Сдвиг, с</label><input id="offset" type="number" step="0.1" min="-3600" max="3600" value="${local.offset || 0}">${btn('offSubs', 'close', '', 'icon')}`;
  setCaptions(v, subs, local.offset || 0);
  el('offset').onchange = (e) => {
    local.offset = Math.max(-3600, Math.min(+e.target.value, 3600));
    e.target.value = local.offset;
    setCaptions(v, subs, local.offset);
  };
  el('offSubs').title = 'Снять субтитры';
  click('offSubs', () => {
    v._subtrack.mode = 'disabled';
    local.pendingSubs = null;
    local.subs = null;
    showSubs();
  });
  if (el('importNames')) {
    el('importNames').title = 'Выбрать роли из субтитров';
    click('importNames', () => addDialog(true));
  }
}
async function loadFiles(files) {
  const subtitle = files.find((f) => /\.(srt|vtt|ass|ssa)$/i.test(f.name));
  const movie = files.find(
    (f) => /^video\//.test(f.type) || /\.(mp4|mkv|webm|mov|m4v|avi|ogv)$/i.test(f.name),
  );
  if (!movie && !subtitle) return say('Выбери видео, SRT, VTT или ASS', true);
  if (movie) {
    unloadLocal();
    local = { url: URL.createObjectURL(movie), name: movie.name };
    playLocal();
  }
  if (subtitle) {
    if (!local?.url) {
      return say('Сначала открой видеофайл для этих субтитров', true);
    }
    if (subtitle.size > 15e6) return say('Файл субтитров больше 15 МБ', true);
    const target = local;
    const request = target.pendingSubs = Symbol();
    const current = () => target === local && target.pendingSubs === request;
    try {
      const parsed = parseSubs(subtitleText(await subtitle.arrayBuffer()));
      if (!current()) return;
      local.subs = { ...parsed, name: subtitle.name };
      local.offset = 0;
      if (!$('#player video')) playLocal();
      else showSubs();
      say(
        `Реплик загружено — ${parsed.cues.length}` +
          (parsed.names.length ? ` · имён — ${parsed.names.length}` : ''),
      );
    } catch (e) {
      if (current()) say(e.message, true);
    }
  }
}
function createDialog(name = '') {
  popup(
    'Новый проект',
    `<label class="field">Название аниме${input('newName', 'Название тайтла', typeof name === 'string' ? name : '', 170)}</label><label class="field">Количество серий<input id="howMany" type="number" min="1" max="15000" value="1"></label><p>Можно добавить свои роли или подобрать сезон в AniDB.</p><div class="actions">${btn('create', 'plus', 'Создать проект', 'primary')}</div>`,
  );
  el('newName').focus();
  click('create', () => {
    const title = el('newName').value.trim(),
      count = +el('howMany').value;
    if (!title || !Number.isInteger(count) || count < 1 || count > 15000)
      return errorText('Укажи название и количество серий от 1 до 15000.');
    showProject({ title, count });
  });
}
function library() {
  const list = [...state.projects].sort((a, b) => b.updated - a.updated);
  popup(
    'Мои касты',
    `<div id="projects">${list.map((p, i) => `<div class="libraryCard">${resultItem(p.show, i, `<span class="chip">Серия ${pad(p.last)}</span>`)}<button class="icon" title="Удалить проект" data-del="${i}">${ic('bin', 16)}</button></div>`).join('')}</div>
 <div class="actions">${btn('own', 'plus', 'Свой проект', 'secondary')}${btn('findShow', 'search', 'Найти аниме', 'primary')}</div>`,
    true,
  );
  $$('#projects .result').forEach((b) => (b.onclick = () => activate(list[b.dataset.index])));
  $$('[data-del]').forEach(
    (b) =>
      (b.onclick = () => {
        const p = list[b.dataset.del];
        popup(
          'Удалить проект?',
          `<p>«${esc(p.show.title)}» и касты его серий будут удалены с этого компьютера.</p><div class="actions">${btn('cancel', 'left', 'Назад', 'secondary')}${btn('delete', 'bin', 'Удалить', 'primary')}</div>`,
        );
        click('cancel', library);
        click('delete', () => {
          state.projects = state.projects.filter((x) => x !== p);
          if (!state.projects.length) {
            const fresh = newProject({ title: 'Мой проект', count: 1 });
            state.projects.push(fresh);
          }
          if (p === project) activate(state.projects[0]);
          else save(true);
          library();
        });
      }),
  );
  click('own', () => createDialog());
  click('findShow', () => {
    closeModal();
    switchTab('home');
    el('query').focus();
  });
}
click('library', library);

function addDialog(fromSubs = false) {
  const choice = new Set();
  const extras = local?.subs?.names?.map((name) => ({ name, orig: 'Из субтитров' })) || [];
  const visible = fromSubs ? extras : [...(project.pool || []), ...extras];
  const pool = visible.filter((r) => !record.roles.some((v) => matchRole(v, r)));
  popup(
    'Добавить роль',
    `<div class="row">${input('manualName', 'Имя персонажа')}${btn('manual', 'plus', 'Добавить', 'primary')}</div>
 <div id="fromDB"><h3>${fromSubs ? 'Имена из субтитров' : 'Персонажи сезона'} <span class="muted">${pool.length}</span></h3>
 ${pool.length ? findBox('roleSearch', 'Поиск по имени или сэйю') +
   `<div class="filterRow picker">${fromSubs ? '' : cast.controls('pool')}${btn('pickFound', 'check', 'Выбрать всех', 'secondary small')}</div>`
   : '<p>Список пока пуст. Можно добавить свою роль или привязать AniDB.</p>'}
 <div id="candidates"></div><div class="actions">${btn('setDb', 'link', 'AniDB', 'secondary')}${btn('withSelection', 'check', 'Добавить выбранных', 'primary')}</div></div>`,
    true,
  );
  let matches = [];
  function draw() {
    const test = cast.predicate('pool', 'roleSearch');
    matches = [];
    el('candidates').innerHTML = pool
      .map((r, i) => {
        if (test && !test(r)) return '';
        matches.push(i);
        return `<button class="result ${choice.has(i) ? 'selected' : ''}" aria-pressed="${choice.has(i)}" data-pick="${i}">${face(r)}<span class="itemText"><strong>${esc(r.name)}</strong><small>${esc([cast.caption(r), r.orig !== r.name ? r.orig : '', r.voice].filter(Boolean).join(' · '))}</small></span><span class="choice">${choice.has(i) ? ic('check', 16) : ''}</span></button>`;
      })
      .join('');
    if (pool.length) {
      if (!matches.length) el('candidates').innerHTML = '<p class="infoBox">Нет совпадений. Попробуй изменить фильтры.</p>';
      el('pickFound').disabled = !matches.length;
      el('pickFound').textContent = (matches.length && matches.every(i => choice.has(i)) ?
        'Снять выбор' : 'Выбрать всех') + ' · ' + matches.length;
    }
    el('withSelection').disabled = !choice.size;
    el('withSelection').innerHTML =
      ic('check', 16) + 'Добавить выбранных' + (choice.size ? ' · ' + choice.size : '');
  }
  function append(roles) {
    cast.reset();
    if (state.auto) carry(roles);
    record.roles.push(...roles);
    updated();
    closeModal();
    renderCast();
    el('roleList').scrollTop = el('roleList').scrollHeight;
    $('#roleList .role:last-child input')?.focus();
  }
  const filter = () => {
    el('candidates').scrollTop = 0;
    draw();
  };
  if (el('roleSearch')) el('roleSearch').oninput = filter;
  if (el('poolType')) {
    el('poolType').onchange = el('poolGender').onchange = filter;
    el('candidates').addEventListener('traits', draw);
    cast.loadTraits();
  }
  click('pickFound', () => {
    const selected = matches.every(i => choice.has(i));
    for (const i of matches) selected ? choice.delete(i) : choice.add(i);
    draw();
  });
  el('candidates').onclick = (e) => {
    const b = e.target.closest('[data-pick]');
    if (!b) return;
    const i = +b.dataset.pick;
    if (choice.has(i)) choice.delete(i);
    else choice.add(i);
    draw();
    el('candidates').querySelector('[data-pick="' + i + '"]')?.focus({ preventScroll: true });
  };
  draw();
  click('setDb', sourceDialog);
  click('withSelection', () => append([...choice].map((i) => ({ ...pool[i] }))));
  el('manualName').onkeydown = (e) => {
    if (e.key === 'Enter') el('manual').click();
  };
  click('manual', () => {
    const name = el('manualName').value.trim();
    if (name) append([{ name }]);
    else errorText('Сначала введи имя или выбери персонажей ниже.');
  });
  el('manualName').focus();
}
click('add', () => addDialog());
function editRole(i) {
  const r = record.roles[i];
  let selectedPhoto = r.customPhoto || '';
  popup(
    'Изменить роль',
    `<div class="row">${face(r)}<div class="itemText"><strong>${esc(r.orig || r.name)}</strong><small>${r.voice ? 'Сэйю · ' + esc(r.voice) : 'Своя роль'}</small></div>
 ${btn('higher', 'up', '', 'icon')}${btn('lower', 'arrow', '', 'icon')}</div>
 <div class="photoTools row">${btn('pickPhoto', 'image', 'Выбрать фото', 'secondary small')}${btn('restorePhoto', 'refresh', 'Вернуть из базы', 'flat small')}<input type="file" id="photoFile" accept="image/png,image/jpeg,image/webp,image/avif" hidden></div>
 <label class="field">Персонаж${input('roleName', 'Имя персонажа', r.name)}</label>
 <label class="field">Озвучивает${input('roleActor', 'Вписать ник', r.actor, 70)}</label>
 <div class="filterRow traitsEdit">${cast.controls('edit', r)}</div>
 <div class="actions">${btn('remove', 'bin', 'Удалить', 'flat danger')}${btn('confirm', 'check', r.maybe ? 'Подтвердить' : 'Сохранить', 'primary')}</div>`,
  );
  const picInput = el('photoFile');
  for (const field of [el('editType'), el('editGender')]) field.dataset.initial = field.value;
  const paint = () => {
    $('#contents .portraitBox').outerHTML = face({ ...r, customPhoto: selectedPhoto });
    el('restorePhoto').disabled = !selectedPhoto;
  };
  el('restorePhoto').disabled = !selectedPhoto;
  click('pickPhoto', () => picInput.click());
  click('restorePhoto', () => {
    selectedPhoto = '';
    paint();
  });
  picInput.onchange = async () => {
    const f = picInput.files[0];
    if (!f) return;
    picInput.value = '';
    el('confirm').disabled = true;
    try {
      const img = await portraits.prepareUserFile(f);
      if (!picInput.isConnected) return;
      selectedPhoto = img;
      paint();
      el('modalError').textContent = '';
    } catch (e) {
      if (picInput.isConnected) errorText(e.message);
    } finally {
      if (picInput.isConnected) el('confirm').disabled = false;
    }
  };
  const validate = () => el('roleName').value.trim();
  function commit(change = 0) {
    if (!validate()) return errorText('Укажи имя персонажа.');
    if (selectedPhoto) r.customPhoto = selectedPhoto;
    else delete r.customPhoto;
    r.name = validate();
    r.actor = el('roleActor').value.trim();
    cast.edit(r);
    r.maybe = false;
    if (change) record.roles.splice(i + change, 0, ...record.roles.splice(i, 1));
    closeModal();
    updated();
    renderCast();
    if (change) editRole(i + change);
  }
  el('higher').title = 'Поднять';
  el('lower').title = 'Опустить';
  el('higher').disabled = !i;
  el('lower').disabled = i === record.roles.length - 1;
  click('higher', () => commit(-1));
  click('lower', () => commit(1));
  click('confirm', () => commit());
  click('remove', () => {
    record.roles.splice(i, 1);
    closeModal();
    updated();
    renderCast();
  });
  el('roleActor').onkeydown = (e) => {
    if (e.key === 'Enter') commit();
  };
}
function cardData(only = state.only) {
  const roles = record.roles.filter((r) => !r.maybe && (!only || r.actor?.trim()));
  if (!roles.length)
    throw Error(only ? 'Сначала впиши хотя бы один ник.' : 'Подтверди роль или впиши ник.');
  return structuredClone({
    show: project.show,
    ep,
    roles: roles.map((r) => ({ ...r, photo: portraits.source(r) })),
    team: state.team,
  });
}
function showPreview(blob, data, hint = '', all = data) {
  let url = URL.createObjectURL(blob);
  const assigned = all.roles.filter(r => r.actor?.trim());
  const canFilter = assigned.length > 0 && assigned.length !== all.roles.length;
  popup(
    'Скрин каста',
    `<div id="shotbox"><img id="shot" src="${url}" alt="Предпросмотр каста"></div>
     ${hint ? `<p class="note">${esc(hint)}</p>` : ''}
     <div class="actions">
       ${canFilter ? `<label class="row"><input type="checkbox" id="shotAssigned" ${data.roles.length === assigned.length ? 'checked' : ''}>Только с никами</label>` : ''}
       ${btn('getShot', 'download', 'Скачать PNG', 'secondary')}${btn('clipShot', 'copy', 'Скопировать', 'primary')}
     </div>`,
    true,
  );
  closeAction = () => URL.revokeObjectURL(url);
  const toggle = el('shotAssigned');
  if (toggle) toggle.onchange = async () => {
    const buttons = [toggle, el('getShot'), el('clipShot')];
    buttons.forEach(b => b.disabled = true);
    try {
      const next = await renderCard({ ...all, roles: toggle.checked ? assigned : all.roles });
      if (!toggle.isConnected) return;
      URL.revokeObjectURL(url);
      blob = next;
      url = URL.createObjectURL(blob);
      el('shot').src = url;
      el('shotbox').scrollTop = 0;
      state.only = toggle.checked;
      save();
    } catch (e) {
      toggle.checked = !toggle.checked;
      if (toggle.isConnected) errorText(e.message);
    } finally {
      buttons.forEach(b => b.disabled = false);
    }
  };
  click('getShot', () =>
    download(blob, data.show.title.slice(0, 100) + ' — серия ' + pad(data.ep) + '.png'),
  );
  click('clipShot', async () => {
    try {
      await toClipboard(blob);
      closeModal();
      say('Картинка в буфере. Вставь её через Ctrl + V');
    } catch {
      errorText('Браузер не разрешил копирование. Скачай PNG.');
    }
  });
}
async function screenshot(copy) {
  let data, all,
    p,
    button = el(copy ? 'copy' : 'preview');
  const original = button.innerHTML;
  try {
    all = cardData(copy && state.only);
    data = !copy && state.only && all.roles.some(r => r.actor?.trim()) ?
      { ...all, roles: all.roles.filter(r => r.actor?.trim()) } : all;
    button.disabled = true;
    button.innerHTML = loader;
    const active = record;
    p = (async () => {
      if (data.roles.some(r => r.id && !r.photo)) {
        await Promise.race([portraits.repair(), new Promise(ok => setTimeout(ok, 3500))]);
        for (const r of data.roles) {
          if (!r.photo && r.id) {
            const live = active.roles.find(row => row.id === r.id);
            if (live) r.photo = portraits.source(live);
          }
        }
      }
      return renderCard(data);
    })();
    if (copy) {
      try {
        await toClipboard(p);
        say('Каст в буфере обмена · Ctrl + V');
      } catch {
        showPreview(await p, data, 'Не вышло скопировать сразу. Попробуй ещё раз или скачай PNG.');
      }
    } else showPreview(await p, data, '', all);
  } catch (e) {
    errorText(e.message);
  } finally {
    button.innerHTML = original;
    button.disabled = false;
    updateProgress();
  }
}
click('copy', () => screenshot(true));
click('preview', () => screenshot(false));
// Visible WebView bounds use physical pixels. Modal dialogs temporarily cover both views.
function pane() {
  return tab === 'db' ? 2 : ['aj', 'y'].includes(tab) ? 1 : 0;
}
// Below 820 CSS pixels the player and the cast share one space. Preserve
// the WebViews and video time while switching, including during a live resize.
const panel = (() => {
  const narrow = matchMedia('(max-width: 819px)');
  const button = el('castToggle'), bar = el('splitter'), main = $('main');
  let collapsed = false, focusCast = false, width = 0, drag = null;
  const limits = () => [340, Math.min(innerWidth - 450, Math.max(620, innerWidth * .48))];
  const size = () => {
    if (narrow.matches || collapsed) return;
    const [min, max] = limits();
    if (width) main.style.setProperty('--side', Math.round(Math.max(min, Math.min(max, width))) + 'px');
    else main.style.removeProperty('--side');
    bar.setAttribute('aria-valuemin', min);
    bar.setAttribute('aria-valuemax', Math.round(max));
    bar.setAttribute('aria-valuenow', el('castPanel').offsetWidth);
  };
  function draw() {
    const single = narrow.matches;
    const show = single ? focusCast : !collapsed;
    el('castPanel').hidden = !show;
    el('workspace').hidden = single && show;
    main.classList.toggle('single', single || collapsed);
    button.setAttribute('aria-expanded', String(show));
    button.title = show ? (single ? 'Вернуться к видео или поиску' : 'Скрыть каст') : 'Показать каст';
    button.setAttribute('aria-label', button.title);
    button.querySelector('span').textContent = single && show ? 'Назад' : 'Каст';
    size();
    bounds();
  }
  function workspace() {
    if (narrow.matches && focusCast) {
      focusCast = false;
      draw();
    }
  }
  narrow.addEventListener('change', () => {
    focusCast = narrow.matches && el('castPanel').contains(document.activeElement);
    draw();
  });
  click('castToggle', () => {
    if (narrow.matches) focusCast = !focusCast;
    else collapsed = !collapsed;
    draw();
  });
  bar.onpointerdown = e => {
    if (e.button || !e.isPrimary) return;
    bar.setPointerCapture(e.pointerId);
    drag = { start: e.clientX, width: el('castPanel').offsetWidth };
    main.classList.add('resizing');
  };
  bar.onpointermove = e => {
    if (!drag || !bar.hasPointerCapture(e.pointerId)) return;
    const [min, max] = limits();
    width = Math.min(max, Math.max(min, drag.width + drag.start - e.clientX));
    size();
  };
  bar.onlostpointercapture = () => {
    drag = null;
    main.classList.remove('resizing');
  };
  bar.ondblclick = () => { width = 0; size(); };
  bar.onkeydown = e => {
    const [min, max] = limits();
    const choices = { ArrowLeft: el('castPanel').offsetWidth + 16,
      ArrowRight: el('castPanel').offsetWidth - 16, Home: min, End: max, Enter: 0 };
    if (!Object.hasOwn(choices, e.key)) return;
    e.preventDefault();
    width = choices[e.key] ? Math.min(max, Math.max(min, choices[e.key])) : 0;
    size();
  };
  window.addEventListener('resize', size);
  return { draw, workspace };
})();
let lastBounds;
function bounds() {
  const r = el('viewport').getBoundingClientRect(),
    px = (n) => Math.round(n * window.devicePixelRatio);
  const rect = {
    tab: modal.open || el('workspace').hidden ? 0 : pane(),
    x: px(r.left),
    y: px(r.top),
    r: px(r.right),
    b: px(r.bottom),
  };
  if (lastBounds && Object.keys(rect).every(k => rect[k] === lastBounds[k])) return;
  lastBounds = rect;
  send('bounds', rect);
}
new ResizeObserver(bounds).observe(el('viewport'));
window.addEventListener('resize', bounds);
function bar() {
  const id = pane();
  if (!id) return;
  const page = pages[id];
  el('prev').disabled = !page.back;
  el('next').disabled = !page.forward;
  el('reload').classList.toggle('busy', !!page.loading);
  if (document.activeElement !== el('address')) el('address').value = page.url || '';
  el('read').hidden = id !== 2;
  const alt = page.alternative;
  el('alternate').hidden = tab !== 'aj' || !alt;
  if (alt) {
    el('alternate').textContent = alt.link ? 'Открыть на YummyAnime' : 'Искать на YummyAnime';
    el('alternate').title = alt.query;
  }
  el('websiteInfo').textContent = page.loading
    ? 'Загрузка страницы…'
    : page.error
      ? 'Сайт не ответил. Нажми «Обновить».'
      : id === 2
        ? 'Открой страницу серии и нажми «Забрать каст»'
        : 'Выбери серию и дорожку с субтитрами в плеере сайта';
}
function switchTab(which) {
  if (!which) return;
  panel.workspace();
  if (which !== 'local') $('#player video')?.pause();
  if (tab !== which) el('address').blur();
  tab = which;
  send('mute', { value: tab === 'home' || tab === 'local' });
  for (const b of $$('#tabs button')) b.classList.toggle('current', b.id === tab);
  el('toolbar').hidden = el('remote').hidden = !pane();
  el('landing').hidden = tab !== 'home';
  el('files').hidden = tab !== 'local';
  if (tab === 'home') {
    recent();
    el('websiteInfo').textContent = 'Поиск аниме с субтитрами';
  } else if (tab === 'local') {
    el('websiteInfo').textContent = 'MP4, WebM  ·  субтитры SRT, VTT, ASS, SSA';
  } else bar();
  bounds();
}
function identify(url) {
  try {
    const u = new URL(url),
      host = u.hostname.toLowerCase().replace(/^www\./, '');
    if (u.protocol !== 'https:' || u.port || u.username || u.password) return '';
    if (host === 'anidb.net') return 'db';
    if (host === 'animejoy.ru') return 'aj';
    if (['yummyani.me', 'old.yummyani.me', 'yummyanime.tv'].includes(host)) return 'y';
  } catch {}
  return '';
}
const roots = { aj: 'https://animejoy.ru/', y: 'https://old.yummyani.me/', db: 'https://anidb.net/' };
function searchURL(site, q) {
  if (site === 'y' && state.ytv)
    return (
      'https://yummyanime.tv/' +
      (q ? 'index.php?do=search&subaction=search&story=' + encodeURIComponent(q) : '')
    );
  if (!q) return roots[site];
  return (
    roots[site] +
    {
      aj: 'index.php?do=search&subaction=search&story=',
      y: 'search?word=',
      db: 'search/anime/?adb.search=',
    }[site] +
    encodeURIComponent(q)
  );
}
function matchingAlternative(html, query, year) {
  if (typeof html !== 'string' || !html || !key(query)) return '';
  const template = document.createElement('template');
  template.innerHTML = html;
  const matches = new Set();
  for (const a of template.content.querySelectorAll('a.movie-item__link')) {
    const title = a.querySelector('.movie-item__title')?.textContent;
    const path = a.getAttribute('href');
    const date = a.closest('.movie-item__inner')?.querySelector('.movie-item__meta')?.textContent;
    if (!title || !/^\/\d+-[\w-]+\.html$/.test(path) ||
        (year && date && !date.includes(String(year)))) continue;
    if (seasonTitle(title).key === seasonTitle(query).key)
      matches.add('https://yummyanime.tv' + path);
  }
  return matches.size === 1 ? [...matches][0] : '';
}
function prepareAlternative(query, year = 0) {
  const p = pages[1];
  query = clean(query, 160);
  if (p.alternative?.query === query && p.alternative.year === year) return;
  const alt = p.alternative = { query, year, link: '' };
  if (!query) return;
  ask('alternative', { query }).then(html => {
    if (p.alternative !== alt) return;
    alt.link = matchingAlternative(html, query, year);
    if (tab === 'aj') bar();
  }).catch(() => {});
}
function openAlternative(automatic = false) {
  const p = pages[1], alt = p.alternative;
  if (tab !== 'aj' || !alt || identify(p.url) !== 'aj') return;
  const restore = videoProject === project.uid ? {uid: project.uid, n: ep} : p.restore;
  const saved = restore?.uid === project.uid && project.show.linkY;
  navigate((saved && identify(saved) === 'y' && saved) || alt.link || searchURL('y', alt.query));
  if (restore) p.restore = restore;
  if (automatic) say('AnimeJoy недоступен. Открываю YummyAnime.');
}
function trackVideo(url, fresh = false) {
  const p = pages[1];
  clearTimeout(p.timer);
  if (identify(url) !== 'aj') {
    p.alternative = null;
    return;
  }
  const u = new URL(url);
  const known = project.show.linkAj === url;
  const slug = u.pathname.match(/\/\d+-([^/]+)\.html$/)?.[1]?.replace(/-/g, ' ');
  const previous = !fresh && p.url && identify(p.url) === 'aj' &&
    (p.url === url || new URL(p.url).searchParams.has('story'));
  const query = u.searchParams.get('story') || (known && (project.show.originalTitle || project.show.title)) ||
    (slug && previous && p.alternative?.query) || slug || '';
  prepareAlternative(query, known ? project.show.year : 0);
  p.timer = setTimeout(() => {
    if (p.loading && p.url === url) openAlternative(true);
  }, 10000);
}
click('alternate', () => openAlternative());
function navigate(url, visible = true) {
  const dest = identify(url);
  if (!dest) return say('Открываю только AnimeJoy, YummyAnime и AniDB.', true);
  const id = dest === 'db' ? 2 : 1;
  if (id === 1) {
    videoProject = '';
    pages[1].restore = null;
  }
  const p = pages[id];
  p.loading = true;
  if (id === 2) p.uid = project.uid;
  p.error = false;
  p.url = url;
  p.data = null;
  p.nav = null;
  if (id === 1) trackVideo(url, true);
  if (visible) switchTab(dest);
  else bar();
  send('go', { tab: id, url });
}
function search(text, site) {
  let q = text.trim();
  if (/^(?:www\.)?(?:animejoy\.ru|(?:old\.)?yummyani\.me|yummyanime\.tv|anidb\.net)(?:\/|$)/i.test(q))
    q = 'https://' + q;
  if (/^https?:\/\//i.test(q)) {
    q = q.replace(/^http:/i, 'https:');
    if (identify(q) === 'db') stopDB();
    navigate(q);
  } else {
    if (site === 'db') stopDB();
    navigate(searchURL(site, q));
  }
}
function siteTab(site, open = false) {
  const url = pages[1].url;
  if (!open && site === 'y' && tab === 'aj' && pages[1].alternative) return openAlternative();
  const link = site === 'aj' ? project.show.linkAj : project.show.linkY;
  if (url && identify(url) === site && (!open || (videoProject === project.uid && link))) {
    switchTab(site);
    return;
  }
  const target = link && identify(link) === site ? link : searchURL(site, open ? project.show.title : '');
  navigate(target);
  if (open || link) pages[1].restore = { uid: project.uid, n: project.last };
}
function dbTab() {
  if (pages[2].url && pages[2].uid === project.uid) {
    switchTab('db');
    return;
  }
  const aid = project.show.aid;
  navigate(aid ? roots.db + 'anime/' + aid : searchURL('db', project.show.roman || project.show.title));
}
function chooseProvider(value) {
  provider = value;
  state.provider = value;
  $$('[data-provider]').forEach((x) => x.classList.toggle('active', x.dataset.provider === value));
}
$$('[data-provider]').forEach(
  (b) =>
    (b.onclick = () => {
      chooseProvider(b.dataset.provider);
      el('query').focus();
    }),
);
click('aj', () => siteTab('aj'));
click('y', () => siteTab('y'));
click('home', () => switchTab('home'));
click('db', dbTab);
click('local', () => switchTab('local'));
click('find', () => search(el('query').value, provider));
el('query').onkeydown = (e) => {
  if (e.key === 'Enter') el('find').click();
};
el('address').onfocus = (e) => e.target.select();
el('address').onkeydown = (e) => {
  if (e.key === 'Enter') el('go').click();
  if (e.key === 'Escape') {
    e.target.blur();
    bar();
  }
};
click('go', () => {
  el('address').blur();
  search(el('address').value, tab);
});
click('prev', () => send('back', { tab: pane() }));
click('next', () => send('forward', { tab: pane() }));
click('reload', () => send('reload', { tab: pane() }));
click('read', () => {
  stopDB();
  status('Читаю открытую страницу…', false, true);
  send('scan', { tab: 2 });
  watchdog();
});
click('ownHome', () => createDialog(el('query').value));
click('ownLocal', () => createDialog());
function clean(x, max = 150) {
  return typeof x === 'string'
    ? x
        .replace(/[\u0000-\u001f]/g, ' ')
        .trim()
        .slice(0, max)
    : '';
}
const integer = (x) => (Number.isSafeInteger(x) && x > 0 && x < 1e9 ? x : 0);
function videoPage(s, url) {
  const site = identify(url);
  if (s.kind === 'manual') {
    if (s.n === ep) say('Каст переключён. В самом плеере выбери серию ' + pad(ep) + '.');
    return;
  }
  if (
    s.kind !== 'show' ||
    !['aj', 'y'].includes(site) ||
    !clean(s.title) ||
    s.site !== site ||
    !['aj', 'y'].includes(tab)
  )
    return;
  const aliases = Array.isArray(s.aliases)
    ? s.aliases
        .slice(0, 24)
        .map((a) => clean(a))
        .filter(Boolean)
    : [];
  const sh = { title: clean(s.title), count: Math.min(15000, integer(s.count) || 1), aliases };
  sh.originalTitle = sh.title;
  if (integer(s.year) >= 1900 && s.year <= 2100) sh.year = s.year;
  if (integer(s.mal)) sh.mal = s.mal;
  if (aliases[0]) sh.roman = aliases[0];
  sh[site === 'aj' ? 'linkAj' : 'linkY'] = url;
  if (integer(s.id))
    sh[site === 'y' && new URL(url).hostname.endsWith('yummyanime.tv') ? 'ytv' : site] = s.id;
  let p = related(project, sh)
    ? project
    : state.projects.find((x) => !x.demo && related(x, sh)) || state.projects.find((x) => related(x, sh));
  if (!p) {
    p = newProject(sh);
    state.projects.push(p);
  } else {
    const { title, count } = p.show;
    sh.aliases = [...new Set([...aliases, ...(p.show.aliases || [])])].slice(0, 24);
    Object.assign(p.show, sh, { title, count: Math.max(sh.count, count || 1) });
  }
  p.site = site;
  const linked = videoProject === p.uid;
  videoProject = p.uid;
  let n = integer(s.ep) || p.last || 1;
  const restore = pages[1].restore;
  if (restore && restore.uid === p.uid) {
    n = restore.n;
    if (s.ep) {
      pages[1].restore = null;
      if (n !== s.ep) send('episode', { tab: 1, n });
    }
  } else if (restore) pages[1].restore = null;
  if (!linked || p !== project) {
    activate(p, { fromWeb: true, n });
    if (p.demo && n === 1 && state.fetch) requestCast(true);
    return;
  }
  if (s.ep && s.ep !== ep && (!restore || n === s.ep)) setEpisode(s.ep, { sync: false });
}
function watchdog() {
  clearTimeout(deadline);
  deadline = setTimeout(() => {
    if (!busy) return;
    status('AniDB не ответила · открыть вкладку', true);
  }, 23000);
}
function needsSeasonCheck(sh) {
  return !!sh.aid && !sh.manualAid && sh.checkedAid !== sh.aid &&
    (!!sh.mal || [sh.originalTitle || sh.title, sh.roman, ...(sh.aliases || [])].some(t => seasonTitle(t).n > 1));
}
function offerCorrection(aid) {
  const p = project, n = ep;
  status('Проверь привязку сезона', true);
  popup('Нашёл другой сезон',
    '<p>Для «' + esc(p.show.title) + '» найден AniDB #' + aid + '. Сейчас привязан #' + p.show.aid +
    '. Старый каст со всеми никами останется отдельной копией в «Мои касты».</p><div class="actions">' +
    btn('keepSeason', 'check', 'Оставить текущий') + btn('fixSeason', 'refresh', 'Загрузить новый', 'primary') + '</div>');
  click('keepSeason', () => {
    closeModal();
    p.show.manualAid = true;
    save();
    if (project !== p || ep !== n) return;
    if (record.cached || record.ready || record.roles.length) status(record.source || 'Сохранено');
    else requestCast(true);
  });
  click('fixSeason', () => {
    closeModal();
    if (project !== p || ep !== n) return;
    const old = structuredClone(p);
    old.uid = crypto.randomUUID();
    old.archivedSeason = true;
    old.site = 'local';
    old.show.title += ' · копия #' + old.show.aid;
    old.show.manualAid = true;
    state.projects.push(old);
    p.episodes = {};
    p.prefer = {};
    bind(aid);
    p.show.checkedAid = aid;
    activate(p, { fromWeb: true, n, initial: true });
    save(true);
    requestCast(true);
  });
}
function requestCast(explicit = false) {
  stopDB();
  const current = job;
  const recheck = !project.demo && needsSeasonCheck(project.show);
  if (!explicit && record.cached && !recheck) return;
  status('Ищу серию в AniDB…', false, true);
  prepareTimer = setTimeout(
    async () => {
      let aid = integer(project.show.aid);
      if (!aid || recheck) {
        status('Сверяю название с AniDB…', false, true);
        const sh = project.show;
        try {
          aid = await ask('lookup', lookupArgs(sh));
        } catch { aid = 0; }
        if (current !== job) return;
        if (!integer(aid)) {
          status('Выбери сезон AniDB вручную', true);
          if (explicit) sourceDialog();
          return;
        }
        if (recheck && aid !== sh.aid) {
          if (modal.open) return status('Проверь сезон · нажми обновить', true);
          return offerCorrection(aid);
        }
        sh.aid = sh.checkedAid = aid;
        save();
        if (recheck && !explicit && (record.cached || record.ready || record.roles.length))
          return status(record.source || 'Сохранено');
      }
      loadDB(aid, integer(project.map[ep]), explicit);
    },
    explicit ? 0 : 450,
  );
}
function loadDB(aid, eid, explicit = false) {
  pending = { aid, eid, uid: project.uid, n: ep, explicit };
  const url = roots.db + (eid ? 'episode/' + eid : 'anime/' + aid);
  status(eid ? 'Читаю каст серии ' + pad(ep) + '…' : 'Загружаю список серий…', false, true);
  watchdog();
  navigate(url, false);
}
function rolesFrom(rows) {
  const items = new Map();
  if (!Array.isArray(rows)) return [];
  for (const r of rows.slice(0, 900)) {
    const id = integer(r?.id),
      name = clean(r?.name, 120);
    if (!id || !name || items.has(id)) continue;
    const photo = clean(r.photo, 300);
    items.set(id, {
      id,
      name,
      orig: name,
      voice: clean(r.voice, 100),
      gender: aniCueTraits.gender(r.gender),
      type: aniCueTraits.roleType(r.type),
      photo: /^https:\/\/cdn\.anidb\.net\/images\/main\/\d+\.(gif|jpe?g|png|webp|avif)$/i.test(photo)
        ? photo
        : '',
    });
  }
  return [...items.values()];
}
function merge(pool, incoming) {
  let added = 0;
  for (const r of incoming) {
    const old = pool.find((q) => matchRole(q, r));
    if (!old) {
      pool.push({ ...r });
      added++;
    } else {
      if (!old.photo && r.photo) old.photo = r.photo;
      if (!old.voice && r.voice) old.voice = r.voice;
      if (!old.id && r.id) old.id = r.id;
      cast.fillTraits(old, r);
    }
  }
  return added;
}
function importRoles(roles, source, eid = 0) {
  stopDB();
  if (!roles.length) {
    status('На странице нет ролей · открыть AniDB', true);
    return;
  }
  portraits.pagePhotos(roles);
  merge(project.pool, roles);
  for (const r of roles) {
    const season = project.pool.find((x) => matchRole(x, r));
    if (season) {
      r.photo ||= season.photo;
      r.voice ||= season.voice;
      cast.fillTraits(r, season);
    }
  }
  if (state.auto) carry(roles);
  const added = merge(record.roles, roles);
  if (eid) project.map[ep] = eid;
  record.source = source;
  record.ready = true;
  record.cached = true;
  record.at = Date.now();
  if (eid) record.eid = eid;
  project.demo = false;
  save(true);
  heading();
  const field = document.activeElement,
    focused = field?.closest('#roleList .role')?.dataset.index;
  renderCast();
  status(source + ' · добавлено ролей — ' + added);
  if (focused != null)
    $('#roleList .role[data-index="' + focused + '"] input')?.focus({ preventScroll: true });
  if (tab === 'home') recent();
}
function bind(aid) {
  if (!integer(aid)) return;
  if (project.show.aid !== aid) {
    project.pool = [];
    project.map = {};
    for (const rec of Object.values(project.episodes)) rec.cached = false;
  }
  project.show.aid = aid;
  save();
  updateProgress();
}
function idFromURL(url, kind) {
  try {
    const u = new URL(url);
    if (identify(url) !== 'db') return 0;
    const parts = u.pathname.split('/');
    return integer(
      +(parts[1] === kind
        ? parts[2]
        : u.searchParams.get('show') === kind
          ? u.searchParams.get(kind === 'anime' ? 'aid' : 'eid')
          : 0),
    );
  } catch {
    return 0;
  }
}
function dbPage(s, url) {
  if (s.kind !== 'db' || identify(url) !== 'db') return;
  const aid = idFromURL(url, 'anime'),
    eid = idFromURL(url, 'episode');
  const want = pending;
  const matched =
    want &&
    want.uid === project.uid &&
    want.n === ep &&
    (want.eid ? want.eid === eid : aid && aid === want.aid);
  if (!matched && !s.forced) {
    // Lazy images can arrive after the initial role import has finished.
    if (!s.gate && ((eid && (eid === record.eid || eid === project.map[ep])) ||
        (aid && aid === project.show.aid))) {
      const rows = rolesFrom(s.roles);
      portraits.pagePhotos(rows);
      cast.enrich(rows);
    }
    return;
  }
  clearTimeout(deadline);
  if (s.gate) {
    status('Проверка AniDB · открыть вкладку', true);
    return;
  }
  if (!aid && !eid) {
    status('Открой сезон или серию в AniDB', true);
    return;
  }
  const roles = rolesFrom(s.roles);
  if (eid) {
    if (!roles.length) {
      status('Нет списка ролей · открыть AniDB', true);
      return;
    }
    if (!matched && project.map[ep] !== eid) {
      const old = project.uid,
        n = ep;
      popup(
        'Привязать страницу серии?',
        `<p>Добавить роли из AniDB #${eid} в «${esc(project.show.title)}», серия ${pad(ep)}? Текущие ники останутся на месте.</p><div class="actions">${btn('accept', 'link', 'Добавить роли', 'primary')}</div>`,
      );
      click('accept', () => {
        closeModal();
        if (old === project.uid && n === ep) importRoles(roles, 'AniDB · серия ' + pad(ep), eid);
      });
      return;
    }
    importRoles(roles, 'AniDB · серия ' + pad(ep), eid);
    return;
  }
  const apply = () => {
    if (!matched) project.show.manualAid = true;
    bind(aid);
    portraits.pagePhotos(roles);
    merge(project.pool, roles);
    for (const [k, v] of Object.entries(s.eps || {}).slice(0, 15000)) {
      if (/^\d+$/.test(k) && +k > 0 && +k <= 15000 && integer(v)) {
        project.map[+k] = v;
        project.show.count = Math.max(+k, project.show.count || 1);
      }
    }
    save();
    heading();
    const id = integer(project.map[ep]);
    if (!id) {
      status(project.pool.length ? 'Выбери роли из списка сезона' : 'Найди серию во вкладке AniDB', true);
      return;
    }
    pending = null;
    const current = job;
    status('Нашёл серию ' + pad(ep) + ' · загружаю каст…', false, true);
    prepareTimer = setTimeout(() => {
      if (job === current) loadDB(aid, id, !!want?.explicit);
    }, 1550);
  };
  if (!matched && aid !== project.show.aid) {
    popup(
      'Связать сезон?',
      `<p>Использовать «${esc(s.title) || 'AniDB #' + aid}» для проекта «${esc(project.show.title)}»? Ники и свои роли сохранятся.</p><div class="actions">${btn('accept', 'link', 'Привязать', 'primary')}</div>`,
    );
    click('accept', () => {
      closeModal();
      apply();
    });
  } else apply();
}
function sourceDialog() {
  const a = project.show.aid,
    s = project.show;
  popup(
    'Каст из AniDB',
    `<p>${esc(s.title)} · серия ${pad(ep)}${a ? ' · AniDB #' + a : ''}</p>
 <label class="field">Ссылка на сезон или серию, ID аниме или название${input('dbquery', 'https://anidb.net/anime/…', a ? String(a) : s.roman || s.title, 500)}</label>
 <div class="row">${btn('dbfind', 'search', 'Найти в AniDB', 'secondary')}${btn('dbuse', 'link', 'Загрузить каст', 'primary')}</div>
 <p class="note">Открой нужный сезон или серию во вкладке AniDB и нажми «Забрать каст». Если есть проверка сайта, пройди её в этой же вкладке.</p>
 <div class="opts">${btn('tabDB', 'external', 'Открыть вкладку AniDB')}${btn('pickSeason', 'users', 'Выбрать роли сезона · ' + project.pool.length)}${a ? btn('backupCast', 'download', 'Взять роли сезона из архива AniMap') : ''}${btn('htmlCast', 'folder', 'Открыть HTML серии или XML AniDB')}</div>`,
    true,
  );
  click('dbfind', () => {
    let q = el('dbquery').value.trim();
    closeModal();
    stopDB();
    status();
    if (/^\d+$/.test(q)) q = project.show.roman || project.show.title;
    search(q, 'db');
  });
  click('dbuse', () => {
    const text = el('dbquery').value.trim();
    const aid = /^\d+$/.test(text) ? integer(+text) : idFromURL(text, 'anime'),
      eid = idFromURL(text, 'episode');
    if (!aid && !eid) return el('dbfind').click();
    closeModal();
    stopDB();
    if (eid) loadDB(project.show.aid || 0, eid, true);
    else {
      project.show.manualAid = true;
      bind(aid);
      loadDB(aid, 0, true);
    }
  });
  el('dbquery').onkeydown = (e) => {
    if (e.key === 'Enter') el('dbuse').click();
  };
  click('tabDB', () => {
    closeModal();
    dbTab();
  });
  click('backupCast', async () => {
    const uid = project.uid,
      button = el('backupCast');
    button.disabled = true;
    button.innerHTML = loader + 'Читаю XML AniDB…';
    try {
      const xml = await ask('archive', { aid: a });
      if (!button.isConnected || !modal.open || project.uid !== uid) return;
      if (!xml) throw Error('Архив не ответил. Можно открыть свой XML или HTML.');
      stopDB();
      const rows = xmlData(xml);
      save();
      closeModal();
      if (rows.length) importRoles(rows, 'AniDB · XML из AniMap');
      else {
        status('Выбери роли из списка сезона', true);
        addDialog();
      }
    } catch (e) {
      errorText(e.message);
    } finally {
      button.innerHTML = 'Взять роли сезона из архива AniMap';
      button.disabled = false;
    }
  });
  click('pickSeason', () => addDialog());
  click('htmlCast', () => el('castFile').click());
}
click('sync', () => requestCast(true));
click('source', sourceDialog);
click('dbStatus', () => {
  if (warning && hint.includes('списка сезона')) return addDialog();
  if (project.demo && ep === 1 && !warning && !busy) return requestCast(true);
  if (warning && pages[2].url && !hint.includes('Выбери сезон')) dbTab();
  else sourceDialog();
});
function xmlData(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml'),
    root = doc.documentElement;
  if (root.nodeName !== 'anime' || doc.querySelector('parsererror')) throw Error('Нужен XML тайтла AniDB.');
  const aid = integer(+root.getAttribute('id'));
  if (project.show.aid && aid && project.show.aid !== aid)
    throw Error('У файла другой ID AniDB. Проверь сезон.');
  const rows = [],
    pool = [];
  for (const node of doc.querySelectorAll('characters > character')) {
    const name = node.querySelector('name')?.textContent?.trim(),
      picture = node.querySelector('picture')?.textContent?.trim();
    const entry = {
      id: +node.getAttribute('id'),
      ...aniCueTraits.xmlTraits(node),
      name,
      photo: picture ? 'https://cdn.anidb.net/images/main/' + picture : '',
      voice: node.querySelector('seiyuu')?.textContent || '',
    };
    pool.push(entry);
    if (
      (node.querySelector('episodes')?.textContent || '').split(/[,;]+/).some((range) => {
        const m = range.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
        return m && +m[1] <= ep && ep <= +(m[2] || m[1]);
      })
    )
      rows.push(entry);
  }
  if (!pool.length) throw Error('В файле нет списка персонажей.');
  if (aid) bind(aid);
  for (const entry of doc.querySelectorAll('episodes > episode')) {
    const number = entry.querySelector('epno')?.textContent?.trim(),
      id = integer(+entry.getAttribute('id'));
    if (id && /^\d+$/.test(number) && +number > 0 && +number <= 15000) project.map[+number] ??= id;
  }
  merge(project.pool, rolesFrom(pool));
  cast.enrich(project.pool);
  if (portraits.fromProject(project)) renderCast();
  return rolesFrom(rows);
}
el('castFile').onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    if (f.size > 16e6) throw Error('Файл больше 16 МБ.');
    const uid = project.uid,
      n = ep,
      text = subtitleText(await f.arrayBuffer());
    if (uid !== project.uid || ep !== n) return;
    let rows;
    if (/\.xml$/i.test(f.name)) {
      rows = xmlData(text);
      if (!rows.length && project.pool.length) {
        save();
        closeModal();
        return addDialog();
      }
    } else {
      const template = document.createElement('template');
      template.innerHTML = text;
      const data = window.aniCueExtract(template.content, 'https://anidb.net/episode/1');
      rows = rolesFrom(data.roles);
      if (
        template.content.querySelector('a[href*="/episode/"]') &&
        template.content.querySelectorAll('tr a[href*="/episode/"]').length > 5
      ) {
        merge(project.pool, rows);
        save();
        closeModal();
        return addDialog();
      }
    }
    if (!rows.length) throw Error('В файле нет персонажей этой серии.');
    closeModal();
    importRoles(rows, 'AniDB · из файла');
  } catch (err) {
    errorText(err.message);
  }
};
click('options', () => {
  popup(
    'Проект',
    `<label class="field">Название на скрине${input('projectName', 'Название аниме', project.show.title, 170)}</label>
 <div class="opts">${btn('dbOptions', 'link', 'Каст из AniDB')}${btn('refreshPortraits', 'image', 'Обновить портреты')}${btn('reuse', 'users', 'Перенести ники из прошлых серий')}${btn('copyPrevious', 'copy', 'Добавить роли прошлой серии')}${btn('another', 'plus', 'Создать новый проект')}</div>
 <div class="actions">${btn('rename', 'check', 'Сохранить', 'primary')}</div>`,
  );
  click('rename', () => {
    const name = el('projectName').value.trim();
    if (!name) return errorText('Введи название.');
    project.show.title = name;
    closeModal();
    updated();
    heading();
    recent();
  });
  el('refreshPortraits').disabled = !record.roles.length;
  click('refreshPortraits', async () => {
    closeModal();
    say('Проверяю портреты…');
    await portraits.repair(true);
  });
  click('dbOptions', sourceDialog);
  click('another', () => createDialog());
  click('reuse', () => {
    const count = carry(record.roles);
    closeModal();
    updated();
    renderCast();
    say('Перенесено ников — ' + count);
  });
  el('copyPrevious').disabled = !project.episodes[ep - 1]?.roles?.length;
  click('copyPrevious', () => {
    const added = merge(record.roles, project.episodes[ep - 1].roles);
    closeModal();
    updated();
    renderCast();
    say('Добавлено ролей — ' + added);
  });
});
// Ship the notes with the app so an offline or manual update also gets them.
const releaseNotes = {
  '2.1.6': [
    ['screen', 'Звук для Discord', 'Если зрители видят видео, но не слышат его, включи «Звук для Discord» в настройках AniCue. Полностью закрой программу и открой снова.'],
    ['check', 'Проверка сигнала', 'Запусти видео и нажми «Проверить звук окна» в настройках. Если Windows слышит видео, заново начни показ окна AniCue в Discord со звуком.'],
  ],
  '2.1.5': [
    ['image', 'Портреты в старых кастах', 'Для «Токийского гуля» добавлены запасные ссылки. Открой сохранённую серию, чтобы загрузить пропущенные фото.'],
    ['users', 'Картинки из AniDB', 'Если ссылка устарела, AniCue может взять новую с открытой страницы. Ники и выбранные вручную фото сохранятся.'],
    ['download', 'Запасное подключение', 'Если архив персонажей не отвечает, AniCue попробует загрузить его через встроенный браузер. Через «⋯ → Обновить портреты» можно повторить проверку.'],
  ],
  '2.1.4': [
    ['filters', 'Фильтры каста', 'Выбери тип роли и пол вместе. Например, «Второстепенные» и «Женские». В списке сезона можно добавить всех найденных разом.'],
    ['image', 'Скрин без лишних надписей', 'На картинке остались тайтл, серия, персонажи и ники. В предпросмотре можно скрыть свободные роли. Фильтры списка на скрин не влияют.'],
    ['panel', 'Удобнее в маленьком окне', 'Потяни за край панели, чтобы изменить её ширину. В узком окне кнопка «Каст» переключает между видео и ролями.'],
    ['download', 'Обновление на виду', 'Когда выйдет новая версия, под верхней панелью появится кнопка «Обновить».'],
  ],
};
const updater = { status: 'idle', version: '', current: '', requested: false, percent: 0, later: '' };
function whatsNew(automatic = false) {
  const version = updater.current, notes = releaseNotes[version];
  if (!notes || (automatic && modal.open)) return;
  const seen = 'anicue.notes.' + version;
  if (automatic) {
    try { if (localStorage.getItem(seen)) return; } catch {}
  }
  popup('Что нового в AniCue ' + version,
    `<div id="releaseNotes">${notes.map(([icon, title, text]) =>
      `<div><span>${ic(icon, 20)}</span><div><h3>${esc(title)}</h3><p>${esc(text)}</p></div></div>`
    ).join('')}</div>${btn('gotIt', 'check', 'Понятно', 'primary full')}`);
  click('gotIt', closeModal);
  try { localStorage.setItem(seen, '1'); } catch {}
}
function banner() {
  const { status, version, percent, later } = updater;
  const downloading = status === 'downloading', ready = status === 'ready';
  const retry = status === 'error', checking = status === 'checking';
  const visible = version && version !== later && (status === 'available' || downloading || ready || retry || checking);
  const strip = el('updateBanner');
  if (visible) {
    const message = retry ? `Не удалось обновить AniCue до ${version}`
      : checking ? 'Проверяю обновление…'
      : downloading ? `Скачиваю AniCue ${version} · ${percent}%`
      : ready ? `AniCue ${version} готова к установке` : `Вышла новая версия AniCue ${version}`;
    if (el('bannerMessage').textContent !== message) el('bannerMessage').textContent = message;
    el('bannerUpdate').textContent = retry ? 'Повторить' : ready ? 'Установить' : 'Обновить';
    el('bannerUpdate').disabled = checking;
  }
  if (strip.hidden !== !visible) {
    strip.hidden = !visible;
    bounds();
  }
}
click('bannerLater', () => {
  updater.later = updater.version;
  banner();
});
click('bannerUpdate', () => {
  if (updater.status === 'error') return checkUpdate();
  popup('Обновить AniCue?',
    `<div id="updateStatus" role="status"></div>
     <p id="restartNote">AniCue сохранит каст и перезапустится. Видео и субтитры с диска нужно будет открыть заново.</p>
     <div class="actions">${btn('postpone', 'left', 'Позже', 'flat')}${btn('updateAction', 'download', 'Обновить и перезапустить', 'primary')}</div>`);
  click('postpone', closeModal);
  connectUpdateAction();
});
function renderUpdate() {
  const { status, version, percent, requested } = updater;
  const found = ['available','downloading','ready'].includes(status);
  el('settings').classList.toggle('hasUpdate', found);
  el('settings').title = found ? 'Доступна AniCue ' + version : 'Настройки и перенос данных';
  banner();
  const label = el('updateStatus'), action = el('updateAction');
  if (!label || !action) return;
  const text = {
    idle: 'Автопроверка выключена',
    checking: 'Проверяю GitHub…',
    current: 'Установлена последняя версия',
    available: 'Доступна версия ' + version,
    downloading: percent < 100 ? 'Скачиваю ' + version + ' · ' + percent + '%' : 'Проверяю установщик…',
    ready: 'Версия ' + version + ' готова',
    saving: 'Сохраняю каст…',
    installing: 'Перезапускаю AniCue…',
    error: updater.message || 'Не удалось проверить обновления',
  };
  label.textContent = text[status];
  label.classList.toggle('danger', status === 'error');
  action.textContent = requested ? 'Обновляю…' : found ? 'Обновить и перезапустить' : 'Проверить сейчас';
  action.classList.toggle('primary', found);
  action.classList.toggle('secondary', !found);
  action.disabled = requested || ['checking','saving','installing'].includes(status);
  el('restartNote').hidden = !found;
}
function checkUpdate() {
  if (!updater.current || !['idle','current','available','error'].includes(updater.status)) return;
  updater.status = 'checking';
  renderUpdate();
  send('checkUpdate');
}
function downloadUpdate() {
  if (updater.status !== 'available') return;
  updater.status = 'downloading';
  updater.percent = 0;
  renderUpdate();
  send('downloadUpdate');
}
function updateEvent(v) {
  if (v.event === 'updateProgress') {
    if (updater.status === 'downloading') updater.percent = v.percent;
    renderUpdate();
    return;
  }
  updater.status = v.status;
  // Keep the retry visible if a known update failed during prefetch. A failed
  // background check with no previously discovered version stays unobtrusive.
  if (v.status !== 'error') updater.version = v.version || '';
  updater.message = v.message;
  if (v.status === 'error') updater.requested = false;
  renderUpdate();
  if (v.status === 'available') {
    if (state.checkUpdates !== false && state.prefetchUpdates) downloadUpdate();
  }
  if (v.status === 'ready' && updater.requested) installUpdate();
}
async function installUpdate() {
  if (updater.status !== 'ready' || !updater.requested || !modal.open || !el('updateAction')) return;
  updater.status = 'saving';
  renderUpdate();
  if (el('team')) readPrefs();
  const stamp = revision;
  const saved = await flush();
  if (!saved || revision !== stamp || !updater.requested) {
    updater.requested = false;
    updater.status = 'ready';
    renderUpdate();
    if (!saved) errorText('Не удалось сохранить каст. Обновление отложено.');
    else if (revision !== stamp) errorText('Каст изменился. Нажми «Обновить» ещё раз.');
    return;
  }
  updater.status = 'installing';
  renderUpdate();
  send('installUpdate', { version: updater.version });
}
function readPrefs() {
  state.ytv = el('ySite').value === 'tv';
  state.team = el('team').value.trim();
  state.only = el('assigned').checked;
  state.auto = el('auto').checked;
  state.fetch = el('fetch').checked;
  if (!state.fetch) {
    stopDB();
    status();
  }
}
function setupUpdateControls() {
  const auto = el('checkUpdates'), prefetch = el('prefetchUpdates');
  auto.checked = state.checkUpdates !== false;
  prefetch.checked = !!state.prefetchUpdates;
  prefetch.disabled = !auto.checked;
  auto.onchange = prefetch.onchange = () => {
    prefetch.disabled = !auto.checked;
    state.checkUpdates = auto.checked;
    state.prefetchUpdates = prefetch.checked;
    save(true);
    if (state.checkUpdates && state.prefetchUpdates && updater.status === 'available') downloadUpdate();
    else if (state.checkUpdates && ['idle','error'].includes(updater.status)) checkUpdate();
  };
  connectUpdateAction();
}
function connectUpdateAction() {
  closeAction = () => { updater.requested = false; };
  click('updateAction', () => {
    if (!['available','downloading','ready'].includes(updater.status)) return checkUpdate();
    updater.requested = true;
    renderUpdate();
    if (updater.status === 'ready') installUpdate();
    else downloadUpdate();
  });
  renderUpdate();
}
const audioMode = { active: false, requested: false, saving: false, checking: false, result: '' };
function drawShareAudio() {
  const box = el('shareAudio');
  if (!box) return;
  box.checked = audioMode.requested;
  box.disabled = audioMode.saving || audioMode.checking;
  const pending = audioMode.requested !== audioMode.active;
  const hint = el('shareAudioStatus');
  hint.textContent = pending
    ? 'Настройка сохранена. Полностью закрой AniCue и открой снова. Затем заново начни показ окна в Discord.'
    : audioMode.active
      ? 'Режим включён. В Discord выбери окно AniCue и включи передачу звука.'
      : 'Если зрители не слышат видео, включи режим и перезапусти AniCue.';
  hint.dataset.state = pending ? 'pending' : audioMode.active ? 'on' : 'off';
  el('checkAudio').disabled = audioMode.checking || audioMode.saving || pending;
  el('audioResult').textContent = audioMode.checking
    ? 'Проверяю звук окна… Не ставь видео на паузу.' : audioMode.result;
}
async function setShareAudio(enabled) {
  audioMode.saving = true;
  audioMode.result = '';
  el('shareAudio').disabled = true;
  el('checkAudio').disabled = true;
  if (await ask('shareAudio', { enabled }, 5000).catch(() => false))
    audioMode.requested = enabled;
  else audioMode.result = 'Не удалось сохранить настройку. Попробуй ещё раз.';
  audioMode.saving = false;
  drawShareAudio();
}
async function checkWindowAudio() {
  if (audioMode.checking) return;
  audioMode.checking = true;
  drawShareAudio();
  const frames = await ask('checkAudio', {}, 12000).catch(() => null);
  audioMode.result = !Number.isSafeInteger(frames)
    ? 'Проверка недоступна на этом устройстве. Проверь вывод звука в Windows.'
    : frames > 0
      ? 'Windows слышит звук окна. Проверь у зрителя, слышно ли видео в Discord.'
      : 'Windows не слышит окно. Включи видео со звуком и повтори проверку.';
  audioMode.checking = false;
  drawShareAudio();
}
function settings() {
  popup(
    'Настройки',
    `<label class="field">Подпись на скрине${input('team', 'Название команды', state.team, 60)}</label>
 <label class="field">Сайт для поиска YummyAnime<select id="ySite"><option value="me">old.yummyani.me</option><option value="tv" ${state.ytv ? 'selected' : ''}>yummyanime.tv</option></select></label>
 <div class="opts"><label class="row"><input type="checkbox" id="fetch" ${state.fetch ? 'checked' : ''}>Искать каст в AniDB при выборе серии</label>
 <label class="row"><input type="checkbox" id="auto" ${state.auto ? 'checked' : ''}>Переносить ники из прошлых серий</label>
 <label class="row"><input type="checkbox" id="assigned" ${state.only ? 'checked' : ''}>Показывать на скрине только назначенные роли</label></div>
 <div class="actions">${btn('savePrefs', 'check', 'Сохранить', 'primary')}</div>
 <section id="soundSharing">
   <label class="row"><input type="checkbox" id="shareAudio" aria-describedby="shareAudioStatus">Звук для Discord</label>
   <div id="shareAudioStatus" class="note" role="status"></div>
   <div class="note">Экспериментальный режим запускает аудиослужбу внутри процесса WebView2 без отдельной изоляции. Включай только при проблемах со звуком.</div>
   <div class="note">Запусти видео со звуком перед проверкой. Она займёт 4 секунды.</div>
   ${btn('checkAudio', 'screen', 'Проверить звук окна', 'secondary small')}
   <div id="audioResult" class="note" role="status"></div>
 </section>
 <section id="updates">
   <h3>Обновления <span>AniCue ${esc(updater.current)}</span></h3>
   ${releaseNotes[updater.current] ? btn('whatsNew', 'spark', 'Что нового в этой версии', 'flat small') : ''}
   <div class="opts">
     <label class="row"><input type="checkbox" id="checkUpdates">Проверять при запуске и каждые 6 часов</label>
     <label class="row"><input type="checkbox" id="prefetchUpdates">Скачивать заранее</label>
   </div>
   <div id="updateStatus" role="status"></div>
   <button id="updateAction" class="full secondary">Проверить сейчас</button>
   <div id="restartNote" class="note" hidden>Перед установкой AniCue сохранит каст. Видео и субтитры с диска нужно будет открыть заново.</div>
 </section>
 <h3>Перенос из AniCue 1.0</h3><p>${legacy ? 'Нашёл проектов — ' + legacy.projects.length + '. Их можно добавить отдельными копиями.' : 'На этом компьютере не нашёл данных версии 1.0.'}</p>
 ${legacy ? btn('importOld', 'folder', 'Импортировать проекты', 'menu') : ''}
 <p class="note">При поиске на AnimeJoy название также отправляется на yummyanime.tv. Если AnimeJoy недоступен, откроется YummyAnime.</p>
 <p class="note">Windows x64 · Rust + WebView2</p>`,
  );
  drawShareAudio();
  el('shareAudio').onchange = e => setShareAudio(e.target.checked);
  click('checkAudio', checkWindowAudio);
  setupUpdateControls();
  click('whatsNew', () => {
    // Keep unsaved settings intact while reading the notes.
    const notes = el('notesInSettings');
    if (notes) {
      notes.remove();
      el('whatsNew').setAttribute('aria-expanded', 'false');
      return;
    }
    el('whatsNew').setAttribute('aria-expanded', 'true');
    el('whatsNew').insertAdjacentHTML('afterend',
      `<div id="notesInSettings">${releaseNotes[updater.current].map(([,title,text]) =>
        `<p><b>${esc(title)}</b><br>${esc(text)}</p>`).join('')}</div>`);
  });
  click('savePrefs', () => {
    readPrefs();
    save(true);
    closeModal();
  });
  click('importOld', () => {
    let n = 0;
    for (const old of legacy.projects) {
      if (state.projects.some((p) => p.fromV1 === old.uid)) continue;
      const p = structuredClone(old);
      p.fromV1 = p.uid;
      p.uid = crypto.randomUUID();
      p.updated = Date.now();
      state.projects.push(p);
      n++;
    }
    save(true);
    recent();
    library();
    if (!n) el('modalError').textContent = 'Эти проекты уже перенесены.';
  });
}
click('settings', settings);
click('help', () =>
  popup(
    'Как собрать каст',
    `<h3>1. Найди тайтл</h3><p>На стартовой странице выбери сайт, введи название и нажми Enter. На сайте открой тайтл, серию и дорожку с субтитрами. Если номер скрыт внутри плеера, переключи каст справа вручную.</p>
 <h3>2. Сверь персонажей</h3><p>Для нового тайтла AniCue ищет сезон по справочнику названий. Если автоматический поиск не сработал, открой AniDB, найди сезон или страницу серии и нажми «Забрать каст». Номер справа должен совпасть с серией.</p>
 <h3>3. Назначь актёров</h3><p>Выбери тип роли и пол или нажми «Без ника». Лупа ищет по имени и нику. Впиши ник и нажми Enter для перехода к следующей видимой роли. Нажми на имя персонажа для правки.</p>
 <h3>4. Отправь картинку</h3><p>Фильтры в списке на картинку не влияют. Чтобы скрыть свободные роли, включи «Только с никами» в предпросмотре. Нажми «Скопировать каст» и вставь картинку в чат через Ctrl + V.</p>
 <h3>Свои файлы</h3><p>Для видео с диска открой свой проект. Субтитры можно перетащить в плеер. Если в них есть имена, рядом с таймингом появится кнопка выбора ролей.</p>`,
  ),
);
// The header is the native drag area. On older WebView2 builds ask
// the host to move the window only after actual pointer movement.
function frameState(maximized) {
  const b = el('winMax');
  b.title = maximized ? 'Восстановить' : 'Развернуть';
  b.setAttribute('aria-label', b.title);
  if (b.dataset.maximized === String(maximized)) return;
  b.dataset.maximized = String(maximized);
  b.innerHTML = ic(maximized ? 'restore' : 'maximize');
}
function frameControls(boot) {
  frameState(!!boot.maximized);
  const header = $('header');
  const command = (action) => send('window', { action });
  click('winMin', () => command('minimize'));
  click('winMax', () => command('maximize'));
  click('winClose', () => command('close'));
  if (boot.drag) {
    header.classList.add('draggable');
    return;
  }
  let origin;
  header.addEventListener('mousedown', (e) => {
    origin = e.button === 0 && !e.target.closest('button') ? [e.screenX, e.screenY] : null;
  });
  header.addEventListener('dblclick', (e) => {
    if (e.button === 0 && !e.target.closest('button')) command('maximize');
  });
  window.addEventListener('mousemove', (e) => {
    if (!(e.buttons & 1)) origin = null;
    if (origin && Math.hypot(e.screenX - origin[0], e.screenY - origin[1]) >= 4) {
      origin = null;
      command('drag');
    }
  });
  window.addEventListener('mouseup', () => (origin = null));
}
let shield = { enabled: true, ready: false };
function shieldState(status) {
  shield = status;
  const b = el('shield');
  const ok = status.enabled && (!status.ready || status.extension || status.network);
  const mode = !status.enabled
    ? 'Выключена'
    : !status.ready
      ? 'Включена'
      : status.extension
        ? 'uBlock Origin Lite'
        : status.network
          ? 'Фильтры AniCue'
          : status.cosmetic
            ? 'Только скрытие баннеров'
            : 'Недоступна';
  b.dataset.state = ok ? 'on' : status.enabled ? 'warn' : 'off';
  b.title = 'Блокировка рекламы · ' + mode;
  b.setAttribute('aria-label', b.title);
  b.innerHTML = ic(status.enabled ? 'shield' : 'shieldOff', 21);
  b.disabled = false;
  if (status.failed) say('WebView2 не смог переключить блокировку.', true);
  else if (status.saved === false) say('Не удалось сохранить настройку блокировки.', true);
  else if (status.changed) say(status.enabled ? b.title : 'Блокировка рекламы выключена');
}
click('shield', () => {
  const { enabled, extension, network, ready, cosmetic } = shield;
  const description = !enabled
    ? 'Блокировка выключена.'
    : !ready
      ? 'При открытии сайта AniCue запустит uBlock Origin Lite и встроенные фильтры. Если расширение недоступно, останутся фильтры AniCue.'
      : extension
        ? 'uBlock Origin Lite включён.' +
          (network ? ' Фильтры AniCue дополнительно блокируют рекламные запросы.' : '')
        : network
          ? 'WebView2 не подключил uBlock Origin Lite. Работают встроенные фильтры AniCue.'
          : cosmetic
            ? 'Доступно только скрытие рекламных блоков на странице.'
            : 'WebView2 не смог включить фильтры.';
  const label = (enabled ? 'Выключить' : 'Включить') + (ready ? ' и обновить' : '');
  popup(
    'Блокировка рекламы',
    `
    <div class="shield-info ${el('shield').dataset.state}">${ic(enabled ? 'shield' : 'shieldOff', 25)}<span>AnimeJoy и YummyAnime</span></div>
    <p>${description}</p>
    ${ready ? '<p class="note">Страница с плеером перезагрузится. Позиция видео может сброситься.</p>' : ''}
    <div class="actions">${btn('shieldCancel', 'left', 'Назад', 'secondary')}${btn('shieldToggle', enabled ? 'shieldOff' : 'shield', label, 'primary')}</div>`,
  );
  click('shieldCancel', closeModal);
  click('shieldToggle', () => {
    closeModal();
    el('shield').disabled = true;
    send('shield', { enabled: !enabled });
  });
});
function receive({ data: v }) {
  if (!v || typeof v !== 'object') return;
  if (v.event === 'portraitCached') return portraits.cached(v.url);
  if (v.event === 'update' || v.event === 'updateProgress') return updateEvent(v);
  if (v.event === 'window') return frameState(!!v.maximized);
  if (v.event === 'shield') return shieldState(v);
  if (v.event === 'reply') {
    const cb = requests.get(v.id);
    requests.delete(v.id);
    cb?.(v.data);
    return;
  }
  if (v.event === 'closing') {
    if (!state || !revision) return send('bye');
    flush().then((ok) => {
      if (ok) send('bye');
      else {
        send('stay');
        popup(
          'Не удалось сохранить',
          `<p>Проверь место на диске и закрой окно ещё раз. При выходе без сохранения последние изменения могут пропасть.</p><div class="actions">${btn('again', 'left', 'Вернуться', 'secondary')}${btn('exit', 'close', 'Выйти без сохранения', 'primary')}</div>`,
        );
        click('again', closeModal);
        click('exit', () => send('exit'));
      }
    });
    return;
  }
  if (v.event === 'error') {
    say('Не удалось выполнить команду браузера.', true);
    return;
  }
  const p = pages[v.tab];
  if (!p) return;
  if (v.event === 'blocked') {
    if (pane() === v.tab) say('Ссылка ведёт за пределы поддерживаемых сайтов.');
    return;
  }
  if (v.event === 'history') {
    Object.assign(p, { url: v.url, back: v.back, forward: v.forward });
  }
  if (v.event === 'loading') {
    p.nav = v.nav;
    p.data = null;
    if (v.tab === 2) p.uid = project.uid;
    if (v.tab === 1) {
      videoProject = '';
      trackVideo(v.url);
      if (['aj','y'].includes(tab) && identify(v.url) !== tab) switchTab(identify(v.url));
    }
    p.url = v.url;
    p.loading = true;
    p.error = false;
  }
  if (v.event === 'loaded') {
    if (v.cancelled || (v.nav && v.nav !== p.nav)) return;
    if (v.nav || p.url === v.url || !p.url) {
      p.loading = false;
      p.error = !v.ok;
      if (v.tab === 1) clearTimeout(p.timer);
    }
    if (v.tab === 1 && !v.ok && (v.nav || p.url === v.url)) openAlternative(true);
    if (v.tab === 2 && !v.ok && pending && p.url === v.url && !p.data?.gate)
      status('Не удалось открыть AniDB · повторить', true);
  }
  if (v.event === 'page') {
    if (!v.page || !identify(v.url)) return;
    if (v.tab === 1 && p.url && identify(p.url) !== identify(v.url)) return;
    p.url = v.url;
    p.data = v.page;
    if (v.tab === 1) {
      if (identify(v.url) === 'aj') {
        if (v.page.kind === 'unavailable') return openAlternative(true);
        if (v.page.kind === 'show') {
          clearTimeout(p.timer);
          prepareAlternative(v.page.title, integer(v.page.year));
        }
      }
      if (!modal.open) videoPage(v.page, v.url);
    } else dbPage(v.page, v.url);
  }
  if (pane() === v.tab) bar();
}
async function start() {
  if (!channel) {
    el('title').textContent = 'Запусти AniCue.exe';
    return;
  }
  channel.addEventListener('message', receive);
  const boot = await ask('init');
  portraits.configure(boot.bundledPortraits);
  updater.current = boot.version || '';
  cast.init();
  panel.draw();
  frameControls(boot);
  shieldState(boot.shield || shield);
  legacy = boot.legacy;
  if (boot.broken) {
    el('title').textContent = 'Не удалось прочитать studio.json';
    el('websiteInfo').textContent = 'Проверь файлы проекта в %LOCALAPPDATA%\\AniCue2';
    return;
  }
  audioMode.active = !!boot.shareAudio;
  audioMode.requested = !!boot.shareAudioRequested;
  if (audioMode.requested && !audioMode.active)
    audioMode.result = 'WebView2 не запустился в режиме Discord. Доступен обычный звук.';
  const demo = newProject({ ...sample.show });
  demo.episodes[1] = sample.first;
  demo.map = { 1: sample.ep.id };
  demo.demo = true;
  state = boot.state || { projects: [demo], team: '', auto: true, only: false, fetch: true, version: 2 };
  saveStatus('Сохранено');
  emptyPlayer();
  chooseProvider(state.provider === 'y' ? 'y' : 'aj');
  activate(state.projects.find((p) => p.uid === state.active) || state.projects[0], {
    fromWeb: true,
    initial: true,
  });
  switchTab('home');
  el('wave').innerHTML = Array.from({ length: 109 }, (_, i) => {
    const d = Math.abs(54 - i),
      g = (x, z) => Math.exp(-((d - x) ** 2) / (z * z));
    const a =
      (0.55 + 0.45 * Math.cos(d * 1.29)) * (64 * g(0, 7) + 42 * g(13, 5) + 18 * g(26, 9) + 7 * g(42, 8));
    return `<i style="height:${Math.round(4 + a)}px;opacity:${0.16 + 0.84 * g(0, 24)}"></i>`;
  }).join('');
  if (boot.recovered) say('Прочитал резервную копию проекта.', true);
  else if (!boot.state && legacy) settings();
  if (!boot.recovered && boot.updateResult !== false) whatsNew(true);
  if (boot.updateResult === true && !modal.open) say('AniCue обновлена до ' + updater.current);
  if (boot.updateResult === false) say('Не удалось установить обновление. Повтори в настройках.', true);
  const checkAutomatically = () => {
    if (state.checkUpdates !== false) checkUpdate();
  };
  checkAutomatically();
  setInterval(checkAutomatically, 6 * 60 * 60 * 1000);
}
start().catch((e) => {
  el('title').textContent = 'Ошибка запуска';
  errorText(e.message);
});
