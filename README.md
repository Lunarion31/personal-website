<div align="center">

<a href="https://www.lunarion31.dev"><img src="assets/og-home.jpg" alt="Two engraved hands reaching for each other over a split-flap board that reads jamie" width="100%"></a>

# jamie

**[lunarion31.dev](https://www.lunarion31.dev)** · a portfolio drawn on blueprint paper, overgrown with real plants

<sub>vanilla JS · three.js WebGPU · Cloudflare Workers · no build step</sub>

</div>

<br>

My personal site. The plants are real 3D models rendered with WebGPU, and the weather on the page is whatever it's doing in Rochester right now.

## Run it

No install, no bundler. Serve the folder and open it:

```sh
python3 -m http.server 4174 --bind 127.0.0.1
```

Then go to [127.0.0.1:4174](http://127.0.0.1:4174/). Press <kbd>⌘</kbd> <kbd>K</kbd> for the command palette.

## What's where

```
index.html, 404.html   the home page and the split-flap 404
next/                  the current site
  home.css               the blueprint, the board, the mist
  plants.js              3D leaves, lights and flowers (WebGPU)
  weather.js             Rochester's weather, live, with rain and snow
  flap.js · flap3d.js    the split-flap board
  palette.js             the ⌘K command palette
  media/                 what I'm listening to and playing
legacy/                the previous site, still reachable if you know where to look
api/                   Vercel function for the contact form
worker/                Cloudflare Worker: guestbook, Last.fm, Cider, Steam
migrations/            D1 schema for the Worker
assets/                fonts, plants, hands, sounds, 88×31 buttons
scripts/               one-off renderers for buttons, the share card and the playlist
```

## Built with

- **[three.js](https://threejs.org) 0.180** with the WebGPU renderer and TSL shaders for the plants and the board
- **[Lenis](https://lenis.darkroom.engineering)** for smooth scrolling
- **[Open-Meteo](https://open-meteo.com)** for the weather (no key needed)
- **Cloudflare Workers + D1** for the guestbook, now-playing and game hours
- **[Geist](https://vercel.com/font)** and Geist Mono, under the SIL Open Font License
- Sounds from [Freesound](https://freesound.org), all CC0; credits in [`assets/audio/README.md`](assets/audio/README.md)

## Link to me

If you'd like to put me on your site, the 88×31 buttons live at stable URLs:

<a href="https://www.lunarion31.dev"><img src="static/img/buttons/lumi.gif" width="88" height="31" alt="Lumi"></a>&nbsp;
<a href="https://www.lunarion31.dev"><img src="static/img/buttons/lumi-garden.gif" width="88" height="31" alt="Lumi garden"></a>

```html
<a href="https://www.lunarion31.dev"><img src="https://www.lunarion31.dev/static/img/buttons/lumi.gif" width="88" height="31" alt="Lumi"></a>
```

<br>

<div align="center"><sub>made with ♥ in rochester, ny</sub></div>
