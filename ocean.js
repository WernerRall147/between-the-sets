import * as THREE from 'three';
import { sampleSea, SEA_COMPONENTS } from './simulation.js';

const TAU = Math.PI * 2;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
const glslNumber = (value) => Number.isInteger(value) ? `${value}.0` : String(value);

// Share the simulation's components so GPU waves cannot silently drift from buoyancy.
const seaWaves = `
  void wave(in vec2 p, in float weight, in float wavelength, in float direction,
            in float periodScale, in float offset, inout vec3 sea) {
    vec2 k = (6.28318530718 / wavelength) * vec2(sin(direction), cos(direction));
    float phase = dot(k, p) - 6.28318530718 * uTime / (uPeriod * periodScale) + offset;
    float a = uAmplitude * weight;
    sea += vec3(a * sin(phase), a * cos(phase) * k);
  }
  vec3 sampleWaves(vec2 p) {
    vec3 sea = vec3(0.0);
    ${SEA_COMPONENTS.map(({ weight, wavelength, direction, periodScale, phase }) =>
      `wave(p, ${[weight, wavelength, direction, periodScale, phase].map(glslNumber).join(', ')}, sea);`
    ).join('\n    ')}
    return sea;
  }
`;

const oceanVertex = `
  uniform float uTime;
  uniform float uAmplitude;
  uniform float uPeriod;
  varying vec3 vWorld;
  varying vec3 vSea;
  ${seaWaves}
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vSea = sampleWaves(world.xz);
    world.y = vSea.x;
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const oceanFragment = `
  uniform float uTime;
  uniform float uAmplitude;
  uniform float uQuality;
  uniform vec3 uSun;
  uniform vec3 uDeep;
  uniform vec3 uShallow;
  uniform vec3 uHorizon;
  uniform vec3 uSky;
  uniform vec3 uFoam;
  uniform vec4 uBoard;
  uniform vec4 uAnimal;
  uniform vec2 uActivity;
  uniform vec2 uCurrent;
  varying vec3 vWorld;
  varying vec3 vSea;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float noise(vec2 p) {
    vec2 cell = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(cell), hash(cell + vec2(1.0, 0.0)), f.x),
               mix(hash(cell + vec2(0.0, 1.0)), hash(cell + vec2(1.0)), f.x), f.y);
  }
  vec2 localPosition(vec4 actor) {
    vec2 delta = vWorld.xz - actor.xy;
    return vec2(dot(delta, vec2(actor.w, -actor.z)), dot(delta, actor.zw));
  }
  float wake(vec2 p, float width, float activity) {
    float behind = max(-p.y, 0.0);
    float spread = width + behind * 0.22;
    float ridge = exp(-pow((abs(p.x) - spread) * 7.0, 2.0));
    float cut = smoothstep(0.0, 0.8, -p.y) * exp(-behind * 0.28);
    float broken = 0.55 + 0.45 * sin(p.y * 6.0 + uTime * 3.0);
    return ridge * cut * broken * activity;
  }
  void main() {
    float range = length(cameraPosition.xz - vWorld.xz);
    vec2 p = vWorld.xz - uCurrent * uTime;
    float rippleFade = 1.0 - smoothstep(35.0, 160.0, range);
    vec2 ripples = vec2(
      cos(dot(p, vec2(0.8, 1.7)) - uTime * 1.6),
      sin(dot(p, vec2(-1.3, 0.7)) - uTime * 1.1)
    ) * 0.032;
    if (uQuality > 0.5) {
      ripples += vec2(
        cos(dot(p, vec2(3.2, 1.9)) - uTime * 2.1),
        sin(dot(p, vec2(1.8, -2.6)) + uTime * 1.8)
      ) * 0.012;
    }
    vec3 normal = normalize(vec3(-vSea.y - ripples.x * rippleFade, 1.0,
                                -vSea.z - ripples.y * rippleFade));
    vec3 view = normalize(cameraPosition - vWorld);
    float fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(normal, view), 0.0), 5.0);
    vec3 reflected = reflect(-view, normal);
    vec3 reflection = mix(uHorizon, uSky, smoothstep(0.0, 0.65, reflected.y));
    float depth = smoothstep(-1.0, 42.0, vWorld.z);
    vec3 color = mix(uShallow, uDeep, depth);
    float variation = uQuality > 0.5 ? noise(p * 0.12) : 0.5;
    color *= 0.94 + vSea.x * 0.16 + variation * 0.09;
    color = mix(color, reflection, 0.18 + fresnel * 0.48);
    float sunlight = pow(max(dot(reflected, uSun), 0.0), 110.0);
    float sunPath = pow(max(dot(reflected, uSun), 0.0), 9.0);
    color += vec3(1.0, 0.78, 0.50) * (sunlight * 1.25 + sunPath * 0.065);

    float crest = smoothstep(uAmplitude * 0.34, uAmplitude * 0.72, vSea.x);
    float flecks = uQuality > 0.5 ? smoothstep(0.72, 0.9, noise(p * 3.6)) : 0.0;
    float shore = (1.0 - smoothstep(0.0, 9.0, vWorld.z))
                * smoothstep(-2.0, 0.0, vWorld.z);
    float breakers = pow(0.5 + 0.5 * sin(vWorld.z * 2.0 - uTime * 1.7
                                       + sin(vWorld.x * 0.18)), 10.0) * shore;
    float boardWake = wake(localPosition(uBoard), 0.4, uActivity.x);
    float animalWake = wake(localPosition(uAnimal), 0.25, uActivity.y);
    float foam = clamp(crest * flecks * 0.28 + breakers * 0.55
                       + boardWake * 0.48 + animalWake * 0.16, 0.0, 0.72);
    color = mix(color, uFoam, foam);
    float haze = 1.0 - exp(-range * range * 0.000012);
    color = mix(color, uHorizon, haze);
    // Opaque animals render first; the translucent surface tints submerged parts only.
    float alpha = mix(0.51 + fresnel * 0.13, 1.0, haze);
    gl_FragColor = vec4(color, clamp(alpha + foam * 0.15, 0.0, 1.0));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const skyVertex = `
  varying vec3 vDirection;
  void main() {
    vDirection = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position.z = gl_Position.w;
  }
`;

