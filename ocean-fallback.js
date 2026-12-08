import { sampleSea } from './simulation.js';

export function createFallbackOcean(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is unavailable');
  let width = 1, height = 1, ratio = 1;
  function resize() {
    const bounds = canvas.getBoundingClientRect();
    width = Math.max(1, bounds.width);
    height = Math.max(1, bounds.height);
    ratio = Math.min(devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  function render(frame, options) {
    const w = width, h = height;
    const horizon = h * .38;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const sky = ctx.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, '#9cbfc3'); sky.addColorStop(1, '#f4dfbb');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, w, horizon);
    ctx.fillStyle = '#fff2ca'; ctx.beginPath(); ctx.arc(w * .77, horizon * .48, 19, 0, Math.PI * 2); ctx.fill();
    const sea = ctx.createLinearGradient(0, horizon, 0, h);
    sea.addColorStop(0, '#87b6af'); sea.addColorStop(1, '#174d54');
    ctx.fillStyle = sea; ctx.fillRect(0, horizon, w, h);
    for (let row = 1; row < 20; row++) {
      const depth = row / 20;
      ctx.beginPath();
      for (let col = 0; col <= 32; col++) {
        const x = col / 32 * w;
        const wave = sampleSea(col * 1.5 + frame.player.x, row * 2 + frame.player.z, frame.elapsed, frame.conditions);
        const y = horizon + depth * depth * (h - horizon) + wave.height * depth * 14;
        if (col === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = `rgba(218,244,226,${.06 + depth * .22})`;
      ctx.lineWidth = 1 + depth; ctx.stroke();
    }
    const dx = frame.animal.x - frame.player.x;
    const dz = frame.animal.z - frame.player.z;
    const x = w * (.5 + Math.sin(Math.atan2(dx, dz) - options.look) * .6);
    const nearness = 1 / (1 + frame.distance * .065);
    const y = horizon + (h - horizon) * nearness * .65;
    const size = Math.min(w, h) * .13 * nearness;
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = 'rgba(10,48,53,.28)'; ctx.beginPath(); ctx.ellipse(0, size * .5, size * 3, size * .6, -.15, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#334f50';
    ctx.beginPath();
    if (frame.kind === 'shark') {
      ctx.moveTo(-size, 0); ctx.quadraticCurveTo(-size * .15, -size * .2, size * .1, -size * 1.7);
      ctx.quadraticCurveTo(size * .55, -size * 1.4, size * .7, 0);
    } else if (frame.kind === 'seal') ctx.ellipse(0, -size * .2, size * .7, size, 0, 0, Math.PI * 2);
    else ctx.ellipse(0, 0, size * 1.5, size * .45, -.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(228,245,226,.6)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(0, size * .3, size * 2.5, size * .4, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    const bob = options.reducedMotion ? 0 : sampleSea(frame.player.x, frame.player.z, frame.elapsed, frame.conditions).height * 6;
    ctx.save(); ctx.translate(w * .5, h + bob);
    ctx.fillStyle = '#e9ddbd'; ctx.beginPath(); ctx.ellipse(0, h * .06, w * .07, h * (options.view === 'first' ? .19 : .28), 0, 0, Math.PI * 2); ctx.fill();
    if (options.view === 'third') {
      ctx.fillStyle = '#213b3c'; ctx.beginPath(); ctx.ellipse(0, -h * .06, w * .04, h * .08, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#bc8e70'; ctx.beginPath(); ctx.arc(0, -h * .16, Math.min(w, h) * .027, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
  return { render, resize, is3D: false, dispose: () => observer.disconnect() };
}
