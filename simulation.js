export const MODEL_NOTICE =
  'Invented educational motion model; not a prediction of animal behavior, aggression, or survival.';

export const SEA_CONDITIONS = Object.freeze({
  calm: Object.freeze({ amplitude: 0.18, period: 5.5, currentX: 0.025, currentZ: 0.015 }),
  swell: Object.freeze({ amplitude: 0.48, period: 7.5, currentX: -0.08, currentZ: 0.08 }),
  current: Object.freeze({ amplitude: 0.28, period: 4.8, currentX: 0.32, currentZ: 0.2 }),
});

export const SEA_COMPONENTS = Object.freeze([
  Object.freeze({ weight: 0.58, wavelength: 22, direction: 0.35, periodScale: 1, phase: 0 }),
  Object.freeze({ weight: 0.28, wavelength: 11, direction: -0.9, periodScale: 0.67, phase: 1.2 }),
  Object.freeze({ weight: 0.14, wavelength: 6.5, direction: 1.7, periodScale: 0.43, phase: 2.4 }),
]);

// These are illustrative animation parameters, not measured biological traits.
const PROFILES = Object.freeze({
  shark: { speed: 1.6, radius: 10, depth: 1.35, turnRate: 0.48, turnAcceleration: 0.6 },
  seal: { speed: 1.4, radius: 7, depth: 0.9, turnRate: 0.7, turnAcceleration: 0.9 },
  fish: { speed: 0.95, radius: 5, depth: 0.7, turnRate: 1, turnAcceleration: 1.3 },
});
const ACTIONS = ['steady', 'freeze', 'splash'];
const PHASES = ['running', 'shore', 'close'];
const ANIMAL_PHASES = ['cruising', 'circling', 'passing'];
const MAX_PHYSICS_DT = 0.05;
const TAU = Math.PI * 2;

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const angleDifference = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

function finite(value, name) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`${name} must be a finite number`);
  }
}

function member(value, values, name) {
  if (!values.includes(value)) {
    throw new RangeError(`${name} must be one of: ${values.join(', ')}`);
  }
}

function random(motion) {
  motion.rng = (motion.rng + 0x6d2b79f5) >>> 0;
  let value = motion.rng;
  value = Math.imul(value ^ (value >>> 15), value | 1);
  value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
  return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
}

/**
 * Metres and seconds; direction is atan2(dx, dz).
 * Each component is A*w*sin(k*(sin(direction)*x + cos(direction)*z)
 * - 2*PI*time/(period*periodScale) + phase), where k = 2*PI/wavelength.
 * dx and dz are the exact spatial derivatives of the summed height.
 */
export function sampleSea(x, z, time, conditions = 'calm') {
  finite(x, 'x');
  finite(z, 'z');
  finite(time, 'time');
  member(conditions, Object.keys(SEA_CONDITIONS), 'conditions');
  const { amplitude, period } = SEA_CONDITIONS[conditions];
  let height = 0;
  let dx = 0;
  let dz = 0;
  for (const component of SEA_COMPONENTS) {
    const kx = (TAU / component.wavelength) * Math.sin(component.direction);
    const kz = (TAU / component.wavelength) * Math.cos(component.direction);
    const phase = kx * x + kz * z - (TAU * time) / (period * component.periodScale)
      + component.phase;
    const scale = amplitude * component.weight;
    height += scale * Math.sin(phase);
    dx += scale * kx * Math.cos(phase);
    dz += scale * kz * Math.cos(phase);
  }
  return { height, dx, dz };
}

export function createSimulation({ kind = 'shark', conditions = 'calm', seed = 7 } = {}) {
  member(kind, Object.keys(PROFILES), 'kind');
  member(conditions, Object.keys(SEA_CONDITIONS), 'conditions');
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    throw new RangeError('seed must be an unsigned 32-bit integer');
  }
  const profile = PROFILES[kind];
  const sea = SEA_CONDITIONS[conditions];
  const motion = { rng: seed };
  const x = (random(motion) - 0.5) * 14;
  const separation = 35 + (random(motion) - 0.5) * 4;
  const z = 45 + Math.sqrt(separation ** 2 - x ** 2);
  Object.assign(motion, {
    side: random(motion) < 0.5 ? -1 : 1,
    homeX: x * 0.4,
    homeZ: 55 + random(motion) * 5,
    speedScale: 0.94 + random(motion) * 0.12,
    circleRadius: profile.radius * (0.9 + random(motion) * 0.2),
    depthPhase: random(motion) * TAU,
    phaseTime: 0,
    phaseDuration: 18 + random(motion) * 4,
    headingRate: 0,
    circleX: 0,
    circleZ: 0,
  });
  motion.targetX = motion.homeX + motion.side * (14 + random(motion) * 5);
  motion.targetZ = 36 + random(motion) * 5;
  const state = {
    model: MODEL_NOTICE,
    seed,
    elapsed: 0,
    kind,
    conditions,
    action: 'steady',
    phase: 'running',
    shore: 45,
    distance: 0,
    player: {
      x: 0, y: sampleSea(0, 45, 0, conditions).height, z: 45,
      heading: Math.PI, speed: 0, effort: 0, fatigue: 0,
    },
    animal: {
      x, y: sampleSea(x, z, 0, conditions).height - profile.depth, z,
      heading: Math.atan2(motion.targetX - x, motion.targetZ - z),
      speed: profile.speed * motion.speedScale * 0.65,
      phase: 'cruising',
    },
    current: { x: sea.currentX, z: sea.currentZ },
    wave: { amplitude: sea.amplitude, period: sea.period },
    _motion: motion,
  };
  updateMetrics(state);
  return state;
}

