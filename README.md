# Between the Sets

A small, browser-based ocean-awareness exercise for surfers. Choose a shark, seal, or fish encounter, practice a response, and review a five-second schematic replay of the simulated relative path. It works on desktop and mobile; no build system or server-side application is required.

## Run locally

Open `index.html` in a modern browser, or serve the files from this directory:

```sh
python3 -m http.server 3000
```

Visit `http://localhost:3000`. For static hosting, publish `index.html`, `style.css`, `game.js`, and `replay.js` together at the same path.

Choose an encounter and a response, then start. You can change responses while running, pause or resume, reset, and switch between first- and third-person views. On desktop, keys `1`–`3` select a response, `V` changes view, and Space pauses or resumes when focus is outside interactive controls. The replay appears after the model reaches shore or the animal gets close.

## What the model means

This is an educational illustration, not a scientifically validated model of animal behavior, a prediction of an attack, a survival calculator, or a substitute for local safety advice. Wild animals are unpredictable. A movement pattern or fin alone cannot reliably establish an animal's identity or intent. Follow local beach warnings and lifeguard instructions.

The simulation starts with an arbitrary 45 m to shore and 35 m to the animal. It reduces shore distance at assumed rates of 0.75 m/s for steady movement, 1 m/s for splashing, or zero for stillness. The displayed estimated time to shore is the remaining distance divided by the selected rate, rounded up; it assumes that rate stays constant and ignores currents, fatigue, waves, and the animal. The model's approach rates are also invented teaching parameters, not measured species behavior. A close-approach pause or reaching shore is a simulation state, not a prediction of an attack or an assurance of safety.

The five-second replay compresses the simulated encounter into a schematic relative view. It is derived from the illustration's distance and oscillation, not real tracking data or a verified shark swimming pattern. The app does not calculate survival probabilities or endorse a product's effectiveness.

If a shark tries to bite, fight back; when safe, leave the water, alert others, call emergency services, and apply firm direct pressure to serious bleeding. Guidance and local conditions can change, so consult qualified local authorities and current sources.

## Further reading

- [Florida Museum International Shark Attack File: shark safety quick tips](https://www.floridamuseum.ufl.edu/shark-attacks/reduce-risk/quick-tips/)
- [NSW SharkSmart](https://www.sharksmart.nsw.gov.au/) — local shark safety information and alerts.
- [Surfline](https://www.surfline.com/) — surf forecasts, reports, and cameras.
- [Sharkbanz](https://www.sharkbanz.com/) — commercial shark-deterrent product information; inclusion is not an endorsement or a guarantee of protection.

## Files

- `index.html` — interface, field guide, and resource links.
- `style.css` — responsive presentation.
- `game.js` — controls, illustrative simulation, and ocean rendering.
- `replay.js` — five-second schematic encounter replay.
