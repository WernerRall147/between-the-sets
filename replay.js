// Records model coordinates, never inferred wildlife positions.
export function createRecorder({ interval = .2, maxSamples = 1200 } = {}) {
  if (!(interval > 0) || !Number.isInteger(maxSamples) || maxSamples < 4) throw new RangeError('Invalid recorder limits');
  let samples = [];
  let spacing = interval;
  return {
    get samples() { return samples; },
    reset() { samples = []; spacing = interval; },
    sample(state) {
      if (![state.elapsed, state.player.x, state.player.z, state.animal.x, state.animal.z].every(Number.isFinite)) {
        throw new TypeError('Replay requires finite model coordinates');
      }
      if (samples.length && state.elapsed < samples.at(-1).elapsed) throw new RangeError('Replay time must not go backwards');
      const point = {
        elapsed: state.elapsed, kind: state.kind, action: state.action,
        player: { x: state.player.x, z: state.player.z },
        animal: { x: state.animal.x, z: state.animal.z }
      };
      if (samples.length && state.elapsed === samples.at(-1).elapsed) samples[samples.length - 1] = point;
      else if (samples.length > 1 && state.elapsed - samples.at(-2).elapsed < spacing) samples[samples.length - 1] = point;
      else samples.push(point);
      if (samples.length > maxSamples) {
        // Retain both endpoints and progressively coarsen very long sessions.
        const last = samples.at(-1);
        samples = samples.filter((_, index) => index % 2 === 0);
        if (samples.at(-1) !== last) samples.push(last);
        spacing *= 2;
      }
    }
  };
}

export function interpolateSamples(samples, time) {
  if (!samples.length) return null;
  if (!Number.isFinite(time)) throw new TypeError('Replay time must be finite');
  if (time <= samples[0].elapsed) return samples[0];
  if (time >= samples.at(-1).elapsed) return samples.at(-1);
  let low = 0, high = samples.length - 1;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (samples[mid].elapsed <= time) low = mid; else high = mid;
  }
  const a = samples[low], b = samples[high];
  const t = (time - a.elapsed) / (b.elapsed - a.elapsed);
  const lerp = (x, y) => x + (y - x) * t;
  return {
    elapsed: time,
    player: { x: lerp(a.player.x, b.player.x), z: lerp(a.player.z, b.player.z) },
    animal: { x: lerp(a.animal.x, b.animal.x), z: lerp(a.animal.z, b.animal.z) }
  };
}

