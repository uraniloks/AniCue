'use strict';
const paths = {
  minimize: '<path d="M5 12h14"/>',
  maximize: '<rect x="5" y="5" width="14" height="14" rx="1"/>',
  restore:
    '<rect x="4" y="8" width="12" height="12" rx="1"/><path d="M8 8V5a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-3"/>',
  shield: '<path d="m12 2 8 3v6c0 5-4 9-8 11-4-2-8-6-8-11V5Z"/><path d="m8.5 11.6 2.4 2.4 4.7-5"/>',
  shieldOff:
    '<path d="m8 3.5 4-1.5 8 3v6q0 2.5-1.3 4.7M4 5v6c0 5 4 9 8 11 1.5-.8 3-1.8 4.2-3.1M2 2l20 20"/>',
  search: '<circle cx="10.7" cy="10.7" r="7.5"/><path d="m16.5 16.5 5 5"/>',
  library: '<path d="M3 4v16M7 4v16M11 4v16M15 5l5 15"/>',
  settings:
    '<path d="m9.5 4 .5-2h4l.5 2 2.3 1.4 2.1-.6 2 3.5-1.6 1.6v3.8l1.6 1.7-2 3.5-2.2-.5-2.2 1.4L14 22h-4l-.5-2.2-2.3-1.4-2.1.5-2-3.5 1.6-1.7V9.9L3.1 8.3l2-3.5 2.1.6Z"/><circle cx="12" cy="12" r="3.3"/>',
  folder:
    '<path d="M3 18V5.5A1.5 1.5 0 0 1 4.5 4H9l2 2h7.5A1.5 1.5 0 0 1 20 7.5V10M3 18l2-8h17l-2 8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  left: '<path d="m14.5 6-6 6 6 6"/>',
  right: '<path d="m9.5 6 6 6-6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="3"/><path d="M15.5 5V4a2 2 0 0 0-2-2H5a3 3 0 0 0-3 3v8.5a2 2 0 0 0 2 2h1"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  more: '<path stroke-width="4" d="M5 12h.01M12 12h.01M19 12h.01"/>',
  image:
    '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m3 17 4-4 3 3 5.5-6 5.5 6"/>',
  external: '<path d="M13 4h7v7m0-7L10 14M9 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
  cc: '<rect x="2" y="4" width="20" height="16" rx="3"/><path d="M10 10a2.5 3 0 1 0 0 4m8-4a2.5 3 0 1 0 0 4"/>',
  play: '<path stroke-width="2" fill="currentColor" d="M6 4.6c0-1 .9-1.5 1.8-1l12.1 7.3c.9.5.9 1.7 0 2.2L7.8 20.4c-.9.5-1.8 0-1.8-1Z"/>',
  screen: '<rect x="2" y="4" width="20" height="14" rx="3"/><path d="M8 21h8M10 9l4 2-4 2Z"/>',
  edit: '<path d="m4 16 12-12a2.1 2.1 0 0 1 3 0l1 1a2.1 2.1 0 0 1 0 3L8 20l-5 1 1-5ZM14 6l4 4"/>',
  person:
    '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20v-1a5 5 0 0 1 5-5h3a5 5 0 0 1 5 5v1m.5-11h6m-3-3v6"/>',
  users:
    '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20v-1a5 5 0 0 1 5-5h3a5 5 0 0 1 5 5v1M16 5a3.5 3.5 0 0 1 0 6m2 3a5 5 0 0 1 3 5v1"/>',
  mic: '<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 9v3m-3 0h6"/>',
  link: '<path d="m10 14 4-4M7.5 9.5 4 13a5 5 0 1 0 7 7l3.5-3.5M9.5 7.5 13 4a5 5 0 1 1 7 7l-3.5 3.5"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  expand: '<path d="M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5"/>',
  refresh: '<path d="M4 11a8 8 0 0 1 14.5-4L21 10m0-5v5h-5M20 13a8 8 0 0 1-14.5 4L3 14m0 5v-5h5"/>',
  bin: '<path d="M3 6h18m-12 0V3h6v3m-10 0 1 13a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-13m-9 4v7m4-7v7"/>',
  up: '<path d="M12 4v16m-6-10 6-6 6 6"/>',
  arrow: '<path d="M12 4v16m-6-6 6 6 6-6"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.6 2.3C12 12 12 12 12 13.5m0 3h.01"/>',
  lines: '<path d="M4 5h16M4 10h10M4 15h16M4 20h10"/>',
  panel: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M14 4v16"/>',
  filters: '<path d="M3 7h3m5 0h10M3 17h10m5 0h3"/><circle cx="8.5" cy="7" r="2.5"/><circle cx="15.5" cy="17" r="2.5"/>',
  spark: '<path d="m9 4 2.3 6.7L18 13l-6.7 2.3L9 22l-2.3-6.7L0 13l6.7-2.3L9 4ZM19 2v6m-3-3h6"/>',
};
function ic(n, size = 19) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[n] || ''}</svg>`;
}
document.querySelectorAll('[data-i]').forEach((x) => (x.outerHTML = ic(x.dataset.i)));
