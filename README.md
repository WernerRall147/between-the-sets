# Between the Sets

A browser-based ocean-awareness exercise for surfers. Choose a shark, seal, or fish encounter, practice a response in a moving ocean, and review the actual simulated paths. The original coastal field-guide interface now surrounds a procedural 3D scene, with no downloaded models, textures, or audio assets.

**Live:** https://wernerrall147.github.io/between-the-sets/

**Lifelike presentation is not scientific validation.** This is an educational illustration, not a prediction of animal behavior, an attack or survival calculator, or a substitute for local safety advice.

## Run locally

Use Node.js 22.12+ (or 20.19+):

```sh
npm ci
npm run dev
```

Open the localhost URL printed by Vite (normally `http://127.0.0.1:5173`). Keep that terminal running. Unlike the original version, opening `index.html` directly or serving the source with Python is not supported: the Three.js dependency needs Vite.

For a production build:

```sh
npm run build
npm run preview
```

Publish the entire generated `dist/` directory to any static host. Relative asset paths support hosting in a subdirectory, including a repository-based GitHub Pages site. No application server or API keys are needed. Google Fonts are optional; local font fallbacks work without that service.

GitHub Pages deploys automatically: every push to `main` runs `.github/workflows/pages.yml`, which installs dependencies, runs the unit tests, builds, and publishes `dist/`. The repository's Pages source must be set to **GitHub Actions** (Settings → Pages), not a branch — serving the raw source from a branch will not work.

## On the water

Choose the animal and gentle swell, rolling swell, or cross-current. Start the encounter, then choose steady movement, stillness, or splashing. Changing the animal or water resets the encounter; changing your response or graphics quality does not.

- Drag horizontally on the water to look around; **Track animal** recenters the camera.
- Switch between a buoyant first-person board view and a third-person follow view.
- **Stable camera** suppresses camera bob and roll. It defaults on with the system's reduced-motion preference.
- **Ocean sound** is off until explicitly enabled. Procedurally generated surf audio fades out when paused.
- **Adaptive** graphics adjusts resolution and water detail under sustained frame pressure. **Battery saver** and **High detail** provide explicit overrides.
- Pause, resume, or reset at any time. Leaving the tab or scrolling away from the water pauses the encounter; resuming is always explicit.

Keyboard shortcuts, when not editing or activating another control:

| Key | Action |
| --- | --- |
| `1`, `2`, `3` | Steady, still, splash |
| `V` | First/third person |
| Left/right arrows | Look around |
| `T` | Track animal |
| Space | Start, pause, resume, or try again |
| Escape | Pause |

The encounter stops at the model shore or at 3 m separation. The five-second replay shows both recorded paths in world coordinates, not an animation reconstructed from a distance counter. Scrub to inspect a moment, or pause and replay. Reduced-motion sessions initially show the complete path without autoplay. Long recordings are progressively downsampled to bound memory while retaining both endpoints.

## SOS practice and safety references

**Smartwatch SOS** opens an Apple Watch Ultra 3 practice scenario and starts a small elapsed-time counter. **End practice** freezes it; **Reset SOS timer** clears it. This is a local stopwatch only: it never calls, messages, requests location, connects to a watch, or contacts a responder. It runs independently of encounter pause/reset and accounts for time spent in a background tab.

There is deliberately no simulated “help has answered” milestone or rescue ETA. Apple's satellite message-send guidance is not an emergency answering, dispatch or arrival estimate. Actual connectivity depends on the device, setup, country, carrier and surroundings; satellite SOS is text, not a voice call.

The on-page device guide compares Apple Watch Ultra 3, Pixel Watch, Garmin inReach, registered 406 MHz personal locator beacons, and item/location-sharing tools, with manufacturer and public-authority references. Check the linked current regional requirements before use.