const skyFragment = `
  uniform vec3 uSun;
  uniform vec3 uTop;
  uniform vec3 uHorizon;
  varying vec3 vDirection;
  void main() {
    vec3 direction = normalize(vDirection);
    float height = smoothstep(-0.02, 0.7, direction.y);
    vec3 color = mix(uHorizon, uTop, height);
    float sun = max(dot(direction, uSun), 0.0);
    color += vec3(0.50, 0.27, 0.12) * pow(sun, 14.0);
    color += vec3(0.40, 0.28, 0.16) * pow(sun, 180.0);
    float disc = smoothstep(0.99925, 0.99957, sun);
    color = mix(color, vec3(2.4, 1.85, 1.2), disc);
    float wisps = sin(direction.x * 22.0 + direction.z * 16.0
                      + sin(direction.x * 13.0) * 2.0);
    wisps = smoothstep(0.15, 0.95, wisps)
          * smoothstep(0.05, 0.12, direction.y)
          * (1.0 - smoothstep(0.17, 0.30, direction.y));
    color = mix(color, uHorizon, wisps * 0.14);
    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function geometryBuilder() {
  const positions = [];
  const colors = [];
  const indices = [];
  const shade = new THREE.Color();
  function vertex(x, y, z, color) {
    const index = positions.length / 3;
    positions.push(x, y, z);
    colors.push(color.r, color.g, color.b);
    return index;
  }
  return {
    body(profile, top, belly, sides = 20) {
      const start = positions.length / 3;
      for (const [z, width, height, center = 0] of profile) {
        for (let side = 0; side <= sides; side++) {
          const angle = side / sides * TAU;
          const vertical = Math.sin(angle);
          const blend = THREE.MathUtils.smoothstep(vertical, -0.4, 0.35);
          shade.copy(belly).lerp(top, blend);
          vertex(Math.cos(angle) * width, vertical * height + center, z, shade);
        }
      }
      for (let ring = 0; ring < profile.length - 1; ring++) {
        for (let side = 0; side < sides; side++) {
          const a = start + ring * (sides + 1) + side;
          const b = a + sides + 1;
          indices.push(a, b, a + 1, b, b + 1, a + 1);
        }
      }
    },
    fin(outline, axis, thickness, color) {
      const a = outline[0];
      const b = outline[1];
      const c = outline[2];
      const alignment = ((b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1])) * axis[0]
        + ((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])) * axis[1]
        + ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) * axis[2];
      if (alignment < 0) outline = [...outline].reverse();
      const start = positions.length / 3;
      const count = outline.length;
      for (const sign of [-1, 1]) {
        for (const point of outline) {
          vertex(point[0] + axis[0] * thickness * sign,
            point[1] + axis[1] * thickness * sign,
            point[2] + axis[2] * thickness * sign, color);
        }
      }
      for (let i = 1; i < count - 1; i++) {
        indices.push(start, start + i + 1, start + i,
          start + count, start + count + i, start + count + i + 1);
      }
      for (let i = 0; i < count; i++) {
        const next = (i + 1) % count;
        indices.push(start + i, start + next, start + count + i,
          start + next, start + count + next, start + count + i);
      }
    },
    finish() {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geometry.setIndex(indices);
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
      return geometry;
    },
  };
}

function waterGrid(segments) {
  const geometry = new THREE.PlaneGeometry(2, 2, segments, segments);
  const positions = geometry.attributes.position;
  const stretch = (value) => {
    const distance = Math.abs(value);
    const metres = distance <= 0.8 ? distance * 87.5
      : 70 + 1130 * Math.expm1((distance - 0.8) * 30) / Math.expm1(6);
    return Math.sign(value) * metres;
  };
  // Keep metre-scale cells around both swimmer and animal; stretch only the horizon.
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const z = -positions.getY(i);
    positions.setXYZ(i, stretch(x), 0, stretch(z));
  }
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * An asset-free, illustrative coastal scene, not a biological animal model.
 * The caller owns scheduling and supplies simulation time, including when paused.
 */
export function createOcean(canvas, {
  onError = () => {},
  onQualityChange = () => {},
} = {}) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
    stencil: false,
  });
  const geometries = new Set();
  const materials = new Set();
  const keepGeometry = (geometry) => { geometries.add(geometry); return geometry; };
  const keepMaterial = (material) => { materials.add(material); return material; };
  let observer;
  let disposed = false;
  let failed = false;
  let width = 1;
  let height = 1;
  let activeQuality = 'high';
  let requestedQuality = '';
  let camera;
  let water;
  let highGrid;
  let lowGrid;
  let oceanUniforms;
  let meanFrame = 1 / 60;
  let slowFrames = 0;
  let fastFrames = 0;
  let qualityCooldown = 0;

  function reportError(message) {
    if (disposed || failed) return;
    failed = true;
    // Shader errors may arrive inside renderer.render; let that draw unwind first.
    queueMicrotask(() => { if (!disposed) onError(message); });
  }
  function contextLost(event) {
    event.preventDefault();
    reportError('The 3D ocean lost its graphics context. Switching to the simplified ocean.');
  }
  function applySize() {
    if (disposed) return;
    // Bound fragment work on large displays as well as high-DPI phones.
    const pixelBudgetRatio = Math.min(1, Math.sqrt(240000 / (width * height)));
    const ratio = Math.min(window.devicePixelRatio || 1, activeQuality === 'high' ? 1.5 : pixelBudgetRatio);
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    if (camera) {
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    }
  }
  function resize() {
    if (disposed) return;
    width = Math.max(1, canvas.clientWidth || canvas.width || 1);
    height = Math.max(1, canvas.clientHeight || canvas.height || 1);
    applySize();
  }
  function selectQuality(quality) {
    activeQuality = quality;
    water.geometry = quality === 'high' ? highGrid : lowGrid;
    oceanUniforms.uQuality.value = quality === 'high' ? 1 : 0;
    slowFrames = 0;
    fastFrames = 0;
    qualityCooldown = 8;
    applySize();
    onQualityChange(`${quality === 'high' ? 'High' : 'Low'}${requestedQuality === 'auto' ? ' · auto' : ''}`);
  }
  function updateQuality(mode, dt) {
    if (mode !== requestedQuality) {
      requestedQuality = mode;
      meanFrame = 1 / 60;
      selectQuality(mode === 'auto' ? activeQuality : mode);
    }
    if (mode !== 'auto' || dt < 0.003 || dt > 0.12) return;
    meanFrame += (dt - meanFrame) * damp(1.5, dt);
    qualityCooldown = Math.max(0, qualityCooldown - dt);
    slowFrames = meanFrame > 0.026 ? slowFrames + dt : Math.max(0, slowFrames - dt);
    fastFrames = meanFrame < 0.018 ? fastFrames + dt : 0;
    if (activeQuality === 'high' && slowFrames > 2.5) selectQuality('low');
    else if (activeQuality === 'low' && fastFrames > 12 && qualityCooldown === 0) selectQuality('high');
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    observer?.disconnect();
    window.removeEventListener('resize', resize);
    canvas.removeEventListener('webglcontextlost', contextLost);
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }

  try {
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.debug.onShaderError = () => {
      reportError('This device could not draw the 3D ocean. Switching to the simplified ocean.');
    };
    canvas.addEventListener('webglcontextlost', contextLost);

    const scene = new THREE.Scene();
    const horizon = new THREE.Color('#b6cbbd');
    scene.fog = new THREE.FogExp2(horizon, 0.0036);
    camera = new THREE.PerspectiveCamera(49, 1, 0.08, 2600);
    const sun = new THREE.Vector3(-0.32, 0.2, 0.93).normalize();
    scene.add(new THREE.HemisphereLight('#d7ece3', '#346967', 2.2));
    const sunlight = new THREE.DirectionalLight('#ffe4bd', 2.7);
    sunlight.position.copy(sun).multiplyScalar(300);
    scene.add(sunlight);

    const sky = new THREE.Mesh(
      keepGeometry(new THREE.SphereGeometry(1800, 24, 12)),
      keepMaterial(new THREE.ShaderMaterial({
        vertexShader: skyVertex,
        fragmentShader: skyFragment,
        uniforms: {
          uSun: { value: sun },
          uTop: { value: new THREE.Color('#84b8be') },
          uHorizon: { value: horizon },
        },
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: false,
      })),
    );
    sky.renderOrder = -10;
    sky.frustumCulled = false;
    scene.add(sky);

    oceanUniforms = {
      uTime: { value: 0 },
      uAmplitude: { value: 0.18 },
      uPeriod: { value: 5.5 },
      uQuality: { value: 1 },
      uSun: { value: sun },
      uDeep: { value: new THREE.Color('#256f73') },
      uShallow: { value: new THREE.Color('#72a99a') },
      uHorizon: { value: horizon },
      uSky: { value: new THREE.Color('#8bbcc0') },
      uFoam: { value: new THREE.Color('#e3e9d8') },
      uBoard: { value: new THREE.Vector4() },
      uAnimal: { value: new THREE.Vector4() },
      uActivity: { value: new THREE.Vector2() },
      uCurrent: { value: new THREE.Vector2() },
    };
    highGrid = keepGeometry(waterGrid(176));
    lowGrid = keepGeometry(waterGrid(64));
    water = new THREE.Mesh(highGrid, keepMaterial(new THREE.ShaderMaterial({
      uniforms: oceanUniforms,
      vertexShader: oceanVertex,
      fragmentShader: oceanFragment,
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
    })));
    water.renderOrder = 5;
    water.frustumCulled = false;
    scene.add(water);

    const standard = (color, extra = {}) => keepMaterial(new THREE.MeshStandardMaterial({
      color, roughness: 0.72, metalness: 0, ...extra,
    }));
    const seabed = new THREE.Mesh(
      keepGeometry(new THREE.PlaneGeometry(2600, 2600)),
      keepMaterial(new THREE.MeshBasicMaterial({ color: '#346f71' })),
    );
    seabed.rotation.x = -Math.PI / 2;
    seabed.position.y = -18;
    scene.add(seabed);
    const sphere = keepGeometry(new THREE.SphereGeometry(1, 14, 10));
    const capsule = keepGeometry(new THREE.CapsuleGeometry(1, 1, 4, 8));
    const transform = new THREE.Object3D();
    function ellipsoid(parent, material, x, y, z, sx, sy, sz) {
      const mesh = new THREE.Mesh(sphere, material);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      parent.add(mesh);
      return mesh;
    }
    function eyes(parent, positions, radius = 0.055) {
      const mesh = new THREE.InstancedMesh(sphere, standard('#152c2c', { roughness: 0.22 }), positions.length);
      for (let i = 0; i < positions.length; i++) {
        transform.position.set(...positions[i]);
        transform.rotation.set(0, 0, 0);
        transform.scale.setScalar(radius);
        transform.updateMatrix();
        mesh.setMatrixAt(i, transform.matrix);
      }
      parent.add(mesh);
      return mesh;
    }
    function lines(parent, points, color, opacity = 0.75) {
      const geometry = keepGeometry(new THREE.BufferGeometry());
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
      const line = new THREE.LineSegments(geometry, keepMaterial(new THREE.LineBasicMaterial({
        color, transparent: true, opacity, depthWrite: false,
      })));
      // Draw markings before the surface so they are also tinted underwater.
      line.renderOrder = 1;
      parent.add(line);
    }
    function terrain(x, z, sx, sz, peak) {
      const geometry = keepGeometry(new THREE.PlaneGeometry(sx, sz, 32, 16));
      const positions = geometry.attributes.position;
      const colors = new Float32Array(positions.count * 3);
      const low = new THREE.Color('#adba9b');
      const high = new THREE.Color('#6e9280');
      const shade = new THREE.Color();
      for (let i = 0; i < positions.count; i++) {
        const px = positions.getX(i);
        const pz = -positions.getY(i);
        const nx = px / sx * 2;
        const nz = pz / sz * 2;
        const envelope = Math.max(0, 1 - nx * nx) * Math.max(0, 1 - nz * nz);
        const ridge = 0.62 + 0.25 * Math.sin(nx * 6 + nz * 3) + 0.13 * Math.cos(nx * 12 - nz * 5);
        const y = envelope * ridge * peak - 0.45;
        positions.setXYZ(i, px, y, pz);
        shade.copy(low).lerp(high, clamp(y / peak, 0, 1));
        shade.toArray(colors, i * 3);
      }
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geometry.computeVertexNormals();
      const mesh = new THREE.Mesh(geometry, standard('#ffffff', { vertexColors: true, roughness: 1 }));
      mesh.position.set(x, 0, z);
      scene.add(mesh);
    }
    terrain(210, 170, 330, 300, 28);
    terrain(0, -115, 1000, 225, 22);
    const beach = new THREE.Mesh(
      keepGeometry(new THREE.BoxGeometry(1000, 0.26, 13)),
      standard('#ddd0aa', { roughness: 1 }),
    );
    beach.position.set(0, -0.04, -5);
    scene.add(beach);

    const swimTime = { value: 0 };
    const swimGain = { value: 1 };
    function swimmingMaterial(start, span, strength) {
      const material = standard('#ffffff', { vertexColors: true, roughness: 0.48 });
      material.onBeforeCompile = (shader) => {
        shader.uniforms.uSwimTime = swimTime;
        shader.uniforms.uSwimGain = swimGain;
        const bending = `
          uniform float uSwimTime;
          uniform float uSwimGain;
          float bendWeight(float z) {
            return clamp((${start.toFixed(3)} - z) / ${span.toFixed(3)}, 0.0, 1.0);
          }
          float bend(float z) {
            float w = bendWeight(z);
            return sin(uSwimTime + z * 1.35) * w * w * ${strength.toFixed(3)} * uSwimGain;
          }
          float bendSlope(float z) {
            float w = bendWeight(z);
            float dw = (w > 0.0 && w < 1.0) ? -1.0 / ${span.toFixed(3)} : 0.0;
            return (cos(uSwimTime + z * 1.35) * 1.35 * w * w
              + sin(uSwimTime + z * 1.35) * 2.0 * w * dw)
              * ${strength.toFixed(3)} * uSwimGain;
          }
        `;
        shader.vertexShader = bending + shader.vertexShader;
        shader.vertexShader = shader.vertexShader.replace(
          '#include <beginnormal_vertex>',
          '#include <beginnormal_vertex>\nobjectNormal.z -= objectNormal.x * bendSlope(position.z);',
        ).replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\ntransformed.x += bend(position.z);',
        );
      };
      material.customProgramCacheKey = () => `coastal-swim:${start}:${span}:${strength}`;
      return material;
    }
    const animals = new THREE.Group();
    scene.add(animals);

    const shark = new THREE.Group();
    animals.add(shark);
    const sharkTop = new THREE.Color('#526665');
    const sharkBelly = new THREE.Color('#d7ded0');
    const finColor = new THREE.Color('#425a59');
    const sharkBuilder = geometryBuilder();
    sharkBuilder.body([
      [2.55, 0.025, 0.035], [2.4, 0.18, 0.15], [2.05, 0.32, 0.29],
      [1.65, 0.43, 0.39], [1.1, 0.55, 0.49], [0.5, 0.61, 0.55],
      [-0.1, 0.56, 0.5], [-0.7, 0.43, 0.37], [-1.25, 0.28, 0.24],
      [-1.8, 0.14, 0.13], [-2.25, 0.075, 0.09, 0.025],
    ], sharkTop, sharkBelly, 24);
    sharkBuilder.fin([[0, 0.43, 0.9], [0, 1.68, 0.1], [0, 0.96, -0.17], [0, 0.42, -0.85]],
      [1, 0, 0], 0.055, finColor);
    sharkBuilder.fin([[0, 0.23, -1.15], [0, 0.58, -1.48], [0, 0.16, -1.85]],
      [1, 0, 0], 0.035, finColor);
    for (const side of [-1, 1]) {
      sharkBuilder.fin([[side * 0.46, -0.12, 0.8], [side * 1.95, -0.4, -0.85],
        [side * 0.67, -0.3, -0.65], [side * 0.32, -0.25, -0.35]],
      [0, 1, 0], 0.045, finColor);
      sharkBuilder.fin([[side * 0.28, -0.16, -1.0], [side * 0.7, -0.24, -1.65],
        [side * 0.17, -0.18, -1.6]], [0, 1, 0], 0.025, finColor);
    }
    const sharkBody = new THREE.Mesh(keepGeometry(sharkBuilder.finish()), swimmingMaterial(1.7, 3.95, 0.23));
    shark.add(sharkBody);
    const sharkTail = new THREE.Group();
    shark.add(sharkTail);
    const tailBuilder = geometryBuilder();
    tailBuilder.fin([[0, 0.03, 0.14], [0, 1.18, -1.24], [0, 1.0, -1.38],
      [0, 0.08, -0.55]], [1, 0, 0], 0.045, finColor);
    tailBuilder.fin([[0, 0.03, 0.14], [0, -0.75, -0.98], [0, -0.55, -1.11],
      [0, 0.08, -0.55]], [1, 0, 0], 0.04, finColor);
    sharkTail.add(new THREE.Mesh(keepGeometry(tailBuilder.finish()),
      standard('#ffffff', { vertexColors: true, roughness: 0.5 })));
    eyes(shark, [[-0.347, 0.10, 1.96], [0.347, 0.10, 1.96]], 0.052);
    const gills = [];
    for (const side of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const z = 0.9 + i * 0.12;
        const x = side * (0.56 - i * 0.021);
        gills.push(x * 0.96, 0.22, z, x, -0.01, z - 0.025,
          x, -0.01, z - 0.025, x * 0.88, -0.23, z - 0.05);
      }
      gills.push(side * 0.08, -0.11, 2.43, side * 0.24, -0.22, 2.18,
        side * 0.24, -0.22, 2.18, side * 0.30, -0.24, 2.02);
    }
    lines(shark, gills, '#294844', 0.75);

    const seal = new THREE.Group();
    animals.add(seal);
    const sealBuilder = geometryBuilder();
    const sealTop = new THREE.Color('#69776d');
    sealBuilder.body([[1.25, 0.12, 0.25, 0.25], [0.8, 0.37, 0.48, 0.1],
      [0.1, 0.48, 0.52], [-0.6, 0.4, 0.38], [-1.25, 0.23, 0.2],
      [-1.65, 0.07, 0.07]], sealTop, new THREE.Color('#b9bca5'));
    for (const side of [-1, 1]) {
      sealBuilder.fin([[side * 0.35, -0.12, 0.5], [side * 0.96, -0.27, -0.38],
        [side * 0.67, -0.31, -0.72], [side * 0.3, -0.2, -0.2]], [0, 1, 0], 0.06, sealTop);
      sealBuilder.fin([[side * 0.06, 0, -1.45], [side * 0.5, -0.02, -2.02],
        [side * 0.08, -0.03, -2.15]], [0, 1, 0], 0.045, sealTop);
    }
    seal.add(new THREE.Mesh(keepGeometry(sealBuilder.finish()), swimmingMaterial(1, 2.65, 0.12)));
    const sealSkin = standard('#788477', { roughness: 0.4 });
    ellipsoid(seal, sealSkin, 0, 0.72, 0.97, 0.34, 0.61, 0.36);
    ellipsoid(seal, sealSkin, 0, 1.12, 1.13, 0.34, 0.37, 0.37);
    const muzzle = standard('#b8bca3');
    ellipsoid(seal, muzzle, -0.09, 1, 1.43, 0.17, 0.12, 0.13);
    ellipsoid(seal, muzzle, 0.09, 1, 1.43, 0.17, 0.12, 0.13);
    ellipsoid(seal, standard('#253e39'), 0, 1.08, 1.53, 0.065, 0.046, 0.04);
    eyes(seal, [[-0.245, 1.2, 1.35], [0.245, 1.2, 1.35]], 0.049);
    const whiskers = [];
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        whiskers.push(side * 0.13, 1.01, 1.5, side * 0.46, 0.94 + i * 0.045, 1.51 - i * 0.04);
      }
    }
    lines(seal, whiskers, '#d4d7bd', 0.65);

    const fish = new THREE.Group();
    animals.add(fish);
    const fishBuilder = geometryBuilder();
    const fishTop = new THREE.Color('#648d83');
    const fishFin = new THREE.Color('#9eac7c');
    fishBuilder.body([[1.3, 0.035, 0.055], [1, 0.17, 0.25],
      [0.45, 0.28, 0.47], [-0.15, 0.25, 0.43], [-0.7, 0.12, 0.23],
      [-1.1, 0.04, 0.08]], fishTop, new THREE.Color('#d9dfc9'));
    fishBuilder.fin([[0, 0.32, 0.55], [0, 0.79, 0.05], [0, 0.29, -0.5]],
      [1, 0, 0], 0.025, fishFin);
    fishBuilder.fin([[0, 0, -0.98], [0, 0.66, -1.68], [0, 0.1, -1.5]],
      [1, 0, 0], 0.03, fishFin);
    fishBuilder.fin([[0, 0, -0.98], [0, -0.66, -1.68], [0, -0.1, -1.5]],
      [1, 0, 0], 0.03, fishFin);
    for (const side of [-1, 1]) {
      fishBuilder.fin([[side * 0.2, -0.05, 0.55], [side * 0.58, -0.25, -0.05],
        [side * 0.21, -0.22, -0.22]], [0, 1, 0], 0.018, fishFin);
    }
    const fishGeometry = keepGeometry(fishBuilder.finish());
    const fishMaterial = swimmingMaterial(0.85, 2.55, 0.19);
    fish.add(new THREE.Mesh(fishGeometry, fishMaterial));
    eyes(fish, [[-0.165, 0.1, 0.99], [0.165, 0.1, 0.99]], 0.047);
    const school = new THREE.InstancedMesh(fishGeometry, fishMaterial, 3);
    const schoolPositions = [[-1.5, -0.22, -1.3], [1.5, -0.12, -0.8], [0.5, -0.3, -3.1]];
    for (let i = 0; i < schoolPositions.length; i++) {
      transform.position.set(...schoolPositions[i]);
      transform.rotation.set(0, i * 0.11 - 0.1, 0);
      transform.scale.setScalar(0.57 + i * 0.06);
      transform.updateMatrix();
      school.setMatrixAt(i, transform.matrix);
    }
    fish.add(school);

    const board = new THREE.Group();
    scene.add(board);
    const boardBuilder = geometryBuilder();
    boardBuilder.body([[1.6, 0.015, 0.02], [1.4, 0.22, 0.06], [0.95, 0.35, 0.075],
      [0, 0.41, 0.095], [-0.9, 0.34, 0.08], [-1.35, 0.2, 0.05],
      [-1.5, 0.035, 0.02]], new THREE.Color('#ead9ac'), new THREE.Color('#a7baa3'));
    board.add(new THREE.Mesh(keepGeometry(boardBuilder.finish()),
      standard('#ffffff', { vertexColors: true, roughness: 0.45 })));
    const stripe = new THREE.Mesh(
      keepGeometry(new THREE.BoxGeometry(0.034, 0.008, 2.65)), standard('#899c80'),
    );
    stripe.position.y = 0.095;
    board.add(stripe);
    const surfer = new THREE.Group();
    board.add(surfer);
    const suit = standard('#31544d', { roughness: 0.68 });
    const skin = standard('#bf9477');
    ellipsoid(surfer, suit, 0, 0.22, 0.07, 0.26, 0.17, 0.6);
    ellipsoid(surfer, suit, 0, 0.19, -0.53, 0.23, 0.12, 0.24);
    ellipsoid(surfer, skin, 0, 0.39, 0.81, 0.17, 0.20, 0.18);
    ellipsoid(surfer, standard('#564e3d'), 0, 0.49, 0.78, 0.174, 0.125, 0.175);
    const arms = [];
    for (const side of [-1, 1]) {
      ellipsoid(surfer, suit, side * 0.115, 0.15, -1, 0.095, 0.10, 0.43);
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.24, 0.22, 0.4);
      const upperArm = new THREE.Mesh(capsule, suit);
      upperArm.scale.set(0.075, 0.15, 0.075);
      upperArm.position.y = -0.2;
      shoulder.add(upperArm);
      const forearm = new THREE.Group();
      forearm.position.y = -0.4;
      forearm.rotation.x = 0.6;
      const lowerArm = new THREE.Mesh(capsule, skin);
      lowerArm.scale.set(0.06, 0.135, 0.06);
      lowerArm.position.y = -0.16;
      forearm.add(lowerArm);
      shoulder.add(forearm);
      surfer.add(shoulder);
      arms.push(shoulder);
    }

    const desiredPosition = new THREE.Vector3();
    const desiredTarget = new THREE.Vector3();
    const cameraTarget = new THREE.Vector3();
    const forward = new THREE.Vector3();
    const right = new THREE.Vector3();
    const cameraUp = new THREE.Vector3();
    let viewBlend = 0;
    let previousTime = null;
    let previousView = 'third';
    let previousLook = 0;
    let previousKind = '';
    let previousAspect = 0;
    let controlsSettling = 0;
    let smoothedLook = 0;

    function render(frame, options = {}) {
      if (disposed || failed || !frame?.player || !frame?.animal) return;
      try {
        const dt = Number.isFinite(options.dt) ? clamp(options.dt, 0, 0.25) : 1 / 60;
        const mode = options.quality === 'low' || options.quality === 'high' ? options.quality : 'auto';
        updateQuality(mode, dt);
        const time = frame.elapsed;
        const player = frame.player;
        const animal = frame.animal;
        const condition = frame.conditions || 'calm';
        const reduced = Boolean(options.reducedMotion);
        const firstPerson = options.view === 'first';
        const look = Number.isFinite(options.look) ? options.look : 0;
        const fresh = previousTime === null || time < previousTime || previousKind !== frame.kind;
        const simulationDt = fresh ? 0 : clamp(time - previousTime, 0, 0.1);
        if (look !== previousLook || options.view !== previousView || camera.aspect !== previousAspect) controlsSettling = 1;
        const cameraDt = controlsSettling > 0 ? dt : simulationDt;
        controlsSettling = Math.max(0, controlsSettling - dt);
        const cameraBlend = fresh || reduced ? 1 : damp(5, cameraDt);
        viewBlend = fresh || reduced ? Number(firstPerson)
          : THREE.MathUtils.lerp(viewBlend, Number(firstPerson), damp(7, cameraDt));
        smoothedLook = fresh || reduced ? look
          : smoothedLook + Math.atan2(Math.sin(look - smoothedLook), Math.cos(look - smoothedLook)) * damp(10, cameraDt);

        oceanUniforms.uTime.value = time;
        oceanUniforms.uAmplitude.value = frame.wave?.amplitude ?? 0.18;
        oceanUniforms.uPeriod.value = frame.wave?.period ?? 5.5;
        oceanUniforms.uCurrent.value.set(frame.current?.x || 0, frame.current?.z || 0);
        oceanUniforms.uBoard.value.set(player.x, player.z, Math.sin(player.heading), Math.cos(player.heading));
        oceanUniforms.uAnimal.value.set(animal.x, animal.z, Math.sin(animal.heading), Math.cos(animal.heading));
        oceanUniforms.uActivity.value.set(clamp(player.speed * 0.6 + player.effort * 0.35, 0, 1),
          frame.kind === 'shark' ? clamp(animal.speed * 0.35, 0, 0.7) : 0.08);
        water.position.set(player.x, 0, player.z);
        seabed.position.set(player.x, -18, player.z);

        const playerSea = sampleSea(player.x, player.z, time, condition);
        const headingSin = Math.sin(player.heading);
        const headingCos = Math.cos(player.heading);
        const pitch = -Math.atan(playerSea.dx * headingSin + playerSea.dz * headingCos);
        const roll = Math.atan(playerSea.dx * headingCos - playerSea.dz * headingSin);
        board.position.set(player.x, playerSea.height + 0.08, player.z);
        board.rotation.set(pitch * 0.8, player.heading, roll * 0.8, 'YXZ');
        surfer.visible = viewBlend < 0.72;
        const stroke = time * 2.5;
        arms[0].rotation.set(0.8 + Math.sin(stroke) * player.effort * 0.95, 0, -0.7, 'XYZ');
        arms[1].rotation.set(0.8 + Math.sin(stroke + Math.PI) * player.effort * 0.95, 0, 0.7, 'XYZ');

        shark.visible = frame.kind === 'shark';
        seal.visible = frame.kind === 'seal';
        fish.visible = frame.kind === 'fish';
        animals.position.set(animal.x, animal.y, animal.z);
        animals.rotation.set(0, animal.heading, Math.sin(time * 0.7) * 0.025, 'YXZ');
        swimTime.value = time * (frame.kind === 'fish' ? 4.2 : frame.kind === 'seal' ? 2 : 2.6);
        swimGain.value = clamp(0.55 + animal.speed * 0.3, 0.55, 1.15);
        const tailPhase = swimTime.value - 2.25 * 1.35;
        sharkTail.position.set(Math.sin(tailPhase) * 0.23 * swimGain.value, 0.025, -2.25);
        sharkTail.rotation.y = Math.atan(Math.cos(tailPhase) * 1.35 * 0.23 * swimGain.value);

        forward.set(animal.x - player.x, 0, animal.z - player.z);
        const separation = Math.max(0.1, forward.length());
        forward.multiplyScalar(1 / separation);
        right.set(forward.z, 0, -forward.x);
        const orbit = smoothedLook;
        const orbitX = forward.x * Math.cos(orbit) + right.x * Math.sin(orbit);
        const orbitZ = forward.z * Math.cos(orbit) + right.z * Math.sin(orbit);
        forward.set(orbitX, 0, orbitZ);
        right.set(forward.z, 0, -forward.x);
        const back = THREE.MathUtils.lerp(12, 0.85, viewBlend);
        const side = THREE.MathUtils.lerp(2.2 * clamp(camera.aspect, 0.55, 1), 0.03, viewBlend);
        const eyeHeight = THREE.MathUtils.lerp(5.3, 1.02, viewBlend);
        const bob = reduced ? 0 : playerSea.height * (0.32 + viewBlend * 0.23)
          + Math.sin(time * 0.9) * 0.025;
        desiredPosition.set(player.x - forward.x * back + right.x * side,
          eyeHeight + bob, player.z - forward.z * back + right.z * side);
        // Frame the nearest board tip above the controls, including on tall mobile canvases.
        const safeBottom = clamp(1 - 108 / height, 0.6, 0.82);
        const lowerAngle = Math.atan((safeBottom * 2 - 1) * Math.tan(49 * Math.PI / 360));
        const boardAngle = Math.atan2(5.3 + bob - board.position.y + 0.15, 10.2);
        const framingPitch = Math.max(0.08, boardAngle - lowerAngle);
        const framingDistance = Math.max(4, (5.18 + bob) / Math.tan(framingPitch) - 12);
        const thirdFocus = clamp(separation * 0.7, 4, framingDistance);
        const focusDistance = THREE.MathUtils.lerp(thirdFocus, Math.max(7, separation), viewBlend);
        desiredTarget.set(player.x + forward.x * focusDistance, 0.12,
          player.z + forward.z * focusDistance);
        if (fresh) {
          camera.position.copy(desiredPosition);
          cameraTarget.copy(desiredTarget);
        } else {
          camera.position.lerp(desiredPosition, cameraBlend);
          cameraTarget.lerp(desiredTarget, cameraBlend);
        }
        const cameraRoll = reduced ? 0 : Math.sin(time * 0.57) * 0.004 + roll * 0.07;
        cameraUp.set(right.x * cameraRoll, 1, right.z * cameraRoll).normalize();
        camera.up.copy(cameraUp);
        camera.lookAt(cameraTarget);
        const fov = THREE.MathUtils.lerp(49, 54, viewBlend);
        if (Math.abs(camera.fov - fov) > 0.001) {
          camera.fov = fov;
          camera.updateProjectionMatrix();
        }
        sky.position.copy(camera.position);
        previousTime = time;
        previousView = options.view;
        previousLook = look;
        previousKind = frame.kind;
        previousAspect = camera.aspect;
        renderer.render(scene, camera);
      } catch (error) {
        console.error('Unable to render the 3D ocean.', error);
        reportError('The 3D ocean is unavailable on this device. Switching to the simplified ocean.');
      }
    }

    resize();
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry || disposed) return;
        width = Math.max(1, entry.contentRect.width);
        height = Math.max(1, entry.contentRect.height);
        applySize();
      });
      observer.observe(canvas);
    }
    window.addEventListener('resize', resize);
    return { render, resize, dispose, is3D: true };
  } catch (error) {
    dispose();
    throw error;
  }
}
