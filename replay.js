/* A schematic replay of the simulation's recorded relative positions. It is not
   an observation or a model of real animal behavior. */
(() => {
  const panel = document.getElementById('replay-panel');
  const canvas = document.getElementById('replay-canvas');
  const button = document.getElementById('replay-btn');
  const status = document.getElementById('replay-status');
  if (!panel || !canvas || !button) return;
  const ctx = canvas.getContext('2d');
  const duration = 5000;
  let samples = [], frame = null, startedAt = null, progress = 0;

  function stop() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    startedAt = null;
  }
  function reset() {
    stop();
    samples = [];
    progress = 0;
    panel.hidden = true;
    if (status) status.textContent = '';
  }
  function sample(s) {
    if (!s || !Number.isFinite(s.elapsed) || !Number.isFinite(s.distance) || !Number.isFinite(s.clock)) return;
    const point = {elapsed: s.elapsed, distance: s.distance, clock: s.clock, kind: s.kind};
    // Keep one point about every 0.2 seconds, plus the latest point so the
    // ending is accurate even if it falls between sample intervals.
    if (samples.length && point.elapsed < samples[samples.length - 1].elapsed) return;
    if (samples.length > 1 && point.elapsed - samples[samples.length - 2].elapsed < 0.2) samples[samples.length - 1] = point;
    else samples.push(point);
  }
  function draw(fraction) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height || !samples.length) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.round(rect.width * dpr), height = Math.round(rect.height * dpr);
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const w = rect.width, h = rect.height;
    ctx.fillStyle = '#235f63'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(220,245,231,.12)'; ctx.lineWidth = 1;
    for (let i = 1; i < 5; i++) {
      ctx.beginPath(); ctx.moveTo(0, h * i / 5); ctx.lineTo(w, h * i / 5); ctx.stroke();
    }
    const top = 26, bottom = h - 38;
    const pos = p => ({x: w * (.5 + Math.sin(p.clock * .6) * .16), y: top + (1 - Math.max(0, Math.min(35, p.distance)) / 35) * (bottom - top)});
    const endTime = samples[samples.length - 1].elapsed;
    const at = endTime * fraction;
    const visible = [];
    for (let i = 0; i < samples.length; i++) {
      const p = samples[i];
      if (p.elapsed <= at) visible.push(p);
      else {
        if (i > 0) {
          const prev = samples[i - 1], t = (at - prev.elapsed) / (p.elapsed - prev.elapsed || 1);
          visible.push({clock: prev.clock + (p.clock - prev.clock) * t, distance: prev.distance + (p.distance - prev.distance) * t});
        }
        break;
      }
    }
    if (!visible.length) visible.push(samples[0]);
    ctx.beginPath();
    visible.forEach((p, i) => { const v = pos(p); i ? ctx.lineTo(v.x, v.y) : ctx.moveTo(v.x, v.y); });
    ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.strokeStyle = '#f8c787'; ctx.stroke();
    const first = pos(samples[0]);
    ctx.beginPath(); ctx.arc(first.x, first.y, 3, 0, Math.PI * 2); ctx.fillStyle = '#f8c787'; ctx.fill();
    const last = pos(visible[visible.length - 1]);
    ctx.beginPath(); ctx.arc(last.x, last.y, 6, 0, Math.PI * 2); ctx.fillStyle = '#fff1d8'; ctx.fill();
    ctx.strokeStyle = '#285d5e'; ctx.lineWidth = 2; ctx.stroke();
    // The surfer is fixed at the bottom: this is a relative diagram, not GPS.
    ctx.beginPath(); ctx.ellipse(w * .5, h - 18, 6, 12, 0, 0, Math.PI * 2); ctx.fillStyle = '#fff1d8'; ctx.fill();
    ctx.fillStyle = '#e8f2e6'; ctx.font = '11px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText('ANIMAL', 12, 20); ctx.textAlign = 'right'; ctx.fillText('YOU', w - 12, h - 14);
    ctx.fillStyle = 'rgba(255,255,255,.2)'; ctx.fillRect(0, h - 3, w, 3);
    ctx.fillStyle = '#f8c787'; ctx.fillRect(0, h - 3, w * fraction, 3);
  }
  function play() {
    if (!samples.length) return;
    stop(); progress = 0;
    button.textContent = 'Replay highlight';
    if (status) status.textContent = 'Playing: the encounter is compressed into five seconds.';
    const tick = time => {
      if (startedAt === null) startedAt = time;
      progress = Math.min(1, (time - startedAt) / duration);
      draw(progress);
      if (progress < 1) frame = requestAnimationFrame(tick);
      else {
        frame = null;
        if (status) status.textContent = 'Replay complete. Select replay highlight to watch again.';
      }
    };
    frame = requestAnimationFrame(tick);
  }
  function finish() {
    if (!samples.length) return;
    panel.hidden = false;
    play();
  }
  button.addEventListener('click', play);
  window.addEventListener('resize', () => { if (!panel.hidden) draw(progress); });
  window.EncounterReplay = {reset, sample, finish, replay: play};
})();