function validateState(state) {
  if (!state || typeof state !== 'object' || !state.player || !state.animal
    || !state.current || !state.wave || !state._motion) {
    throw new TypeError('state must be a state returned by createSimulation');
  }
  member(state.kind, Object.keys(PROFILES), 'kind');
  member(state.conditions, Object.keys(SEA_CONDITIONS), 'conditions');
  member(state.phase, PHASES, 'phase');
  member(state.action, ACTIONS, 'state.action');
  member(state.animal.phase, ANIMAL_PHASES, 'animal.phase');
  for (const field of ['elapsed', 'shore', 'distance']) finite(state[field], field);
  for (const field of ['x', 'y', 'z', 'heading', 'speed', 'effort', 'fatigue']) {
    finite(state.player[field], `player.${field}`);
  }
  for (const field of ['x', 'y', 'z', 'heading', 'speed']) {
    finite(state.animal[field], `animal.${field}`);
  }
  for (const field of ['x', 'z']) finite(state.current[field], `current.${field}`);
  for (const field of ['amplitude', 'period']) finite(state.wave[field], `wave.${field}`);
  for (const value of Object.values(state._motion)) finite(value, 'motion parameter');
  if (state.elapsed < 0 || state.player.speed < 0 || state.animal.speed < 0
    || state.player.effort < 0 || state.player.effort > 1
    || state.player.fatigue < 0 || state.player.fatigue > 1
    || state.wave.amplitude < 0 || state.wave.period <= 0) {
    throw new RangeError('state contains an out-of-range motion parameter');
  }
}

function updateMetrics(state) {
  state.player.y = sampleSea(state.player.x, state.player.z, state.elapsed, state.conditions).height;
  state.shore = Math.max(0, state.player.z);
  state.distance = Math.hypot(
    state.animal.x - state.player.x,
    state.animal.y - state.player.y,
    state.animal.z - state.player.z,
  );
  if (state.shore === 0) state.phase = 'shore';
  else if (state.distance <= 3) state.phase = 'close';
}

function advancePlayer(state, dt) {
  const player = state.player;
  const effort = state.action === 'splash' ? 1 : state.action === 'steady' ? 0.58 : 0;
  player.effort += (effort - player.effort) * (1 - Math.exp(-dt / 0.45));
  const fatigueRate = state.action === 'splash' ? 0.025 * player.effort
    : state.action === 'freeze' ? -0.025 : -0.01;
  player.fatigue = clamp(player.fatigue + fatigueRate * dt, 0, 1);
  if (state.action !== 'freeze') {
    player.heading += clamp(angleDifference(Math.PI - player.heading), -0.8 * dt, 0.8 * dt);
  }
  const thrust = 2.6 * player.effort * (1 - 0.22 * player.fatigue);
  // Semi-implicit linear + quadratic drag keeps coasting stable at small timesteps.
  player.speed = (player.speed + thrust * dt) / (1 + (0.9 + 0.25 * player.speed) * dt);
  player.x += (Math.sin(player.heading) * player.speed + state.current.x) * dt;
  player.z = Math.max(0, player.z + (Math.cos(player.heading) * player.speed + state.current.z) * dt);
}

function nextAnimalPhase(state) {
  const { animal, _motion: motion } = state;
  motion.phaseTime = 0;
  if (animal.phase === 'cruising') {
    animal.phase = 'circling';
    motion.circleX = animal.x + motion.side * Math.cos(animal.heading) * motion.circleRadius;
    motion.circleZ = animal.z - motion.side * Math.sin(animal.heading) * motion.circleRadius;
    motion.phaseDuration = 14 + random(motion) * 8;
  } else if (animal.phase === 'circling') {
    animal.phase = 'passing';
    motion.targetX = motion.homeX - motion.side * (18 + random(motion) * 8);
    motion.targetZ = motion.homeZ + 6 + random(motion) * 12;
    motion.phaseDuration = 20 + random(motion) * 6;
  } else {
    animal.phase = 'cruising';
    motion.side *= -1;
    motion.targetX = motion.homeX + motion.side * (16 + random(motion) * 6);
    motion.targetZ = 38 + random(motion) * 10;
    motion.phaseDuration = 20 + random(motion) * 6;
  }
}

