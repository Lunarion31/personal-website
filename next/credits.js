// Credits in the command palette: the models, scans and sky the site borrows, with their
// authors and licences. Shares the changelog's look (palette.css, .log-day).
const CREDITS = [
  ['December decorations', [
    ['Garland swags, from norvedem\'s garland', 'norvedem', 'Fab Personal', 'https://www.fab.com/listings/33bf668c-44dc-47e3-9171-d1f4d8daba2f'],
    ['Bows, cut from "Christmas Wreath"', 'Jerovdl', 'CC BY 4.0', 'https://sketchfab.com/3d-models/b4f80bd5266342ea8588557b0ca79dc0'],
    ['Holly twigs and berries, from "Mochi Tree, Ilex integra"', 'ffish.asia', 'CC0', 'https://sketchfab.com/3d-models/f9cc9836395b4f24b34a0e3e61de372f'],
    ['Holly leaves, "Holly leaf"', 'Zacxophone', 'Sketchfab Free Standard', 'https://sketchfab.com/3d-models/bff2b335542e410a97a8c3c034710684'],
    ['Glitter balls, from "Christmas Glitter Ball"', 'kons127', 'CC BY 4.0', 'https://sketchfab.com/3d-models/a383eac7ff8149acb335cce771740740'],
    ['Snow piles and banks, two "Snow Pile" scans and "Snow Embankment"', 'Quixel Megascans', 'Fab Standard', 'https://www.fab.com/sellers/Quixel'],
    ['Poinsettias, "Poinsettia"', 'Lassi Kaukonen', 'CC BY 4.0', 'https://sketchfab.com/3d-models/poinsettia-fda7545725734682b119b3e29e948437'],
    ['Firs and fir boughs, from "Fir trees pack"', 'LOLIPOP', 'Fab licence', 'https://www.fab.com/listings/0015d682-64e8-4d70-9ea6-d5f6faaa22be'],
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
