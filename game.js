import { createSimulation, stepSimulation, createFixedStepper } from './simulation.js';
import { createReplay } from './replay.js';
import { createFallbackOcean } from './ocean-fallback.js';
import { createOceanAudio } from './ocean-audio.js';
import { setupSmartwatchSOS } from './smartwatch-sos.js';

const $ = id => document.getElementById(id);
setupSmartwatchSOS();
let canvas = $('ocean');
const actions = [...document.querySelectorAll('[data-action]')];
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
const replay = createReplay();
const audio = createOceanAudio();
const options = { view: 'third', look: 0, quality: 'auto', reducedMotion: motionPreference.matches, dt: 0 };
const messages = {
  steady: 'Keep the animal in view. Move smoothly toward shore and alert others when you can.',
  splash: 'Practice a smooth, controlled retreat rather than frantic splashing. This model does not predict the animal’s response.',
  freeze: 'Pause to orient yourself. The current can still carry you; plan a calm, deliberate exit.'
};
let state = createSimulation();
let previous = snapshot(state);
let mode = 'ready';
let action = 'steady';
let renderer;
let frameRequest = null;
let lastTimestamp = null;
let hudTime = 0;
let visible = true;
let nearest = state.distance;
let cameraStableChosen = false;
let loading = true;
let lastShore = state.shore;
let groundSpeed = 0;
let fallbackReason = '';
let idleFrames = 60;