export function createReplay() {
  const panel = document.getElementById('replay-panel');
  const canvas = document.getElementById('replay-canvas');
  const button = document.getElementById('replay-btn');
  const status = document.getElementById('replay-status');
  const scrubber = document.getElementById('replay-position');
  const timeLabel = document.getElementById('replay-time');
  const ctx = canvas.getContext('2d');
  const recorder = createRecorder();
  let frame = null, lastTime = null, progress = 0;
  let width = 1, height = 1, ratio = 1;
  let bounds;
  const duration = 5000;
  function resize() {
    const rect = canvas.getBoundingClientRect();
    width = Math.max(1, rect.width); height = Math.max(1, rect.height);
    ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
    if (!panel.hidden) draw();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  function stop() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    lastTime = null;
  }
  function pause() {
    if (frame === null) return;
    stop();
    button.textContent = 'Play replay';
    status.textContent = 'Replay paused. Scrub the timeline or play again.';
  }
  function reset() {
    stop(); recorder.reset(); progress = 0; bounds = null;
    panel.hidden = true;
    status.textContent = '';
    scrubber.value = '0';
  }
  function draw() {
    if (!bounds || !recorder.samples.length || !ctx) return;
    const samples = recorder.samples;
    const at = samples[0].elapsed + (samples.at(-1).elapsed - samples[0].elapsed) * progress;
    const point = interpolateSamples(samples, at);
    scrubber.value = String(Math.round(progress * 1000));
    timeLabel.value = `${Math.floor(at / 60)}:${String(Math.floor(at % 60)).padStart(2, '0')}`;
    scrubber.setAttribute('aria-valuetext', `${Math.floor(at)} seconds into the encounter`);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = '#194b51'; ctx.fillRect(0, 0, width, height);
    const scale = Math.min((width - 72) / (bounds.maxX - bounds.minX), (height - 66) / bounds.maxZ);
    const centerX = (bounds.maxX + bounds.minX) * .5;
    const pos = p => ({ x: width * .5 + (p.x - centerX) * scale, y: height - 33 - p.z * scale });
    const shoreY = pos({ x: 0, z: 0 }).y;
    ctx.fillStyle = '#d4c7a6'; ctx.fillRect(0, shoreY, width, height - shoreY);
    ctx.font = '10px sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = '#254844';
    ctx.fillText('MODEL SHORE', 12, height - 12);
    ctx.strokeStyle = '#ffffff10'; ctx.lineWidth = 1;
    for (let z = 10; z < bounds.maxZ; z += 10) {
      const y = pos({ x: 0, z }).y;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
    }
    const colors = { player: '#e8efd9', animal: '#f4c283' };
    for (const key of ['animal', 'player']) {
      ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.strokeStyle = colors[key];
      for (const complete of [true, false]) {
        ctx.globalAlpha = complete ? .18 : 1;
        ctx.beginPath();
        samples.forEach((s, index) => {
          if (!complete && s.elapsed > at) return;
          const p = pos(s[key]);
          if (index === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
        });
        if (!complete) { const p = pos(point[key]); ctx.lineTo(p.x, p.y); }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      const p = pos(point[key]);
      ctx.fillStyle = colors[key]; ctx.beginPath(); ctx.arc(p.x, p.y, key === 'player' ? 4 : 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillText(key === 'player' ? 'YOU' : samples[0].kind.toUpperCase(), key === 'player' ? 12 : 70, 18);
    }
    ctx.textAlign = 'right'; ctx.fillStyle = '#d8e6db'; ctx.fillText('OVERHEAD · MODEL METRES', width - 12, 18);
  }
  function play() {
    if (!recorder.samples.length) return;
    if (frame !== null) { pause(); return; }
    if (progress >= 1) progress = 0;
    lastTime = null;
    button.textContent = 'Pause replay';
    status.textContent = 'Playing the recorded simulation paths in five seconds.';
    function tick(timestamp) {
      if (lastTime !== null) progress = Math.min(1, progress + Math.max(0, timestamp - lastTime) / duration);
      lastTime = timestamp;
      draw();
      if (progress < 1) frame = requestAnimationFrame(tick);
      else {
        frame = null; lastTime = null;
        button.textContent = 'Play again';
        status.textContent = 'Replay complete. Scrub the timeline to review any moment.';
      }
    }
    frame = requestAnimationFrame(tick);
  }
  function finish({ reducedMotion = false } = {}) {
    if (!recorder.samples.length) return;
    bounds = { minX: -10, maxX: 10, maxZ: 20 };
    for (const s of recorder.samples) {
      for (const key of ['player', 'animal']) {
        bounds.minX = Math.min(bounds.minX, s[key].x - 5);
        bounds.maxX = Math.max(bounds.maxX, s[key].x + 5);
        bounds.maxZ = Math.max(bounds.maxZ, s[key].z + 5);
      }
    }
    panel.hidden = false;
    progress = reducedMotion ? 1 : 0;
    resize();
    if (!ctx) {
      status.textContent = 'Replay graphics are unavailable in this browser. Your encounter summary is shown below.';
      button.disabled = true; scrubber.disabled = true;
    } else if (reducedMotion) {
      button.textContent = 'Play again';
      status.textContent = 'Full recorded path shown with reduced motion. Play or scrub to review.';
    } else play();
  }
  button.addEventListener('click', play);
  scrubber.addEventListener('input', () => {
    stop(); progress = Number(scrubber.value) / 1000;
    button.textContent = 'Play replay';
    status.textContent = 'Reviewing the recorded path.';
    draw();
  });
  return { sample: state => recorder.sample(state), reset, finish, pause, dispose() { stop(); observer.disconnect(); } };
}
