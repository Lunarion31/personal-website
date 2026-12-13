// Credits in the command palette: the models, scans and sky the site borrows, with their
// authors and licences. Shares the changelog's look (palette.css, .log-day).
const CREDITS = [
  ['Wellp', [
    ['Wellp, rebuilt here from the game she shared: the island, skies and rules', 'Princess HYPE', 'With permission', 'https://princess-hype.itch.io/nordic-jam-hype-project'],
    ['The sword, egg, crown and sign around the site, from Wellp', 'Princess HYPE', 'With permission', 'https://princess-hype.itch.io/nordic-jam-hype-project'],
    ['The island\'s grass, ported from "Brute Force – Grass Shader" as used in Wellp', 'Brute Force Studio', 'Unity Asset Store', 'https://assetstore.unity.com/packages/vfx/shaders/brute-force-grass-shader-192388'],
    ['The island\'s pines, "Low Poly Tree Pack"', 'Broken Vector', 'Unity Asset Store', 'https://assetstore.unity.com/packages/3d/vegetation/trees/low-poly-tree-pack-57866'],
    ['The statue bust in Wellp and on the about page, "Helios Vaporwave Bust"', 'fil0s0v', 'CC BY 4.0', 'https://sketchfab.com/3d-models/f7a0fdfc6bef44b497e33257658764c8'],
  ]],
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
  ['Spring', [
    ['Cherry blossom branches, from "Megaplants: Yoshino Cherry"', 'Quixel Megaplants', 'Fab Standard', 'https://www.fab.com/listings/97f6cdb0-810d-470d-9e3a-3c9f059e6763'],
    ['Poppies, "Field Poppy"', 'Quixel Megascans', 'Fab Standard', 'https://www.fab.com/listings/66cb2706-bc30-4f26-92ec-cad48723bd4a'],
    ['Daffodils, "Rush Daffodil"', 'Quixel Megascans', 'Fab Standard', 'https://www.fab.com/listings/dc7775d0-4839-4fbd-9357-806218064850'],
    ['Lily of the valley, "Lily of the Valley"', 'Quixel Megascans', 'Fab Standard', 'https://www.fab.com/listings/404f4e4e-6823-4420-89af-7c3f60a8e27d'],
    ['Azalea sprigs, "Rhododendron - Azalea"', 'Nestaeric', 'Fab licence', 'https://www.fab.com/listings/869f66ab-8589-445d-89d7-dc22d5a26265'],
    ['Snail vine, "Snail Vine"', 'Unreality3D', 'Fab licence', 'https://www.fab.com/listings/047429ef-af21-4768-bd3a-f8391dfffa40'],
  ]],
  ['Summer', [
    ['Palms, "Plant Series – Palm Tree" (designed by Spazio Silvestre)', 'UPWARD', 'Fab licence', 'https://www.fab.com/listings/0f9f40f9-e23b-4057-8525-f8651976f252'],
    ['Shore rocks, "Beach Stone Rocks Scan"', 'PersScans', 'Fab licence', 'https://www.fab.com/listings/d34f589f-71b5-4ca9-883e-fd9d6e66f1f7'],
    ['Sand, "Beach Sand Photoscan"', 'sixonetwo', 'Fab licence', 'https://www.fab.com/listings/a8764458-15b0-4944-8db8-77e55c493754'],
    ['Beach chair, "Beach chair"', 'Cmoncayo23', 'Fab licence', 'https://www.fab.com/listings/844d1abc-df9b-4738-9656-9abe55a89370'],
    ['Beach ball, "Beach Ball Low-poly PBR"', 'Max3d', 'Fab licence', 'https://www.fab.com/listings/b1ada934-5e81-47a3-8eb2-b4f0c74eda6e'],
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
