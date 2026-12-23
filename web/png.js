'use strict';
async function bitmap(src) {
  if (!src) return null;
  const cached = await Promise.race([
    portraits.get(src),
    new Promise((ok) => setTimeout(() => ok(''), 5500)),
  ]);
  if (!cached) return null;
  return new Promise((resolve) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => resolve(null);
    im.src = cached;
    setTimeout(() => resolve(null), 3800);
  });
}
async function renderCard({ show, ep, roles, team }) {
  if (!roles.length) throw Error('Сначала добавь хотя бы одну роль');
  const n = roles.length,
    columns = Math.min(5, Math.ceil(n / 26)),
    rows = Math.ceil(n / columns);
  if (n > 575) throw Error('Слишком много строк для одного PNG. Выбери только назначенные роли.');
  const signature = team?.trim();
  const stride = 960, step = 82, top = 96;
  const cv = document.createElement('canvas'),
    W = (cv.width = stride * columns),
    H = (cv.height = top + rows * step + (signature ? 60 : 21));
  const c = cv.getContext('2d');
  if (!c) throw Error('Не удалось создать картинку');
  const box = (x, y, w, h, r, color) => {
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fill();
  };
  const font = (sz, weight) => { c.font = `${weight} ${sz}px Onest, "Segoe UI", sans-serif`; };
  // Keep the entire name on the image. Use two balanced lines for a long
  // name instead of shrinking every other name in the cast to match it.
  const print = (s, x, y, sz, weight, col, max, wrap = false) => {
    font(sz, weight);
    c.fillStyle = col;
    const width = c.measureText(s).width;
    if (wrap && width > max * 1.16) {
      const chars = Array.from(s);
      let cut = Math.floor(chars.length / 2);
      for (let d = 0; d < chars.length * .22; d++) {
        const space = [cut - d, cut + d].find(i => /\s/.test(chars[i]));
        if (space !== undefined) { cut = space; break; }
      }
      const a = chars.slice(0, cut).join('').trim(), b = chars.slice(cut).join('').trim();
      const small = Math.max(16, Math.min(sz - 3, Math.floor(sz * max /
        Math.max(c.measureText(a).width, c.measureText(b).width))));
      font(small, weight);
      c.fillText(a, x, y - (small + 3) / 2, max);
      c.fillText(b, x, y + (small + 3) / 2, max);
      return;
    }
    if (width > max) font(Math.max(16, Math.floor(sz * max / width)), weight);
    c.fillText(s, x, y, max);
  };
  const photos = await Promise.all(roles.map((r) => bitmap(r.photo)));
  await document.fonts.ready;
  const accent = '#ff9276', white = '#f6f5f7', muted = '#a2a2ae';
  c.textBaseline = 'middle';
  box(0, 0, W, H, 0, '#19191e');
  print(show.title, 40, 48, 34, 710, white, W - 270, true);
  c.textAlign = 'right';
  print('Серия ' + pad(ep), W - 40, 49, 26, 610, accent, 184);
  c.textAlign = 'left';
  box(40, top - 7, W - 80, 2, 1, '#3a393f');
  for (let k = 0; k < columns; k++) {
    const x = k * stride;
    if (k) box(x, top + 8, 1, rows * step - 16, 0, '#38383e');
    for (let j = 0; j < rows; j++) {
      const i = k * rows + j;
      if (i >= n) break;
      const r = roles[i],
        y = top + j * step + step / 2,
        im = photos[i],
        name = r.name || 'Без имени';
      if (j) box(x + 40, y - step / 2, stride - 80, 1, 0, '#2e2e34');
      box(x + 40, y - 30, 60, 60, 30, '#453332');
      if (im) {
        const { x: sx, y: sy, size: d } = portraits.crop(im.width, im.height);
        c.save();
        c.beginPath();
        c.arc(x + 70, y, 30, 0, Math.PI * 2);
        c.clip();
        c.drawImage(im, sx, sy, d, d, x + 40, y - 30, 60, 60);
        c.restore();
      } else {
        c.textAlign = 'center';
        print([...name][0].toUpperCase(), x + 70, y + 1, 27, 640, accent, 44);
        c.textAlign = 'left';
      }
      print(name, x + 120, y, 27, 580, white, 371, true);
      box(x + 513, y - 1, 19, 2, 1, '#75757f');
      const actor = r.actor?.trim();
      print(actor || 'Свободно', x + 556, y, 27, 630, actor ? accent : muted, 364, true);
    }
  }
  if (signature) print(signature, 40, H - 30, 21, 550, muted, W - 80);
  return new Promise((ok, fail) =>
    cv.toBlob((b) => (b ? ok(b) : fail(Error('Не удалось создать PNG'))), 'image/png'),
  );
}
function download(blob, name) {
  const link = document.createElement('a');
  link.download = name.replace(/[\\/:*?"<>|]+/g, '_');
  link.href = URL.createObjectURL(blob);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
function toClipboard(promise) {
  if (!navigator.clipboard?.write || !window.ClipboardItem) throw Error('Копирование тут недоступно');
  return navigator.clipboard.write([new ClipboardItem({ 'image/png': promise })]);
}