function snapshot(value) {
  return { ...value, player: { ...value.player }, animal: { ...value.animal } };
}
function setText(id, text) {
  const element = $(id);
  if (element.textContent !== text) element.textContent = text;
}
function formatTime(seconds) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}
function notice(text) {
  setText('scene-notice', text);
  $('scene-notice').hidden = !text;
}
function updateUI() {
  setText('distance', `${state.distance.toFixed(1)} m`);
  setText('shore-distance', `${state.shore.toFixed(1)} m`);
  setText('elapsed', formatTime(state.elapsed));
  setText('eta', groundSpeed > .05 ? `~${Math.ceil(state.shore / groundSpeed)} sec` : 'Not progressing toward shore');
  setText('view-label', options.view === 'third' ? 'Third person' : 'First person');
  setText('animal-phase', state.animal.phase.replaceAll('-', ' '));
  $('scene-distance').firstChild.textContent = `${state.distance.toFixed(1)} `;
  $('view-toggle').setAttribute('aria-label', `Switch to ${options.view === 'third' ? 'first' : 'third'} person`);
  $('motion-toggle').setAttribute('aria-pressed', String(options.reducedMotion));
  canvas.dataset.state = mode;
  canvas.dataset.elapsed = state.elapsed.toFixed(3);
  canvas.dataset.renderer = renderer?.is3D ? 'webgl' : 'fallback';
}
function selectAction(next) {
  if (!Object.hasOwn(messages, next)) return;
  action = next;
  actions.forEach(button => {
    const active = button.dataset.action === next;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  if (mode !== 'finished') setText('coach-text', messages[action]);
  updateUI();
}
function reset(preserveAction = false) {
  replay.reset();
  state = createSimulation({ kind: $('scenario').value, conditions: $('conditions').value });
  previous = snapshot(state);
  nearest = state.distance;
  lastShore = state.shore;
  groundSpeed = 0;
  mode = 'ready';
  options.look = 0;
  stepper.reset();
  lastTimestamp = null;
  audio.setPlaying(false);
  selectAction(preserveAction ? action : 'steady');
  setText('status-text', 'Ready to enter the water');
  setText('start-btn', 'Start encounter');
  setText('coach-text', 'Choose your water and response, then start. Your goal is a calm exit.');
  notice(fallbackReason);
  updateUI();
  requestFrame();
}
function finish() {
  mode = 'finished';
  audio.setPlaying(false);
  const close = state.phase === 'close';
  setText('status-text', close ? 'Close-approach pause' : 'Model shore reached');
  setText('start-btn', 'Try again');
  setText('coach-text', close
    ? 'Training pause: give wildlife space and seek a safe exit. If attacked, fight back; once safe, call emergency services and control serious bleeding.'
    : 'You reached shore in this illustration. Tell others and notify a lifeguard about the sighting. This result is not an assurance of safety.');
  setText('session-summary', `${formatTime(state.elapsed)} in the water · ${nearest.toFixed(1)} m nearest model separation · ${$('conditions').selectedOptions[0].textContent}`);
  notice(close ? 'Training pause · animal within 3 m' : 'Model shore reached · review your path below');
  replay.finish({ reducedMotion: options.reducedMotion });
}
function pause(reason = 'Paused · take a breath') {
  if (mode !== 'running') return;
  mode = 'paused';
  stepper.reset();
  previous = snapshot(state);
  audio.setPlaying(false);
  setText('status-text', 'Paused');
  setText('start-btn', 'Resume encounter');
  notice(reason);
  updateUI();
}
function togglePlayback() {
  if (loading) return;
  if (mode === 'running') {
    pause();
    return;
  }
  if (mode === 'finished') reset(true);
  mode = 'running';
  previous = snapshot(state);
  lastTimestamp = null;
  stepper.reset();
  replay.sample(state);
  audio.setPlaying(true);
  setText('status-text', 'Encounter in progress');
  setText('start-btn', 'Pause encounter');
  setText('coach-text', messages[action]);
  notice(fallbackReason);
  updateUI();
  if (!visible) canvas.scrollIntoView({ block: 'center', behavior: 'instant' });
  requestFrame();
}

const stepper = createFixedStepper(dt => {
  if (mode !== 'running') return;
  previous = snapshot(state);
  lastShore = state.shore;
  stepSimulation(state, action, dt);
  groundSpeed = (lastShore - state.shore) / dt;
  nearest = Math.min(nearest, state.distance);
  replay.sample(state);
  if (state.phase !== 'running') finish();
});
const renderState = snapshot(state);
function interpolate(alpha) {
  Object.assign(renderState, state);
  // Keep the reusable render pose separate from the authoritative simulation.
  renderState.player = renderPlayer;
  renderState.animal = renderAnimal;
  renderState.elapsed = previous.elapsed + (state.elapsed - previous.elapsed) * alpha;
  for (const key of ['player', 'animal']) {
    Object.assign(renderState[key], state[key]);
    for (const axis of ['x', 'y', 'z', 'speed']) {
      if (Number.isFinite(state[key][axis])) renderState[key][axis] = previous[key][axis] + (state[key][axis] - previous[key][axis]) * alpha;
    }
    const delta = Math.atan2(Math.sin(state[key].heading - previous[key].heading), Math.cos(state[key].heading - previous[key].heading));
    renderState[key].heading = previous[key].heading + delta * alpha;
  }
  return renderState;
}
const renderPlayer = {};
const renderAnimal = {};
function tick(timestamp) {
  frameRequest = null;
  if (!visible || document.hidden || !renderer) { lastTimestamp = null; return; }
  const dt = lastTimestamp === null ? 0 : Math.min(.1, (timestamp - lastTimestamp) / 1000);
  lastTimestamp = timestamp;
  options.dt = dt;
  const alpha = mode === 'running' ? stepper.advance(dt) : 1;
  renderer.render(interpolate(mode === 'running' ? alpha : 1), options);
  hudTime += dt;
  if (hudTime >= .1) { updateUI(); hudTime = 0; }
  audio.update(state);
  if (mode === 'running' || idleFrames-- > 0) requestFrame(false);
  else lastTimestamp = null;
}
function requestFrame(refresh = true) {
  if (refresh) idleFrames = 60;
  if (frameRequest === null && visible && !document.hidden && renderer) frameRequest = requestAnimationFrame(tick);
}
function bindCanvasInput() {
  let pointer = null;
  let lastX = 0;
  canvas.addEventListener('pointerdown', event => {
    if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
    pointer = event.pointerId;
    lastX = event.clientX;
    canvas.setPointerCapture(pointer);
    canvas.focus({ preventScroll: true });
  });
  canvas.addEventListener('pointermove', event => {
    if (pointer !== event.pointerId) return;
    options.look = Math.max(-1.3, Math.min(1.3, options.look + (event.clientX - lastX) * .004));
    lastX = event.clientX;
    requestFrame();
  });
  const release = () => { pointer = null; };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('lostpointercapture', release);
}
function installFallback(reason) {
  renderer?.dispose();
  const replacement = canvas.cloneNode(false);
  canvas.replaceWith(replacement);
  canvas = replacement;
  bindCanvasInput();
  renderer = createFallbackOcean(canvas);
  fallbackReason = `${reason} Simplified view is active; all encounter controls still work.`;
  setText('render-quality', 'SIMPLIFIED VIEW');
  notice(fallbackReason);
  updateUI();
  requestFrame();
}
actions.forEach(button => button.addEventListener('click', () => selectAction(button.dataset.action)));
$('start-btn').addEventListener('click', togglePlayback);
$('reset-btn').addEventListener('click', () => reset());
$('scenario').addEventListener('change', () => reset());
$('conditions').addEventListener('change', () => reset());
$('quality').addEventListener('change', () => { options.quality = $('quality').value; requestFrame(); });
$('view-toggle').addEventListener('click', () => {
  options.view = options.view === 'third' ? 'first' : 'third';
  updateUI();
  requestFrame();
});
$('track-btn').addEventListener('click', () => { options.look = 0; requestFrame(); });
$('motion-toggle').addEventListener('click', () => {
  cameraStableChosen = true;
  options.reducedMotion = !options.reducedMotion;
  updateUI();
  requestFrame();
});
motionPreference.addEventListener('change', event => {
  if (!cameraStableChosen) { options.reducedMotion = event.matches; updateUI(); }
});
$('sound-toggle').addEventListener('click', async () => {
  const button = $('sound-toggle');
  button.disabled = true;
  try {
    const enabled = await audio.toggle(mode === 'running');
    button.setAttribute('aria-pressed', String(enabled));
    button.textContent = enabled ? 'Ocean sound on' : 'Ocean sound off';
  } catch (error) {
    console.warn('Ocean audio unavailable:', error);
    notice('Ocean audio is unavailable in this browser. You can continue without sound.');
  } finally { button.disabled = false; }
});
window.addEventListener('keydown', event => {
  if (event.target instanceof HTMLElement && (event.target.isContentEditable || /^(INPUT|SELECT|TEXTAREA|BUTTON|A)$/.test(event.target.tagName))) return;
  if (event.key === '1') selectAction('steady');
  if (event.key === '2') selectAction('freeze');
  if (event.key === '3') selectAction('splash');
  if (event.key.toLowerCase() === 'v' && !event.repeat) $('view-toggle').click();
  if (event.key.toLowerCase() === 't') { options.look = 0; requestFrame(); }
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    options.look = Math.max(-1.3, Math.min(1.3, options.look + (event.key === 'ArrowLeft' ? -.08 : .08)));
    requestFrame();
  }
  if (event.code === 'Space' && !event.repeat) { event.preventDefault(); togglePlayback(); }
  if (event.key === 'Escape') pause();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    pause('Paused while the tab was hidden · resume when ready');
    replay.pause();
    if (frameRequest !== null) cancelAnimationFrame(frameRequest);
    frameRequest = null;
    lastTimestamp = null;
  } else requestFrame();
});
const observer = new IntersectionObserver(entries => {
  visible = entries[0].isIntersecting;
  if (!visible) {
    pause('Paused while the ocean was offscreen · resume when ready');
    if (frameRequest !== null) cancelAnimationFrame(frameRequest);
    frameRequest = null;
    lastTimestamp = null;
  } else requestFrame();
}, { threshold: .01 });
observer.observe(canvas.parentElement);
const resizeObserver = new ResizeObserver(() => requestFrame());
resizeObserver.observe(canvas.parentElement);
window.addEventListener('pagehide', event => {
  if (event.persisted) { pause(); return; }
  observer.disconnect();
  resizeObserver.disconnect();
  if (frameRequest !== null) cancelAnimationFrame(frameRequest);
  renderer?.dispose();
  replay.dispose();
  audio.dispose();
});
bindCanvasInput();
reset();
$('start-btn').disabled = true;
try {
  const { createOcean } = await import('./ocean.js');
  renderer = createOcean(canvas, {
    onError: message => {
      console.warn('Ocean renderer:', message);
      installFallback('3D rendering was interrupted.');
    },
    onQualityChange: label => setText('render-quality', label)
  });
  setText('render-quality', '3D OCEAN · ADAPTIVE');
  notice('');
} catch (error) {
  console.warn('3D ocean unavailable:', error);
  try { installFallback('3D graphics are unavailable.'); }
  catch (fallbackError) {
    console.error('Canvas rendering unavailable:', fallbackError);
    notice('This browser cannot draw the ocean. Enable graphics acceleration or try another browser.');
  }
}
loading = !renderer;
$('start-btn').disabled = loading;
updateUI();
requestFrame();
