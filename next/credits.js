// Credits in the command palette: the models, scans and sky the site borrows, with their
// authors and licences. Shares the changelog's look (palette.css, .log-day).
const CREDITS = [
  ['December decorations', [
    ['Garland swags and bows, cut from "Christmas Wreath"', 'Jerovdl', 'CC BY 4.0', 'https://sketchfab.com/3d-models/b4f80bd5266342ea8588557b0ca79dc0'],
    ['Holly sprigs, from "Mistletoe"', 'Kade.Wolfe', 'CC BY 4.0', 'https://sketchfab.com/3d-models/837c73d6abf74e09bc24b51535bd2ff0'],
    ['Glitter balls, from "Christmas Glitter Ball"', 'kons127', 'CC BY 4.0', 'https://sketchfab.com/3d-models/a383eac7ff8149acb335cce771740740'],
    ['Snowy pines, "Pine tree"', 'Soibnazar', 'Royalty free', 'https://www.cgtrader.com/'],
  ]],
  ['Plants', [
    ['Fern, calathea, anthurium, wood sorrel, periwinkle, celandine, wildflowers and moss', 'Poly Haven', 'CC0', 'https://polyhaven.com/models/nature'],
    ['Hydrangeas', 'ffish.asia', 'CC0', 'https://ffish.asia/'],
  ]],
];
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function mountMonitor(el, status) {
  el.innerHTML = CREDITS.map(([group, items]) => `<section class="log-day"><h3 class="mono">${esc(group)}</h3><ol>${
    items.map(([what, who, licence, href]) => `<li><a href="${href}" target="_blank" rel="noopener">${esc(what)}, by ${esc(who)}<span class="mono">${esc(licence)}</span></a></li>`).join('')
  }</ol></section>`).join('') + '<p class="log-more">Models were trimmed, recoloured or cut to fit the site.</p>';
  status.textContent = 'Thanks to everyone whose work is in here';
  return () => {};
}
