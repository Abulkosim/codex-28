# Orbit

An interactive planet studio. Drag to turn a world, pinch or scroll to zoom, and press Space to start its rotation. Try R for a new world, F for focus mode, or ? for the keyboard guide and light controls.

## Run

Use Node 24 and npm. Install from the lockfile with `npm ci` and start Vite with `npm run dev`. No application credentials, API or database are required. This repository sets a checkout-local npm cache because the cloud user's home directory may be read-only.

- `npm run build` checks types and writes a static site in `dist/`. Serve it at the site root. Use `npm run preview` for local production checks.
- `npm run portable` creates `dist/Orbit.html` with its script, art, type and third-party notices inline. Open this file in a modern desktop browser. Run this after the site build if you need both outputs.
- `npm test` validates the world format, randomized worlds and editable links.
- `npm run test:e2e` builds the portable edition and runs Playwright against the Vite dev server. It uses `CHROMIUM_PATH`, or the system Chromium at `/usr/bin/chromium`, or Playwright's own Chromium. If none is installed, run `npx playwright install chromium`.

## Keep a world

**Save** makes a new snapshot in **My worlds**. The editor also remembers the last working copy in this browser. Browser storage is local to the browser and site, can be cleared, and can be restricted when opening a local file. Download a project from **Export → Project** for a durable copy. Restore it through **My worlds → Import**.

The web edition encodes the planet name, settings and camera in the link fragment. Anyone with the link and access to that app can edit a copy. Local development links work only where the same local app is running. The portable edition offers **Save editable HTML** instead. That copy contains the studio and one world, with no library or server dependency.

## Rendering and output

- WebGL 2 draws the planet, shadows, atmosphere, moons and ring system. Canvas 2D generates the sky. The CPU fallback approximates the terrain and reflections on devices without WebGL 2. The viewport lowers resolution during interaction on slower devices.
- Image export renders to the chosen frame up to 3840 pixels on the long edge. The transparent option removes the sky. A very close zoom or wide rings can extend past the frame. Check the preview before downloading.
- A video is one 6- or 12-second rotation, rendered frame by frame at 24 fps in WebM. Rotation speed in the editor affects live playback only. Video encoding needs WebCodecs and VP9 or VP8 support, typically in Chromium on HTTPS or localhost. Keep the tab open. Rendering may take longer than playback.
- All computation stays in the browser. No external fonts, analytics or rendering services are used. See `public/THIRD_PARTY.txt` for dependencies and notices.
