// Keep the target cadence across display refresh rates by carrying the fractional
// remainder forward. Skip missed frames and start fresh after a long pause.
window.makeFrameGate = () => {
  let slot = -Infinity;
  return (now, fps = 60) => {
    const interval = 1000 / fps;
    const elapsed = now - slot;
    if (elapsed + .5 < interval) return false;
    slot = elapsed >= 2 * interval ? now : slot + interval;
    return true;
  };
};
