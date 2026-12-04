const UNKNOWN = 'Unavailable';
const ms = value => Number.isFinite(value) ? `${value.toFixed(1)} ms` : UNKNOWN;
const bytes = value => Number.isFinite(value) ? `${(value / 1048576).toFixed(2)} MiB` : UNKNOWN;
const elapsed = (start, end) => end > 0 && end >= start ? end - start : undefined;

function resourceName(entry) {
  const url = new URL(entry.name, location.href);
  return url.origin === location.origin ? url.pathname : url.hostname || url.protocol;
}

function frameMetrics(samples) {
  if (!samples.length) return {};
  const sorted = [...samples].sort((a, b) => a - b);
  const at = fraction => sorted[Math.ceil(fraction * sorted.length) - 1];
  const total = samples.reduce((sum, duration) => sum + duration, 0);
  return {
    samples: samples.length, fps: samples.length * 1000 / total,
    median: at(.5), p95: at(.95), p99: at(.99), max: sorted.at(-1),
    over16: samples.filter(duration => duration > 17).length,
    over33: samples.filter(duration => duration > 34).length,
  };
}

export function mountMonitor(container, status) {
  container.innerHTML = `
    <div class="monitor-toolbar">
      <span data-monitor-state>Sampling</span>
      <button class="palette-close" type="button" data-monitor-pause>Pause</button>
      <button class="palette-close" type="button" data-monitor-copy>Copy report</button>
    </div>
    <section><h3>Frame pacing</h3>
      <div class="monitor-chart"><canvas aria-hidden="true"></canvas><span>50 ms</span><span>33 ms</span><span>17 ms</span><span>0 ms</span></div>
      <dl data-monitor="frames"></dl>
    </section>
    <section><h3>Main thread & interaction</h3><dl data-monitor="main"></dl><ol data-monitor="stalls"></ol></section>
    <section><h3>Page load & paint</h3><dl data-monitor="load"></dl></section>
    <section><h3>Network & assets</h3><dl data-monitor="network"></dl><h4>Slowest observed requests</h4><ol data-monitor="requests"></ol></section>
    <section><h3>Graphics & display</h3><dl data-monitor="graphics"></dl><h4>Canvas buffers</h4><ol data-monitor="canvases"></ol></section>
    <section><h3>Memory & device</h3><dl data-monitor="system"></dl></section>`;

  const fields = Object.fromEntries([...container.querySelectorAll('[data-monitor]')].map(el => [el.dataset.monitor, el]));
  function show(name, entries) {
    const field = fields[name];
    if (field.children.length !== entries.length) {
      field.replaceChildren(...entries.map(() => {
        const row = document.createElement(field.tagName === 'DL' ? 'div' : 'li');
        row.append(document.createElement(field.tagName === 'DL' ? 'dt' : 'span'), document.createElement(field.tagName === 'DL' ? 'dd' : 'span'));
        return row;
      }));
    }
    entries.forEach(([label, value], index) => {
      const [title, reading] = field.children[index].children;
      if (title.textContent !== label) title.textContent = label;
      const formatted = String(value ?? UNKNOWN);
      if (reading.textContent !== formatted) reading.textContent = formatted;
    });
  }

  const graph = container.querySelector('canvas');
  const pen = graph.getContext('2d');
  const state = container.querySelector('[data-monitor-state]');
  const pause = container.querySelector('[data-monitor-pause]');
  const copy = container.querySelector('[data-monitor-copy]');
  const supported = new Set(window.PerformanceObserver?.supportedEntryTypes || []);
  const observers = [];
  const samples = [];
  const stalls = [];
  const tasks = { count: 0, totalMs: 0, maxMs: 0 };
  const longFrames = { count: 0, maxMs: 0, blockingMs: 0 };
  let lcp, firstInput, worstInteraction;
  let cls = 0, shiftTotal = 0, shiftStart = -Infinity, lastShift = -Infinity;
  let hidden = document.hidden, paused = false, previous = 0, frame = 0, tick = 0;
  let report, detailsAt = -Infinity;
  let lastPlantSample;

  function track(type, accept) {
    if (!supported.has(type)) return;
    const observer = new PerformanceObserver(list => list.getEntries().forEach(accept));
    observer.observe({ type, buffered: true });
    observers.push(observer);
  }

  track('longtask', entry => {
    tasks.count++;
    tasks.totalMs += entry.duration;
    tasks.maxMs = Math.max(tasks.maxMs, entry.duration);
  });
  track('long-animation-frame', entry => {
    longFrames.count++;
    longFrames.maxMs = Math.max(longFrames.maxMs, entry.duration);
    longFrames.blockingMs += entry.blockingDuration || 0;
    const script = entry.scripts?.reduce((slowest, item) => !slowest || item.duration > slowest.duration ? item : slowest, null);
    const source = script?.sourceURL ? resourceName({ name: script.sourceURL }) : 'Animation frame';
    stalls.unshift({ source, durationMs: entry.duration, startMs: entry.startTime });
    if (stalls.length > 5) stalls.pop();
  });
  track('largest-contentful-paint', entry => { lcp = entry.startTime; });
  track('first-input', entry => { firstInput = entry.processingStart - entry.startTime; });
  track('event', entry => {
    if (entry.interactionId) worstInteraction = Math.max(worstInteraction ?? 0, entry.duration);
  });
  track('layout-shift', entry => {
    if (entry.hadRecentInput) return;
    if (entry.startTime - lastShift >= 1000 || entry.startTime - shiftStart >= 5000) {
      shiftStart = entry.startTime;
      shiftTotal = 0;
    }
    lastShift = entry.startTime;
    shiftTotal += entry.value;
    cls = Math.max(cls, shiftTotal);
  });

  function sample(time) {
    if (previous && time > previous) {
      samples.push(time - previous);
      if (samples.length > 180) samples.shift();
    }
    previous = time;
    frame = requestAnimationFrame(sample);
  }

  function draw() {
    if (!pen) return;
    const scale = Math.min(devicePixelRatio || 1, 2);
    const width = graph.clientWidth, height = graph.clientHeight;
    if (!width || !height) return;
    if (graph.width !== Math.round(width * scale) || graph.height !== Math.round(height * scale)) {
      graph.width = Math.round(width * scale);
      graph.height = Math.round(height * scale);
    }
    pen.setTransform(scale, 0, 0, scale, 0, 0);
    pen.clearRect(0, 0, width, height);
    const colors = getComputedStyle(container);
    pen.strokeStyle = colors.getPropertyValue('--palette-edge');
    pen.beginPath();
    for (const duration of [16.7, 33.3, 49.7]) {
      const y = height * (1 - duration / 50);
      pen.moveTo(0, y);
      pen.lineTo(width, y);
    }
    pen.stroke();
    pen.strokeStyle = colors.getPropertyValue('--iris');
    pen.lineWidth = 1.5;
    pen.beginPath();
    samples.forEach((duration, index) => {
      const x = width * (180 - samples.length + index) / 179;
      const y = Math.max(1, height * (1 - duration / 50));
      if (index) pen.lineTo(x, y);
      else pen.moveTo(x, y);
    });
    pen.stroke();
    pen.lineWidth = 1;
  }

  function collectDetails() {
    const nav = performance.getEntriesByType('navigation')[0];
    const paints = Object.fromEntries(performance.getEntriesByType('paint').map(entry => [entry.name, entry.startTime]));
    const load = {
      dnsMs: nav && elapsed(nav.domainLookupStart, nav.domainLookupEnd),
      connectMs: nav && elapsed(nav.connectStart, nav.connectEnd),
      tlsMs: nav?.secureConnectionStart ? elapsed(nav.secureConnectionStart, nav.connectEnd) : undefined,
      ttfbMs: nav?.responseStart || undefined,
      documentDownloadMs: nav && elapsed(nav.responseStart, nav.responseEnd),
      domInteractiveMs: nav?.domInteractive || undefined,
      domContentLoadedMs: nav?.domContentLoadedEventEnd || undefined,
      loadEventMs: nav?.loadEventEnd || undefined,
      firstPaintMs: paints['first-paint'], firstContentfulPaintMs: paints['first-contentful-paint'], largestContentfulPaintMs: lcp,
      cls: supported.has('layout-shift') ? cls : undefined,
    };
    const resources = performance.getEntriesByType('resource');
    const plantRequests = resources.filter(entry => entry.name.startsWith(location.origin + '/assets/plants/'));
    const timedSizes = resources.filter(entry => entry.transferSize > 0 || entry.encodedBodySize > 0);
    const network = {
      entries: resources.length,
      exposedSizes: timedSizes.length,
      transferredBytes: timedSizes.length ? timedSizes.reduce((sum, entry) => sum + entry.transferSize, 0) : undefined,
      encodedBytes: timedSizes.length ? timedSizes.reduce((sum, entry) => sum + entry.encodedBodySize, 0) : undefined,
      cacheHits: timedSizes.filter(entry => entry.transferSize === 0 && entry.encodedBodySize > 0).length,
      plantRequests: plantRequests.length,
      plantTransferBytes: plantRequests.reduce((sum, entry) => sum + entry.transferSize, 0),
      protocol: nav?.nextHopProtocol || undefined,
      connection: navigator.connection?.effectiveType,
      rttMs: navigator.connection?.rtt,
      downlinkMbps: navigator.connection?.downlink,
      saveData: navigator.connection?.saveData,
      slowest: [...resources].sort((a, b) => b.duration - a.duration).slice(0, 8).map(entry => ({
        name: resourceName(entry), type: entry.initiatorType, durationMs: entry.duration,
      })),
    };
    const graphics = {
      viewport: `${innerWidth} × ${innerHeight}`,
      resolution: `${screen.width} × ${screen.height}`,
      pixelRatio: devicePixelRatio,
      weather: window.siteWeather?.mode,
      motion: matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('calm-motion') ? 'Reduced' : 'Standard',
      canvases: [...document.querySelectorAll('canvas')].filter(canvas => !canvas.closest('.command-palette')).map(canvas => ({
        name: canvas.closest('.plants-layer.front') ? 'Plants · front' : canvas.id || [...canvas.classList][0] || 'Canvas',
        width: canvas.width, height: canvas.height,
      })),
    };
    const plantTime = performance.now();
    const plantLayers = window.plantRenderStats?.() || [];
    graphics.plantLayers = plantLayers.map(layer => {
      const previous = lastPlantSample?.layers.find(item => item.layer === layer.layer);
      const fps = previous && layer.frames >= previous.frames
        ? (layer.frames - previous.frames) * 1000 / (plantTime - lastPlantSample.time)
        : undefined;
      return { ...layer, fps };
    });
    lastPlantSample = { time: plantTime, layers: plantLayers };
    try { graphics.plantQuality = (v => v === 'optimized' || !v ? 'low' : v === 'gpu' ? 'I paid for the GPU' : v)(localStorage.getItem('jamie-plant-quality')); } catch {}
    const memory = performance.memory;
    const system = {
      heapUsedBytes: memory?.usedJSHeapSize, heapAllocatedBytes: memory?.totalJSHeapSize, heapLimitBytes: memory?.jsHeapSizeLimit,
      logicalProcessors: navigator.hardwareConcurrency,
      approximateMemoryGiB: navigator.deviceMemory,
      domElements: document.getElementsByTagName('*').length,
      pageAgeMs: performance.now(),
    };

    show('load', [
      ['DNS', ms(load.dnsMs)], ['Connect', ms(load.connectMs)], ['TLS', ms(load.tlsMs)], ['First byte', ms(load.ttfbMs)],
      ['Document download', ms(load.documentDownloadMs)], ['DOM interactive', ms(load.domInteractiveMs)],
      ['DOMContentLoaded', ms(load.domContentLoadedMs)], ['Load event', ms(load.loadEventMs)], ['First paint', ms(load.firstPaintMs)],
      ['First contentful paint', ms(load.firstContentfulPaintMs)], ['Largest contentful paint', ms(load.largestContentfulPaintMs)],
      ['Cumulative layout shift', load.cls?.toFixed(3)],
    ]);
    show('network', [
      ['Requests in browser buffer', network.entries], ['Requests with size data', network.exposedSizes],
      ['Known wire transfer', bytes(network.transferredBytes)], ['Known encoded payload', bytes(network.encodedBytes)],
      ['Plant asset requests', network.plantRequests], ['Plant wire transfer', bytes(network.plantTransferBytes)],
      ['Observed cache hits', network.exposedSizes ? network.cacheHits : undefined], ['Document protocol', network.protocol],
      ['Connection estimate', network.connection], ['Estimated round trip', ms(network.rttMs)],
      ['Estimated downlink', network.downlink === undefined ? UNKNOWN : `${network.downlink} Mbps`],
      ['Data saver', network.saveData === undefined ? UNKNOWN : network.saveData ? 'On' : 'Off'],
    ]);
    show('requests', network.slowest.map(entry => [`${entry.name} · ${entry.type}`, ms(entry.durationMs)]));
    show('graphics', [
      ['Viewport CSS px', graphics.viewport], ['Screen CSS px', graphics.resolution], ['Device pixel ratio', graphics.pixelRatio],
      ['Plant quality', graphics.plantQuality], ['Weather', graphics.weather], ['Motion', graphics.motion],
      ...graphics.plantLayers.map(layer => [`Plant FPS · ${layer.layer}`, layer.fps === undefined ? UNKNOWN : layer.fps.toFixed(1)]),
    ]);
    show('canvases', graphics.canvases.map(canvas => [canvas.name, `${canvas.width} × ${canvas.height} px`]));
    show('system', [
      ['JS heap used', bytes(system.heapUsedBytes)], ['JS heap allocated', bytes(system.heapAllocatedBytes)], ['JS heap limit', bytes(system.heapLimitBytes)],
      ['Logical processors', system.logicalProcessors], ['Approximate device memory', system.approximateMemoryGiB === undefined ? UNKNOWN : `${system.approximateMemoryGiB} GiB`],
      ['DOM elements', system.domElements], ['Time since navigation', `${(system.pageAgeMs / 1000).toFixed(1)} s`],
    ]);
    return { load, network, graphics, system };
  }

  function update() {
    if (hidden || paused) return;
    const pacing = frameMetrics(samples);
    draw();
    show('frames', [
      ['rAF cadence', pacing.fps ? `${pacing.fps.toFixed(1)} fps` : UNKNOWN], ['Sample window', pacing.samples ? `${pacing.samples} frames` : 'Waiting for frames'],
      ['Median frame', ms(pacing.median)], ['95th percentile', ms(pacing.p95)], ['99th percentile', ms(pacing.p99)], ['Slowest frame', ms(pacing.max)],
      ['Frames over 17 ms', pacing.over16], ['Frames over 34 ms', pacing.over33],
    ]);
    const main = {
      longTasks: supported.has('longtask') ? { ...tasks } : undefined,
      longAnimationFrames: supported.has('long-animation-frame') ? { ...longFrames } : undefined,
      firstInputDelayMs: firstInput, worstObservedInteractionMs: worstInteraction,
      recentStalls: [...stalls],
    };
    show('main', [
      ['Long tasks', main.longTasks?.count], ['Time in long tasks', ms(main.longTasks?.totalMs)], ['Longest task', ms(main.longTasks?.maxMs)],
      ['Long animation frames', main.longAnimationFrames?.count], ['Longest animation frame', ms(main.longAnimationFrames?.maxMs)],
      ['Animation-frame blocking time', ms(main.longAnimationFrames?.blockingMs)], ['First input delay', ms(firstInput)],
      ['Worst observed interaction', ms(worstInteraction)],
    ]);
    show('stalls', stalls.map(entry => [entry.source, ms(entry.durationMs)]));
    if (performance.now() - detailsAt >= 1000) {
      report = collectDetails();
      detailsAt = performance.now();
    }
    report = { ...report, pacing, main };
  }

  function syncSampling() {
    cancelAnimationFrame(frame);
    clearInterval(tick);
    previous = 0;
    state.textContent = paused ? 'Paused' : hidden ? 'Tab hidden' : 'Sampling';
    pause.textContent = paused ? 'Resume' : 'Pause';
    if (paused || hidden) return;
    update();
    frame = requestAnimationFrame(sample);
    tick = setInterval(update, 250);
  }
  function visibility() {
    hidden = document.hidden;
    syncSampling();
  }
  pause.addEventListener('click', () => { paused = !paused; syncSampling(); });
  copy.addEventListener('click', async () => {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
      if (container.contains(copy)) status.textContent = 'Performance report copied.';
    } catch {
      if (container.contains(copy)) status.textContent = 'Clipboard unavailable.';
    }
  });
  document.addEventListener('visibilitychange', visibility);
  syncSampling();

  return () => {
    cancelAnimationFrame(frame);
    clearInterval(tick);
    observers.forEach(observer => observer.disconnect());
    document.removeEventListener('visibilitychange', visibility);
  };
}
