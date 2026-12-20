# PracticeWorld

[Open the live platform](https://www.practiceworld.site/worlds.html)

PracticeWorld is a browser-based platform for interactive 3D practice. The courtroom includes guided advocacy exercises, a hearing simulator, and animated courtroom participants. The project also contains a data centre, discussion worlds, and Unity and Quest prototypes.

![The judge and a barrister in the web renderer](docs/court-dress.png)

## Run locally

Use a current Node.js installation. From the repository root, run the following commands to install dependencies and rebuild the homepage and mobile interface.

```sh
npm ci
npm run build
```

To preview the bundled scenes on a local HTTP server, run `python -m http.server 8080 --bind 127.0.0.1 --directory dist` and open [the world library](http://127.0.0.1:8080/worlds.html). The scene modules and assets in `dist` are part of the source tree. Keep them when rebuilding.

The static server supports the 3D content. Voice, tutor and live conversation features require the serverless functions in `api` and a server-side `OPENAI_API_KEY`. Keep the key in the deployment environment. To mirror the hosted layout, serve the contents of `dist` at the site root with `api` alongside them.

## Courtroom

The judge wears gold braid and a full-bottom wig. Both counsel share the barrister model. The clerk and witness retain their original outfits. The runtime drives the gown's seated and stride shapes from the existing animation rig.

* The editable model generator is in `scripts/build-court-dress.py`. Run `blender --background --factory-startup --python-exit-code 1 --python scripts/build-court-dress.py` with Blender 4.5. The two GLBs and the editable scene appear in `build/court-dress`. After inspection, copy the GLBs into `dist/assets` and update the version in `dist/world-actor.js`.
* Run `node scripts/test-fct-court.cjs` and `node --test scripts/test-court-walk.mjs` for the exercise and walking checks.
* For the browser test, install Google Chrome and run `npm install --no-save --package-lock=false playwright-core`, then `node scripts/test-court-dress.cjs`. It starts a loopback server, blocks API calls, and checks the entrance sequence and the three seated outfits in both hearing modes.

## Project layout

| Directory | Contents |
| --- | --- |
| `src` | Homepage and mobile interface sources |
| `dist` | Browser runtime, world pages, 3D models, and media |
| `api` | Server-side tutor, speech, and realtime handlers |
| `worlds` | World descriptions and actor permissions |
| `scripts`, `tools` | Build, conversion, and verification utilities |
| `Unity/PracticeWorld`, `Unity/Quest` | Platform prototypes with separate setup notes |

Courtroom scenarios are educational simulations. They do not provide legal advice.


[Rear view of the pleating and wigs](docs/court-dress-back.png)
