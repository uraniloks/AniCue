'use strict';
// Subtitles are decoded and played in the window, never sent to a website.
function subtitleText(buffer) {
  const a = new Uint8Array(buffer);
  if (a[0] === 255 && a[1] === 254) return new TextDecoder('utf-16le').decode(a);
  if (a[0] === 254 && a[1] === 255) return new TextDecoder('utf-16be').decode(a);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(a);
  } catch {
    return new TextDecoder('windows-1251').decode(a);
  }
}
function stamp(s) {
  const parts = s.trim().replace(',', '.').split(':').map(Number);
  if (parts.length < 2 || parts.length > 3) return NaN;
  return parts.reduce((t, v) => t * 60 + v, 0);
}
function parseSubs(text) {
  text = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const cues = [],
    names = new Set();
  const ass = !/^\s*WEBVTT\b/i.test(text) && !/^\s*[\d:.,]+\s*-->/m.test(text) &&
    /^Dialogue\s*:/im.test(text);
  const append = (a, b, t, n) => {
    const start = stamp(a),
      end = stamp(b);
    if (!(end > start && start >= 0 && end < 604800)) return;
    const body = (ass ? t.replace(/\{[^}]*\}/g, '')
      .replace(/\\[nN]/g, '\n')
      .replace(/\\h/g, ' ') : t.replace(/\{\\[^}]*\}/g, ''))
      .replace(/<[^<>]*>/g, '')
      .trim();
    if (!body) return;
    if (n && n.length <= 70) names.add(n.trim());
    if (!ass) for (const match of t.matchAll(/<v(?:\.[^\s>]+)*[ \t]+([^>\n]+)>/gi)) {
      if (match[1].length <= 70) names.add(match[1].trim());
    }
    cues.push({ start, end, body });
  };
  if (ass) {
    let format = 'layer,start,end,style,name,marginl,marginr,marginv,effect,text'.split(',');
    for (const line of text.split('\n')) {
      if (/^Format:\s*.*Start.*End.*Text/i.test(line))
        format = line
          .slice(line.indexOf(':') + 1)
          .toLowerCase()
          .split(',')
          .map((x) => x.trim());
      if (!/^Dialogue\s*:/i.test(line)) continue;
      const f = line.slice(line.indexOf(':') + 1).split(',');
      if (f.length < format.length) continue;
      const v = (k) => f[format.indexOf(k)]?.trim() || '';
      const t = f.slice(format.indexOf('text')).join(',');
      if (/\{[^{}]*\\p[1-9]/.test(t)) continue;
      append(v('start'), v('end'), t, v('name') || v('actor'));
    }
  } else {
    for (const block of text.split(/\n[ \t]*\n/)) {
      if (/^NOTE(?:[ \t\n]|$)/.test(block.trim())) continue;
      const lines = block.trim().split('\n'),
        i = lines.findIndex((l) => l.includes('-->'));
      if (i < 0) continue;
      const m = lines[i].match(/([\d:.,]+)\s*-->\s*([\d:.,]+)/);
      if (m) append(m[1], m[2], lines.slice(i + 1).join('\n'));
    }
  }
  if (!cues.length) throw Error('Сабов не нашёл. Выбери SRT, VTT, ASS или SSA с таймкодами.');
  return { cues: cues.sort((a, b) => a.start - b.start), names: [...names].filter(Boolean) };
}
function setCaptions(video, subs, offset) {
  if (!video || !subs) return;
  let t = video._subtrack;
  if (!t) t = video._subtrack = video.addTextTrack('subtitles', 'Русский', 'ru');
  t.mode = 'hidden';
  if (t.cues) for (const prev of Array.from(t.cues)) t.removeCue(prev);
  for (const c of subs.cues) {
    if (c.end + offset <= 0) continue;
    const cue = new VTTCue(Math.max(0, c.start + offset), c.end + offset, c.body);
    t.addCue(cue);
  }
  t.mode = 'showing';
}
