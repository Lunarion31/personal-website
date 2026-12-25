// Each cell advances through a fixed character wheel; targets can change mid-flight.
(() => {
  const board = document.getElementById('flap-board');
  if (!board) return;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const words = ['jamie', 'lunarion'];
  const wheel = ' abcdefghijklmnopqrstuvwxyz';
  const half = 100;
  const state = [...board.querySelectorAll('.flap-tile')].map(element => ({
    element,
    current: (element.dataset.char || ' ').toLowerCase(),
    target: (element.dataset.char || ' ').toLowerCase(),
    top: element.querySelector('.top i'),
    bottom: element.querySelector('.bottom i'),
    busy: false,
    timer: null,
    finish: null,
    remaining: 0,
  }));
  const paint = (node, char) => { node.textContent = char === ' ' ? '' : char; };

  state.forEach(cell=>{paint(cell.top,cell.current);paint(cell.bottom,cell.current)});

  let audio;
  let sound = true;
  try { sound = localStorage.getItem('jamie-flap-sound') !== 'off'; } catch {}
  const soundButton = document.createElement('button');
  soundButton.type = 'button';
  soundButton.className = 'flap-sound';
  document.getElementById('hero-controls').prepend(soundButton);
  function syncSound(){
    soundButton.textContent = sound ? 'sound on' : 'sound off';
    soundButton.setAttribute('aria-label', sound ? 'Mute split-flap sound' : 'Enable split-flap sound');
    soundButton.setAttribute('aria-pressed', String(sound));
  }
  function unlockSound(){
    if (!sound) return;
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    audio ??= new Audio();
    if(audio.state === 'suspended') audio.resume().catch(()=>{});
  }
  document.addEventListener('pointerdown', unlockSound, {passive:true});
  document.addEventListener('keydown', unlockSound);
  soundButton.addEventListener('click',()=>{
    sound = !sound;
    try { localStorage.setItem('jamie-flap-sound',sound?'on':'off'); } catch {}
    syncSound();
    unlockSound();
    if(sound)clack();
  });
  syncSound();
  let lastClack=0;
  function clack(){
    if(!sound || !audio || audio.state!=='running' || document.hidden)return;
    const now=audio.currentTime;
    // A shared rate limit keeps eight overlapping mechanisms at a quiet level.
    if(now-lastClack<.025)return;
    lastClack=now;
    const length=Math.round(audio.sampleRate*.052);
    const buffer=audio.createBuffer(1,length,audio.sampleRate),data=buffer.getChannelData(0);
    let softenedNoise=0;
    for(let i=0;i<length;i++){
      const t=i/audio.sampleRate;
      softenedNoise += ((Math.random()*2-1)-softenedNoise)*.24;
      const attack=1-Math.exp(-t*1600);
      data[i]=attack*(
        softenedNoise*Math.exp(-t*125)*.62
        +Math.sin(t*Math.PI*2*275)*Math.exp(-t*120)*.24
        +Math.sin(t*Math.PI*2*390)*Math.exp(-t*155)*.08
      );
    }
    const source=audio.createBufferSource(),filter=audio.createBiquadFilter(),gain=audio.createGain();
    source.buffer=buffer;filter.type='lowpass';filter.frequency.value=2100;filter.Q.value=.5;
    gain.gain.value=.15;
    source.connect(filter).connect(gain).connect(audio.destination);
    source.onended=()=>{source.disconnect();filter.disconnect();gain.disconnect()};
    source.start(now);
  }

  // flap3d.js listens for these and plays the flip on the 3D board.
  const announce = (cell, next, ms) => board.dispatchEvent(new CustomEvent('flapflip', { detail: { i: state.indexOf(cell), to: next, ms } }));
  function flip(cell, next) {
    announce(cell, next, motion.matches || document.hidden ? 0 : half * 2);
    if (motion.matches || document.hidden) {
      cell.current = next;
      paint(cell.top, next);
      paint(cell.bottom, next);
      cell.element.dataset.char = next.trim();
      return Promise.resolve();
    }
    return new Promise(resolve => {
      const upper = document.createElement('b');
      const lower = document.createElement('b');
      upper.className = 'flap flap-top';
      lower.className = 'flap flap-bottom';
      upper.append(document.createElement('i'));
      lower.append(document.createElement('i'));
      paint(upper.firstChild, cell.current);
      paint(lower.firstChild, next);
      cell.element.style.setProperty('--flip-half', half + 'ms');
      paint(cell.top, next);
      cell.element.append(upper, lower);
      let timer;
      function finish() {
        if (cell.finish !== finish) return;
        clearTimeout(timer);
        lower.removeEventListener('animationend', finish);
        paint(cell.bottom, next);
        upper.remove();
        lower.remove();
        if (!motion.matches && !document.hidden) clack();
        cell.current = next;
        cell.element.dataset.char = next.trim();
        cell.finish = null;
        resolve();
      }
      cell.finish = finish;
      lower.addEventListener('animationend', finish);
      timer = setTimeout(finish, half * 2 + 80);
    });
  }

  async function run(cell) {
    if (cell.busy) return;
    cell.busy = true;
    while (cell.current !== cell.target) {
      const index = wheel.indexOf(cell.current);
      const distance = (wheel.indexOf(cell.target)-index+wheel.length)%wheel.length;
      const stride = Math.max(1,Math.ceil(distance/Math.max(1,cell.remaining)));
      const next = motion.matches || document.hidden
        ? cell.target
        : wheel[(index+stride)%wheel.length];
      cell.remaining=Math.max(0,cell.remaining-1);
      await flip(cell, next);
    }
    cell.busy = false;
  }

  let showing = 0;
  let leaveTimer;
  function show(index) {
    if (showing === index) return;
    showing = index;
    spell(words[index]);
  }
  function spell(word) {
    state.forEach((cell, i) => {
      clearTimeout(cell.timer);
      cell.target = word[i] || ' ';
      const distance=(wheel.indexOf(cell.target)-wheel.indexOf(cell.current)+wheel.length)%wheel.length;
      cell.remaining=Math.min(distance,4+i%2);
      cell.timer = setTimeout(() => run(cell), motion.matches ? 0 : i * 24);
    });
  }
  function settle() {
    state.forEach(cell => {
      clearTimeout(cell.timer);
      cell.finish?.();
      run(cell);
    });
  }
  motion.addEventListener('change', () => { if (motion.matches) settle(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) settle(); });

  let hovering = false;
  let touchTarget;
  board.addEventListener('pointerenter', event => {
    if (event.pointerType === 'touch') return;
    hovering = true;
    clearTimeout(leaveTimer);
    show(1);
  });
  board.addEventListener('pointerleave', event => {
    if (event.pointerType === 'touch') return;
    hovering = false;
    leaveTimer = setTimeout(() => {
      if (!board.matches(':focus-visible')) show(0);
    }, 100);
  });
  board.addEventListener('pointerdown', event => {
    if (event.pointerType === 'touch') touchTarget = showing ? 0 : 1;
  });
  board.addEventListener('pointercancel', () => { touchTarget = undefined; });
  board.addEventListener('click', () => {
    if (touchTarget === undefined) return;
    show(touchTarget);
    touchTarget = undefined;
  });
  board.addEventListener('focus', () => {
    if (touchTarget !== undefined || !board.matches(':focus-visible')) return;
    clearTimeout(leaveTimer);
    show(1);
  });
  board.addEventListener('blur', () => { if (!hovering) show(0); });
  // A secret: the board takes typing. Click it (or tab to it) and wait; a caret starts blinking
  // under the last tile. Letters flip in as you type, up to eight. A few words do something.
  const caret = document.createElement('i');
  caret.className = 'flap-caret';
  caret.setAttribute('aria-hidden', 'true');
  board.append(caret);
  let typed = '', typeTimer, backTimer, caretTimer;
  const hold = () => { clearTimeout(caretTimer); caretTimer = setTimeout(() => board.classList.add('takes-typing'), 2200); };
  board.addEventListener('focus', hold);
  board.addEventListener('blur', () => { clearTimeout(caretTimer); board.classList.remove('takes-typing'); });

  // rain, snow, fog, storm: a passing shower of it (weather.js), for half a minute.
  let shower = null;   // { before, word, timer }: the one passing now
  function weatherFor(word) {
    const w = window.siteWeather;
    if (!w) return false;
    // A second word while the first is still raining: go back to the weather before both.
    const before = shower && w.mode === shower.word ? shower.before : w.mode;
    clearTimeout(shower?.timer);
    w.set(word, false);
    shower = { before, word, timer: setTimeout(() => { shower = null; if (w.mode === word) w.set(before, false); }, 30000) };
    return true;
  }
  const SPECIAL = {
    rain: () => weatherFor('rain'), snow: () => weatherFor('snow'), fog: () => weatherFor('fog'), storm: () => weatherFor('storm'),
    legacy: () => answer('nice try'),   // the screw is the only way there
    hello: () => answer('hi there'),
    hi: () => answer('hello'),
  };
  // The caret sits under the next empty tile, like a text cursor (on the last tile once it's full).
  function placeCaret() {
    const tiles = board.querySelectorAll('.flap-tile');
    const tile = tiles[Math.min(typed.length, tiles.length - 1)];
    if (!tile) return;
    const t = tile.getBoundingClientRect();
    caret.style.translate = `${t.left - tiles[0].getBoundingClientRect().left}px 0`;
  }
  const landed = () => state.every(cell => !cell.busy && cell.current === cell.target);
  // Run next() once every tile has stopped, after a pause to read what's there.
  const afterLanding = (pause, next) => {
    const wait = () => { typeTimer = setTimeout(() => landed() ? (typeTimer = setTimeout(next, pause)) : wait(), 60); };
    wait();
  };
  // The board writes back: it clears, then types its reply a letter at a time, caret leading.
  function answer(text) {
    typed = ''; spell(''); placeCaret();
    afterLanding(500, function next() {
      typed = text.slice(0, typed.length + 1); spell(typed); placeCaret();
      if (typed.length < text.length) typeTimer = setTimeout(next, 140 + Math.random() * 140);
      else { clearTimeout(backTimer); backTimer = setTimeout(revert, 6000); }
    });
  }
  const revert = () => { typed = ''; placeCaret(); showing = -1; show(hovering || board.matches(':focus-visible') ? 1 : 0); };
  function typedWord() {
    clearTimeout(typeTimer); clearTimeout(backTimer);
    showing = -1;
    spell(typed);
    placeCaret();
    // Answer only once your word has landed and had a beat to be read.
    const word = typed.trim();
    if (SPECIAL[word]) afterLanding(2500, () => { window.foundEgg?.('board'); clearTimeout(backTimer); backTimer = setTimeout(revert, 6000); SPECIAL[word](); });
    // Leave it up a while, then go back to the name.
    backTimer = setTimeout(revert, 6000);
  }

  board.addEventListener('keydown', event => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const key = event.key.toLowerCase();
    if (/^[a-z]$/.test(key) || (key === ' ' && typed)) {
      event.preventDefault();
      if (typed.length < state.length) typed += key;
      board.classList.add('takes-typing');
      typedWord();
      return;
    }
    if (event.key === 'Backspace' && typed) {
      event.preventDefault();
      typed = typed.slice(0, -1);
      typedWord();
      return;
    }
    if (event.key === 'Escape' && typed) {
      typed = '';
      typedWord();
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (event.repeat) return;
      show(showing === 1 ? 0 : 1);
    }
  });
})();