The marine-life guide distinguishes cumulative sightings from annual confirmed bites, and both from individual exposure risk. It cites the ISAF 2025 worldwide summary, Shark Spotters' published cumulative observations and NOAA viewing guidance. These are dated reference figures, not a live feed, a personal risk calculation or parameters for the invented simulation. Other wildlife guidance explains species-specific hazards without inventing comparable sighting probabilities.

## What is simulated

`simulation.js` is independent of the renderer. It uses metre/second coordinates, a seeded route, smooth acceleration, linear/quadratic drag, current drift, modest effort/fatigue, and angular-acceleration-limited animal steering. The animal cruises, circles, and passes along its own water-anchored route; **the response buttons do not control or predict its intent**.

The player begins 45 model metres offshore; the animal begins roughly 35 m away. Water presets use invented currents of `(0.025, 0.015)`, `(-0.08, 0.08)`, and `(0.32, 0.2)` m/s in lateral/offshore coordinates. Three directional wave components share height and slope calculations between the physics and GPU water. Animal depths, dimensions, speeds, routes, current strengths and fatigue are presentation/teaching parameters, not measured species traits or validated hydrodynamics.

The illustrative shore estimate divides remaining shore distance by the current shoreward ground speed. It updates as acceleration, drag, effort and current change; it is unavailable when there is no shoreward progress. It does not account for real surf hazards, breaking-wave forces, navigation, or wildlife decisions.

Smoothness comes from a 60 Hz fixed simulation step, interpolated render poses, bounded catch-up after stalls, analytic GPU water normals, capped pixel ratio, adaptive quality with hysteresis, cached resize measurements, and no animation loop while the scene is offscreen. Paused/ready views stop rendering after their camera settles. A WebGL2 failure or context loss switches to an explicitly labelled Canvas 2D view without resetting the model.

A close-approach pause is not a prediction of an attack, and reaching the model shore is not a guarantee of safety. A movement pattern or fin alone cannot reliably establish an animal's identity or intent. Follow local warnings and lifeguards' instructions.

If a shark tries to bite, fight back; when safe, leave the water, alert others, call emergency services, and apply firm direct pressure to serious bleeding. Consult qualified local authorities and current sources.

## Checks

```sh
npm test
npx playwright install chromium
npm run test:browser
npm run build
```

Node tests cover deterministic frame schedules, movement and terminal-state invariants, currents, fatigue, wave derivatives, bounded catch-up, replay accuracy/memory, and SOS stopwatch start/stop/reset and page suspension. Playwright covers desktop/mobile controls, rendering, fallback, reduced motion, replay, SOS practice and responsive reference guides. Software-rendered browser tests are not a benchmark for physical phones; use Battery saver on constrained devices.

## Further reading

- [Florida Museum International Shark Attack File: shark safety quick tips](https://www.floridamuseum.ufl.edu/shark-attacks/reduce-risk/quick-tips/)
- [NSW SharkSmart](https://www.sharksmart.nsw.gov.au/) — local shark safety information and alerts.
- [Surfline](https://www.surfline.com/) — forecasts, reports, and cameras.
- [Sharkbanz](https://www.sharkbanz.com/) — commercial information; inclusion is not an endorsement or guarantee.
- [Three.js WebGLRenderer reference](https://threejs.org/docs/pages/WebGLRenderer.html) — graphics implementation reference.

## Files

- `index.html`, `style.css` — responsive interface, controls, field guide.
- `game.js` — lifecycle, input, fixed-step/render integration and accessible status.
- `smartwatch-sos.js` — independent local SOS practice stopwatch; no emergency integration.
- `simulation.js` — deterministic illustrative physics and shared wave model.
- `ocean.js` — procedural WebGL2 water, animals, board and cameras.
- `ocean-fallback.js` — lightweight Canvas 2D renderer for unavailable graphics.
- `ocean-audio.js` — opt-in procedural surf sound.
- `replay.js` — bounded path recording, interpolation and interactive overhead replay.
- `tests/` — model, recorder and browser regression coverage.
