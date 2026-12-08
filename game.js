/* A deliberately simplified, illustrative encounter. The motion and timing here
   are invented teaching parameters, not predictions of animal behavior. */
(() => {
  const canvas = document.getElementById('ocean');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const $ = (id) => document.getElementById(id);
  const actions = [...document.querySelectorAll('[data-action]')];
  const scenario = $('scenario');
  const state = {
    started: false, paused: false, finished: false, action: 'steady', view: 'third',
    kind: 'shark', shore: 45, distance: 35, elapsed: 0, clock: 0,
    phase: 'ready', last: 0
  };
  const messages = {
    steady: 'Keep the animal in view. Move smoothly toward shore and alert others when you can.',
    splash: 'Excessive splashing can attract attention. Try a smooth, controlled retreat instead.',
    freeze: 'Pause to orient yourself, then make a calm, deliberate exit when possible.'
  };
  const setText = (id, text) => { const el = $(id); if (el) el.textContent = text; };
  const sampleReplay = () => window.EncounterReplay?.sample({elapsed: state.elapsed, clock: state.clock, shore: state.shore, distance: state.distance, kind: state.kind});
  function selectAction(action) {
    if (!messages[action]) return;
    state.action = action;
    actions.forEach(button => {
      const selected = button.dataset.action === action;
      button.classList.toggle('active', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
    if (!state.finished) setText('coach-text', messages[action]);
    updateUI();
  }
  function updateUI() {
    setText('distance', `${Math.max(0, state.distance).toFixed(1)} m`);
    setText('shore-distance', `${Math.max(0, state.shore).toFixed(1)} m`);
    const mins = Math.floor(state.elapsed / 60);
    const secs = Math.floor(state.elapsed % 60);
    setText('elapsed', `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`);
    const modelSpeed = state.action === 'steady' ? .75 : state.action === 'splash' ? 1 : 0;
    setText('eta', modelSpeed ? `~${Math.ceil(state.shore / modelSpeed)} sec` : 'Not moving');
    setText('view-label', state.view === 'third' ? 'Third person' : 'First person');
    if ($('view-toggle')) $('view-toggle').setAttribute('aria-label', `Switch view. Current view: ${state.view === 'third' ? 'third person' : 'first person'}`);
  }
  function reset(preserveAction = false) {
    window.EncounterReplay?.reset();
    state.kind = scenario?.value || 'shark';
    if (!['shark', 'seal', 'fish'].includes(state.kind)) state.kind = 'shark';
    Object.assign(state, {started: false, paused: false, finished: false, shore: 45, distance: 35, elapsed: 0, phase: 'ready'});
    setText('status-text', 'Ready to enter the water');
    setText('coach-text', 'Choose a response, then start the encounter. Your goal is a calm exit.');
    if ($('start-btn')) $('start-btn').textContent = 'Start encounter';
    selectAction(preserveAction ? state.action : 'steady');
    setText('coach-text', 'Choose a response, then start the encounter. Your goal is a calm exit.');
    updateUI();
  }
  function start() {
    if (state.finished) reset(true);
    state.started = true;
    state.phase = 'running';
    state.kind = scenario?.value || 'shark';
    if (!['shark', 'seal', 'fish'].includes(state.kind)) state.kind = 'shark';
    sampleReplay();
    setText('status-text', 'Encounter in progress');
    setText('coach-text', messages[state.action]);
    if ($('start-btn')) $('start-btn').textContent = 'Pause encounter';
  }
  function togglePlayback() {
    if (state.started) {
      state.started = false;
      state.paused = true;
      state.phase = 'paused';
      setText('status-text', 'Paused');
      $('start-btn').textContent = 'Resume encounter';
    } else if (state.paused) {
      state.paused = false;
      state.started = true;
      state.phase = 'running';
      setText('status-text', 'Encounter in progress');
      $('start-btn').textContent = 'Pause encounter';
    } else {
      start();
    }
  }
  function finish(close) {
    state.started = false;
    state.finished = true;
    state.paused = false;
    state.phase = close ? 'close' : 'shore';
    setText('status-text', close ? 'Animal is close' : 'You reached shore');
    setText('coach-text', close
      ? (state.kind === 'shark' ? 'Training pause: keep the shark in view and seek a safe exit. If bitten, fight back, get out, call emergency services and control bleeding.' : 'Training pause: give wildlife space and seek a safe exit. Alert others and notify a lifeguard.')
      : 'You reached shore in this illustration. Tell others and notify a lifeguard about the sighting.');
    if ($('start-btn')) $('start-btn').textContent = 'Try again';
    window.EncounterReplay?.finish();
  }
  actions.forEach(button => button.addEventListener('click', () => selectAction(button.dataset.action)));
  $('view-toggle')?.addEventListener('click', () => { state.view = state.view === 'third' ? 'first' : 'third'; updateUI(); });
  $('start-btn')?.addEventListener('click', togglePlayback);
  $('reset-btn')?.addEventListener('click', () => reset());
  scenario?.addEventListener('change', () => reset());
  window.addEventListener('keydown', (event) => {
    if (event.target instanceof HTMLElement && (event.target.isContentEditable || /^(INPUT|SELECT|TEXTAREA|BUTTON|A)$/.test(event.target.tagName))) return;
    if (event.key === '1') selectAction('steady');
    if (event.key === '2') selectAction('freeze');
    if (event.key === '3') selectAction('splash');
    if (event.key.toLowerCase() === 'v') $('view-toggle')?.click();
    if (event.code === 'Space' && !event.repeat) { event.preventDefault(); togglePlayback(); }
  });
  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return {w: rect.width, h: rect.height};
  }
  const path = (points, fill) => {
    ctx.beginPath(); points.forEach(([x,y], i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y)); ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
  };
  function draw() {
    const {w,h} = resize();
    if (!w || !h) return;
    const horizon = h * .43;
    const sky = ctx.createLinearGradient(0,0,0,horizon);
    sky.addColorStop(0,'#acd3d2'); sky.addColorStop(.65,'#d2e3d8'); sky.addColorStop(1,'#f5d8b9');
    ctx.fillStyle = sky; ctx.fillRect(0,0,w,horizon);
    const sunX = w*.77, sunY = horizon*.42;
    const glow = ctx.createRadialGradient(sunX,sunY,0,sunX,sunY,Math.min(w,h)*.24);
    glow.addColorStop(0,'rgba(255,241,208,.7)'); glow.addColorStop(1,'rgba(255,241,208,0)');
    ctx.fillStyle = glow; ctx.fillRect(0,0,w,horizon);
    ctx.fillStyle = 'rgba(255,245,220,.8)'; ctx.beginPath(); ctx.arc(sunX,sunY,Math.max(11,h*.035),0,Math.PI*2); ctx.fill();
    path([[0,horizon],[0,horizon-14],[w*.08,horizon-19],[w*.13,horizon-15],[w*.19,horizon-19],[w*.27,horizon-7],[w*.38,horizon],[w,horizon]],'#a6bdb0');
    const sea = ctx.createLinearGradient(0,horizon,0,h);
    sea.addColorStop(0,'#80b5b0'); sea.addColorStop(.3,'#599c9c'); sea.addColorStop(1,'#1e666d');
    ctx.fillStyle = sea; ctx.fillRect(0,horizon,w,h-horizon);
    ctx.strokeStyle = 'rgba(238,250,227,.33)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0,horizon+.5); ctx.lineTo(w,horizon+.5); ctx.stroke();
    // Perspective ripples drift gently with time. Their pattern is decorative.
    for(let row=0; row<9; row++) {
      const progress = (row + 1)/10;
      const y = horizon + progress*progress*(h-horizon);
      const span = 14 + progress*75;
      for(let col=0; col<7; col++) {
        const x = ((col * w/6 + row*49 + Math.sin(state.clock*.28+row)*15) % (w+span*2))-span;
        ctx.strokeStyle = `rgba(218,244,232,${.12 + progress*.12})`;
        ctx.lineWidth = .6 + progress;
        ctx.beginPath(); ctx.moveTo(x,y); ctx.quadraticCurveTo(x+span*.5,y-2-progress*2,x+span,y); ctx.stroke();
      }
    }
    const near = Math.max(0, Math.min(1, (35-state.distance)/35));
    const ax = w*.53 + Math.sin(state.clock*.6)*w*.025;
    const ay = horizon + (h-horizon)*(.18+near*.4) + Math.sin(state.clock*1.3)*2;
    const s = Math.max(10, Math.min(w,h)*(.027 + near*.065));
    ctx.fillStyle = 'rgba(13,71,76,.14)'; ctx.beginPath(); ctx.ellipse(ax,ay+s*.35,s*2.6,s*.38,0,0,Math.PI*2); ctx.fill();
    if (state.kind === 'seal') {
      ctx.fillStyle = '#374f50'; ctx.beginPath(); ctx.ellipse(ax,ay,s*.62,s*.85,0,0,Math.PI*2); ctx.fill();
      ctx.fillStyle = '#a5b9ab'; ctx.beginPath(); ctx.ellipse(ax,ay+s*.35,s*.32,s*.2,0,0,Math.PI*2); ctx.fill();
    } else if (state.kind === 'fish') {
      ctx.fillStyle = '#466f6b'; ctx.beginPath(); ctx.ellipse(ax,ay,s*1.05,s*.42,0,0,Math.PI*2); ctx.fill();
      path([[ax-s*.7,ay],[ax-s*1.4,ay-s*.55],[ax-s*1.4,ay+s*.55]],'#466f6b');
    } else {
      path([[ax-s*1.05,ay+s*.12],[ax-s*.35,ay-s*.04],[ax+s*.19,ay-s*1.5],[ax+s*.45,ay-s*.2],[ax+s*1.12,ay+s*.1]],'#304f4e');
      path([[ax+s*1.65,ay+s*.16],[ax+s*2.05,ay-s*.37],[ax+s*2.22,ay+s*.16]],'#3e6260');
    }
    ctx.strokeStyle='rgba(227,248,232,.55)'; ctx.lineWidth=1.3; ctx.beginPath(); ctx.ellipse(ax,ay+s*.25,s*2.6,s*.3,0,0,Math.PI*2); ctx.stroke();
    // Board anchors the perspective without implying a particular swimming posture.
    const bx = w*.5, by = h*1.03;
    if (state.view === 'third') {
      ctx.fillStyle = '#e5d6b7'; ctx.beginPath(); ctx.ellipse(bx,by,w*.09,h*.24,0,0,Math.PI*2); ctx.fill();
      ctx.strokeStyle='rgba(121,112,89,.35)'; ctx.lineWidth=2; ctx.beginPath(); ctx.moveTo(bx, h*.8); ctx.lineTo(bx,h); ctx.stroke();
      ctx.fillStyle='#2d4d4c'; ctx.beginPath(); ctx.ellipse(bx,h*.93,w*.047,h*.09,0,0,Math.PI*2); ctx.fill();
      ctx.fillStyle='#ba876e'; ctx.beginPath(); ctx.arc(bx,h*.84,Math.min(w,h)*.025,0,Math.PI*2); ctx.fill();
      ctx.strokeStyle='#ba876e'; ctx.lineWidth=Math.max(5,w*.014); ctx.lineCap='round';
      ctx.beginPath(); ctx.moveTo(bx-w*.035,h*.9); ctx.lineTo(bx-w*.09,h*.96); ctx.moveTo(bx+w*.035,h*.9); ctx.lineTo(bx+w*.09,h*.96); ctx.stroke();
    } else {
      ctx.fillStyle='#e5d6b7'; ctx.beginPath(); ctx.ellipse(bx,h*1.2,w*.10,h*.3,0,0,Math.PI*2); ctx.fill();
      ctx.strokeStyle='rgba(121,112,89,.35)'; ctx.lineWidth=2; ctx.beginPath(); ctx.moveTo(bx,h*.9); ctx.lineTo(bx,h); ctx.stroke();
    }
    const vignette=ctx.createLinearGradient(0,h*.72,0,h); vignette.addColorStop(0,'rgba(10,57,59,0)'); vignette.addColorStop(1,'rgba(10,57,59,.2)'); ctx.fillStyle=vignette; ctx.fillRect(0,h*.72,w,h*.28);
  }
  function tick(timestamp) {
    const dt = state.last ? Math.min((timestamp-state.last)/1000, .1) : 0;
    state.last = timestamp; state.clock += dt;
    if (state.started && !state.finished) {
      state.elapsed += dt;
      // Invented teaching parameters: smooth retreat 0.75 m/s, splashing 1 m/s,
      // still 0; approach varies with response. Not biological measurements.
      const speed = state.action === 'steady' ? .75 : state.action === 'splash' ? 1 : 0;
      const approach = state.kind === 'shark' ? (state.action === 'splash' ? .95 : state.action === 'freeze' ? .38 : .28) : .12;
      state.shore = Math.max(0, state.shore - speed*dt);
      state.distance = Math.max(0, state.distance - approach*dt);
      sampleReplay();
      if (state.shore <= 0) finish(false);
      else if (state.distance <= 3) finish(true);
      updateUI();
    }
    draw(); requestAnimationFrame(tick);
  }
  reset(); requestAnimationFrame(tick);
})();
