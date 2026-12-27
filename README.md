# Orbit

An interactive planet studio. Drag to turn a world, pinch or scroll to zoom, and press Space to start its rotation. Try P for 12 editable presets, R for a new world, F for focus mode, or ? for the keyboard guide and light controls.

## Run

Use Node 24 and npm. Install from the lockfile with `npm ci` and start Vite with `npm run dev`. No application credentials, API or database are required. This repository sets a checkout-local npm cache because the cloud user's home directory may be read-only.

- `npm run build` checks types and writes a static site in `dist/`. Serve it at the site root. Use `npm run preview` for local production checks.
- `npm run portable` creates `dist/Orbit.html` with its script, art, type and third-party notices inline. Open this file in a modern desktop browser. Run this after the site build if you need both outputs.
- `npm test` validates the world format, randomized worlds and editable links.
- `npm run test:e2e` builds the portable edition and runs Playwright against the Vite dev server. It uses `CHROMIUM_PATH`, or the system Chromium at `/usr/bin/chromium`, or Playwright's own Chromium. If none is installed, run `npx playwright install chromium`.

## Keep a world

**Save** stores a snapshot in **My worlds**. Choose **Backup** there to download your full library. Import merges the backup with the worlds you already have and skips duplicates. The editor also remembers the last working copy in this browser. Browser storage is local to the browser and site, can be cleared, and can be restricted when opening a local file. Download a project from **Export → Project** for a durable copy. Restore it through **My worlds → Import**.

The web edition encodes the planet name, settings, camera and shot framing in the link fragment. Anyone with the link and access to that app can edit a copy. Local development links work only where the same local app is running. The portable edition offers **Save editable HTML** instead. That copy contains the studio and one world, with no library or server dependency.

## Rendering and output

- WebGL 2 draws the planet, shadows, atmosphere, moons and ring system. Canvas 2D generates the sky. The CPU fallback approximates the terrain and reflections on devices without WebGL 2. The viewport lowers resolution during interaction on slower devices.
- Image export renders to the chosen frame up to 3840 pixels on the long edge. The transparent option removes the sky. A very close zoom or wide rings can extend past the frame. Check the preview before downloading.
- In **Export → Video**, choose Turntable for a seamless rotation. Drift, Reveal, Flyby and Custom let you edit the start and end frames. Select a frame, drag to reposition and use the scale slider to crop. Scrub or play the preview before rendering.
- Video exports run for 4, 6, 12 or 20 seconds at 24, 30 or 60 fps, up to 1920 pixels on the long edge. MP4 needs an H.264 encoder. WebM uses VP9 or VP8. Both need WebCodecs in a supported browser, typically Chromium on HTTPS or localhost. Keep the tab open. Rendering may take longer than playback.
- **Export → 3D** requires WebGL 2. Choose GLB for a textured sphere with embedded materials or ZIP for individual 2K or 4K equirectangular maps and setup notes. The surface excludes lighting, atmosphere, moons and rings. Lava worlds include emission. The GLB uses normal mapping for relief. The ZIP includes a separate 16-bit height map. Height and roughness are artistic approximations.
- All computation stays in the browser. No external fonts, analytics or rendering services are used. See `public/THIRD_PARTY.txt` for dependencies and notices.
