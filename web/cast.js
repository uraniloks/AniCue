// View filters never reorder the episode. Editors, portraits and exports keep
// using the original role indices, even when only one person is visible.
const cast = (() => {
  const types = { main: 'Основные', second: 'Второстепенные', other: 'Эпизодические' };
  const genders = { female: 'Женские', male: 'Мужские' };
  const labels = { main: 'Основная', second: 'Второстепенная', other: 'Эпизодическая' };
  const byGender = { female: 'Женский', male: 'Мужской' };
  const fields = ['type', 'gender'];
  const unknown = { type: 'Не указана', gender: 'Не указан' };
  const filterLabels = { type: 'Тип роли', gender: 'Пол персонажа' };
  const value = (r, field) => field === 'type' ? aniCueTraits.roleType(r.type) : aniCueTraits.gender(r.gender);
  const missing = (r, field) => !value(r, field) && !r.manualTraits?.[field];
  const caption = (r) => [labels[value(r, 'type')], byGender[value(r, 'gender')]]
    .filter(Boolean).join(' · ');
  let pending = null;

  function select(prefix, field, role) {
    const type = field === 'type';
    const options = role ? (type ? labels : byGender) : (type ? types : genders);
    const first = role ? unknown[field] : type ? 'Все роли' : 'Любой пол';
    const items = Object.entries(options);
    if (!role) items.push(['unknown', type ? 'Без типа' : 'Не указан']);
    return `<label class="trait">${role ? filterLabels[field] : ''}
      <span><select id="${prefix}${type ? 'Type' : 'Gender'}" aria-label="${filterLabels[field]}">
      <option value="">${first}</option>${items.map(([id, name]) =>
        `<option value="${id}"${role && value(role, field) === id ? ' selected' : ''}>${name}</option>`
      ).join('')}</select>${ic('down', 15)}</span></label>`;
  }
  function controls(prefix, role) {
    return fields.map(field => select(prefix, field, role)).join('');
  }
  function edit(r) {
    for (const field of fields) {
      const input = el(field === 'type' ? 'editType' : 'editGender');
      if (input.value === input.dataset.initial) continue;
      (r.manualTraits ??= {})[field] = true;
      r[field] = input.value;
    }
  }
  function fillTraits(r, src) {
    let changed = false;
    for (const field of fields) {
      const info = value(src, field);
      if (info && missing(r, field)) {
        r[field] = info;
        changed = true;
      }
    }
    return changed;
  }
  function enrich(rows) {
    const map = new Map(rows.filter(r => r.id).map(r => [+r.id, r]));
    if (!map.size) return;
    let changed = false;
    for (const list of [project.pool, ...Object.values(project.episodes).map(rec => rec.roles)]) {
      for (const r of list) {
        const src = map.get(+r.id);
        if (src && fillTraits(r, src)) changed = true;
      }
    }
    if (changed) {
      save();
      apply();
      refreshCandidates();
    }
  }
  const refreshCandidates = () => el('candidates')?.dispatchEvent(new Event('traits'));
  async function loadTraits() {
    const p = project, aid = integer(+p.show.aid);
    if (!state.fetch || !aid || (pending?.p === p && pending.aid === aid)) return;
    const needs = r => r.id && fields.some(field => missing(r, field));
    if (!record.roles.some(needs) && !p.pool.some(needs)) return;
    const request = pending = { p, aid };
    const rows = await portraits.archive(aid);
    if (pending !== request) return;
    pending = null;
    if (project !== p || +p.show.aid !== aid || !state.fetch) return;
    enrich(rows);
    apply();
    refreshCandidates();
  }
  function predicate(prefix, query) {
    const type = el(prefix + 'Type')?.value || '', gender = el(prefix + 'Gender')?.value || '';
    const searchable = s => key(String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
    const q = searchable(el(query)?.value);
    const unassigned = prefix === 'cast' && el('unassigned').getAttribute('aria-pressed') === 'true';
    if (!type && !gender && !q && !unassigned) return null;
    return (r) => (!type || (value(r, 'type') || 'unknown') === type) &&
      (!gender || (value(r, 'gender') || 'unknown') === gender) &&
      (!unassigned || !r.actor?.trim() || r.maybe) &&
      (!q || [r.name, r.orig, r.voice, r.actor].some(s => searchable(s).includes(q)));
  }
  function apply(resetScroll = false) {
    if (!record) return;
    const list = el('roleList'), count = record.roles.length;
    const test = predicate('cast', 'castSearch');
    let matches = 0;
    for (const row of list.querySelectorAll('.role')) {
      const r = record.roles[+row.dataset.index];
      row.hidden = !r || (!!test && !test(r) && !row.contains(document.activeElement));
      if (!row.hidden) matches++;
      if (r) {
        const name = row.querySelector('.person');
        const about = [r.orig || r.name, caption(r), r.voice, 'Изменить роль'].filter(Boolean).join(' · ');
        if (name.title !== about) name.title = about;
        const meta = row.querySelector('.roleMeta');
        if (meta) meta.textContent = labels[value(r, 'type')] || '';
      }
    }
    if (resetScroll) list.scrollTop = 0;
    el('castFilters').hidden = !count;
    el('unassigned').hidden = !count;
    el('matchCount').textContent = test && count ? matches + '/' + count : '';
    el('clearFilters').hidden = !test || !count;
    el('noMatches').hidden = !test || !count || !!matches;
    list.hidden = !el('noMatches').hidden;
    if (!list.hidden) return;
    const unknownCount = record.roles.filter(r => (el('castType').value && !value(r, 'type')) ||
      (el('castGender').value && !value(r, 'gender'))).length;
    el('emptyMessage').textContent = pending?.p === project ? 'Проверяю данные AniDB…'
      : unknownCount ? 'Нет совпадений. Ролей без данных — ' + unknownCount + '. Можно уточнить их вручную.'
      : 'Таких ролей в серии нет';
  }
  function reset() {
    el('castType').value = el('castGender').value = el('castSearch').value = '';
    el('unassigned').setAttribute('aria-pressed', 'false');
    search(false);
    apply(true);
  }
  function search(open) {
    el('castSearchBox').hidden = !open;
    el('findCast').setAttribute('aria-expanded', String(open));
    if (open) el('castSearch').focus();
    else el('castSearch').value = '';
  }
  function rendered() {
    apply();
    if (project.pool?.length && record.roles.some(r => r.id && fields.some(field => missing(r, field))))
      enrich(project.pool);
    if (record.eid || project.show.linkAj || project.show.linkY) loadTraits();
  }
  function init() {
    el('castFilters').innerHTML = `<div class="filterRow">${controls('cast')}
      <button id="findCast" class="icon" title="Поиск по касту" aria-label="Поиск по касту"
        aria-expanded="false" aria-controls="castSearchBox">${ic('search', 17)}</button></div>
      <div id="castSearchBox" class="find" hidden>${ic('search', 17)}
        <input id="castSearch" aria-label="Имя, ник или сэйю" placeholder="Имя, ник или сэйю" maxlength="160" autocomplete="off">
        <button id="closeSearch" class="icon" title="Закрыть поиск" aria-label="Закрыть поиск">${ic('close', 15)}</button>
      </div>`;
    for (const id of ['castType','castGender']) {
      el(id).onfocus = () => loadTraits();
      el(id).onchange = () => { loadTraits(); apply(true); };
    }
    click('unassigned', () => {
      const b = el('unassigned');
      b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
      apply(true);
    });
    click('findCast', () => {
      search(el('castSearchBox').hidden);
      apply(true);
    });
    click('closeSearch', () => {
      search(false);
      apply(true);
      el('findCast').focus();
    });
    el('castSearch').oninput = () => apply(true);
    el('castSearch').onkeydown = e => {
      if (e.key === 'Escape') el('closeSearch').click();
      if (e.key === 'Enter') $('#roleList .role:not([hidden]) input')?.focus();
    };
    click('clearFilters', reset);
    click('showAll', reset);
  }
  return { init, controls, caption, fillTraits, edit, predicate, loadTraits, enrich, rendered, apply, reset };
})();
