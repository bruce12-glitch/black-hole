# Eventide Reach

A real-time 3D space flight sandbox in Three.js set inside a compact solar system orbiting next to a supermassive black hole.

**Live demo:** https://bruce12-glitch.github.io/black-hole---genie-4/

## What's in it

You fly a small zero-G scout ship around a moving solar system and right up to the edge of a rotating black hole.

- **Central star (Solis)** with a procedural photosphere and soft corona glow.
- **Pyros**, an inner rocky planet cracked with glowing magma channels.
- **Pelagia**, an ocean-and-cloud world with a cratered moon (Selene-Minor) and a rotating orbital research ring station.
- **Aresis**, a rust-red canyon planet wrapped in thin dust haze.
- **Boreas**, a banded gas giant with dense ice-and-rock rings you can fly through, weaving between tumbling boulders.
- **Asteroid belt** drifting in orbit between the inner and outer planets.
- **Supermassive black hole** dominating one side of the sky with an accretion disk, gravitational lensing halo, gas stream siphoned from Boreas, tidal pull, red-shift distortion, and an automatic emergency warp if you cross too close to the horizon.
- **Genie 4 Live World (optional)** — when run locally with the Express backend and a paid Gemini API key, you can hand off your current camera view into a live WebRTC Genie 4 session. (The static GitHub Pages build runs the full 3D flight simulation in-browser; Genie 4 needs the Node server.)

## Controls

| Input | Action |
| --- | --- |
| `W` / `S` | Forward / reverse thrust |
| `A` / `D` | Yaw left / right |
| `Up` / `Down` | Pitch |
| `Q` / `E` | Roll |
| `Shift` / `Space` | Boost thrusters |
| Click + drag | Steer ship |
| `H` | Toggle bottom waypoint dock |
| `R` | Reset ship to Pelagia orbit |
| `M` | Mute / unmute synthesized audio |
| `P` / `Esc` | Pause |

You can also jump straight to any planet, Boreas's rings, or the black hole rim from the bottom waypoint bar.

## Running locally

Requires Node.js 20+.

```bash
git clone https://github.com/bruce12-glitch/black-hole---genie-4.git
cd black-hole---genie-4
npm install
npm run dev
```

Open `http://localhost:3000`.

### Optional: Genie 4 Live World backend

Copy `.env.example` to `.env` and set `GEMINI_API_KEY` to a key with access to `models/genie-4`:

```bash
cp .env.example .env
```

The Express server in `server.ts` mints short-lived `v1beta` tokens at `POST /api/genie/session` so your API key stays on the server.

## Scripts

- `npm run dev` — starts the Express + Vite dev server on port `3000`
- `npm run build` — builds the static bundle into `dist/`
- `npm run lint` — runs TypeScript type checking (`tsc --noEmit`)
- `npx tsx --test src/sim/physics.test.ts src/genie/genieHelpers.test.ts` — runs unit tests for flight physics, gravity/ring checks, and Genie payload helpers

## Stack

React 19, TypeScript, Three.js, Tailwind CSS, Vite, Express, and `@google/genai`.