function advanceAnimal(state, dt) {
  const { animal, _motion: motion } = state;
  const profile = PROFILES[state.kind];
  const reachedWaypoint = animal.phase !== 'circling' && motion.phaseTime > 5
    && Math.hypot(motion.targetX - animal.x, motion.targetZ - animal.z) < 4;
  if (motion.phaseTime >= motion.phaseDuration || reachedWaypoint) nextAnimalPhase(state);

  let dx = motion.targetX - animal.x;
  let dz = motion.targetZ - animal.z;
  if (animal.phase === 'circling') {
    const rx = animal.x - motion.circleX;
    const rz = animal.z - motion.circleZ;
    const radius = Math.max(0.001, Math.hypot(rx, rz));
    const correction = 1.6 * (motion.circleRadius - radius) / motion.circleRadius;
    dx = (motion.side * rz + correction * rx) / radius;
    dz = (-motion.side * rx + correction * rz) / radius;
  }
  // The route is anchored to the water, never to the swimmer or their action.
  if (animal.z < 24 || animal.z > 115 || Math.abs(animal.x) > 65) {
    dx = motion.homeX - animal.x;
    dz = motion.homeZ - animal.z;
  }
  const targetHeading = Math.atan2(dx, dz);
  const targetRate = clamp(angleDifference(targetHeading - animal.heading) * 1.1,
    -profile.turnRate, profile.turnRate);
  motion.headingRate += clamp(targetRate - motion.headingRate,
    -profile.turnAcceleration * dt, profile.turnAcceleration * dt);
  animal.heading = angleDifference(animal.heading + motion.headingRate * dt);
  const pace = animal.phase === 'circling' ? 0.8 : animal.phase === 'passing' ? 1.15 : 1;
  const targetSpeed = profile.speed * motion.speedScale * pace;
  animal.speed += (targetSpeed - animal.speed) * (1 - Math.exp(-dt / 1.8));
  animal.x += (Math.sin(animal.heading) * animal.speed + state.current.x) * dt;
  animal.z += (Math.cos(animal.heading) * animal.speed + state.current.z) * dt;
  const surface = sampleSea(animal.x, animal.z, state.elapsed, state.conditions).height;
  const targetDepth = surface - profile.depth
    + 0.22 * Math.sin(state.elapsed * 0.55 + motion.depthPhase)
    + 0.1 * Math.sin(state.elapsed * 0.23 + motion.depthPhase * 1.7);
  animal.y += clamp((targetDepth - animal.y) * (1 - Math.exp(-dt / 1.25)), -0.55 * dt, 0.55 * dt);
  motion.phaseTime += dt;
}

/** Mutates and returns state. Larger deltas are split into steps of at most 50 ms. */
export function stepSimulation(state, action, dt) {
  validateState(state);
  member(action, ACTIONS, 'action');
  finite(dt, 'dt');
  if (dt < 0) throw new RangeError('dt must be non-negative');
  if (state.phase !== 'running' || dt === 0) return state;
  updateMetrics(state);
  if (state.phase !== 'running') return state;
  state.action = action;
  const steps = Math.ceil(dt / MAX_PHYSICS_DT);
  const step = dt / steps;
  for (let index = 0; index < steps && state.phase === 'running'; index += 1) {
    state.elapsed += step;
    advancePlayer(state, step);
    advanceAnimal(state, step);
    updateMetrics(state);
  }
  return state;
}

/**
 * Call reset() when pausing, replacing a simulation, or resuming after a hidden tab.
 * Excess full steps are discarded; the returned alpha is only the fractional remainder.
 */
export function createFixedStepper(step, { fixedDt = 1 / 60, maxFrameDt = 0.1, maxSteps = 6 } = {}) {
  if (typeof step !== 'function') throw new TypeError('step must be a function');
  finite(fixedDt, 'fixedDt');
  finite(maxFrameDt, 'maxFrameDt');
  if (fixedDt <= 0 || maxFrameDt <= 0 || !Number.isSafeInteger(maxSteps) || maxSteps < 1) {
    throw new RangeError('fixedDt, maxFrameDt, and integer maxSteps must be positive');
  }
  let accumulator = 0;
  const epsilon = fixedDt * 1e-9;
  return {
    advance(seconds) {
      finite(seconds, 'seconds');
      if (seconds < 0) throw new RangeError('seconds must be non-negative');
      accumulator += Math.min(seconds, maxFrameDt);
      let steps = 0;
      while (accumulator + epsilon >= fixedDt && steps < maxSteps) {
        step(fixedDt);
        accumulator = Math.max(0, accumulator - fixedDt);
        steps += 1;
      }
      if (accumulator + epsilon >= fixedDt) accumulator %= fixedDt;
      if (accumulator < epsilon || fixedDt - accumulator < epsilon) accumulator = 0;
      return accumulator / fixedDt;
    },
    reset() {
      accumulator = 0;
    },
  };
}
