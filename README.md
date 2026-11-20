# LAST STEP — 3D Multiplayer Survival Elimination Game

[![FastAPI](https://img.shields.io/badge/FastAPI-0.115+-009688.svg?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com)
[![React](https://img.shields.io/badge/React-19.0+-61DAFB.svg?logo=react&logoColor=black)](https://react.dev)
[![Three.js](https://img.shields.io/badge/Three.js-R170+-black.svg?logo=threedotjs&logoColor=white)](https://threejs.org)
[![Vite](https://img.shields.io/badge/Vite-8.0+-646CFF.svg?logo=vite&logoColor=white)](https://vitejs.dev)
[![TailwindCSS](https://img.shields.io/badge/Tailwind-4.0+-38B2AC.svg?logo=tailwind-css&logoColor=white)](https://tailwindcss.com)
[![Pytest](https://img.shields.io/badge/Pytest-74%2F74%20Passed-brightgreen.svg?logo=pytest&logoColor=white)](https://pytest.org)
[![Node Tests](https://img.shields.io/badge/Node%20Test-83%2F83%20Passed-brightgreen.svg?logo=node.js&logoColor=white)](https://nodejs.org)
[![Security Audit](https://img.shields.io/badge/Vulnerabilities-0%20(npm%20audit)-brightgreen.svg)](https://docs.npmjs.com/cli/commands/npm-audit)

**LAST STEP** is a high-performance 3D real-time multiplayer survival elimination game. Players must sprint across a 190-meter open hazard arena to reach the goal line while an authoritative mechanical surveillance automaton monitors player movement during stop signals.

---

## Table of Contents
- [Architecture & Tech Stack](#architecture--tech-stack)
- [Key Systems](#key-systems)
  - [Server-Authoritative Room Lifecycle](#1-server-authoritative-room-lifecycle)
  - [Surveillance & Anti-Cheat Validation](#2-surveillance--anti-cheat-validation)
  - [Dual Camera & Live Automaton CCTV](#3-dual-camera--live-automaton-cctv)
  - [Audio Architecture](#4-audio-architecture)
  - [Mobile & Touch Controls](#5-mobile--touch-controls)
- [Project Layout](#project-layout)
- [Quickstart Guide](#quickstart-guide)
  - [Prerequisites](#prerequisites)
  - [Local Development](#local-development)
  - [Docker Setup](#docker-setup)
- [Configuration Reference](#configuration-reference)
- [Testing & Quality Verification](#testing--quality-verification)
- [Production Deployment](#production-deployment)
- [Controls](#controls)
- [License](#license)

---

## Architecture & Tech Stack

```
   ┌────────────────────────────────────────────────────────┐
   │                  CLIENT (Vite SPA)                     │
   │  React 19 • Three.js • React Three Fiber • Zustand      │
   │  Tailwind CSS v4 • Web Audio API • Touch Controller    │
   └───────────────▲───────────────────────▲────────────────┘
                   │ HTTP                  │ WebSocket
                   │ (REST)                │ (20-30Hz Bi-dir)
   ┌───────────────▼───────────────────────▼────────────────┐
   │                  BACKEND (FastAPI ASGI)                │
   │  FastAPI • Uvicorn • Pydantic v2 • Asyncio Engine      │
   │  Server-Authoritative Room & Game Physics Loops        │
   └────────────────────────────────────────────────────────┘
```

- **Frontend**: React 19, Three.js (R170+), `@react-three/fiber`, Zustand v5, Tailwind CSS v4.
- **Backend**: Python 3.11+, FastAPI 0.115+, Uvicorn ASGI, WebSockets, Pydantic v2.
- **Protocol**: Bidirectional JSON WebSockets with sequence indexing and client extrapolation.

---

## Key Systems

### 1. Server-Authoritative Room Lifecycle
- **Continuous Match Flow**:
  Lobby -> Ready Check -> Countdown -> Active Trial -> Match Over -> Results -> Return to Same Lobby.
- Rooms support unlimited consecutive rematches without server restart or room recreation.
- Host migration transfers lobby leadership automatically if the host disconnects.
- Eliminated players seamlessly transition to Ghost Mode (non-colliding spectating avatar).

### 2. Surveillance & Anti-Cheat Validation
- **Surveillance Timing**:
  - Green Light: Automaton faces away toward the arena boundary.
  - Red Light: A 1.35-second cubic-eased head rotation followed by a 150ms settling period before surveillance scanning.
  - Active Scanning: Dynamic side-to-side sweeping during active stop surveillance.
- **Authoritative Validation**:
  - Planar movement velocity clamped to 7.2 m/s (sprint) and 4.4 m/s (walk).
  - Displacement threshold of 0.04m and velocity threshold of 0.15 m/s during surveillance.
  - Jumping during surveillance is strictly forbidden and authoritative.

### 3. Dual Camera & Live Automaton CCTV
- Toggle between third-person camera (orbit angle, wall collision raycasting, distance 2.0m-8.5m) and first-person perspective.
- Real-time Picture-in-Picture CCTV feed in the top-right corner with retro scanlines and reticle tracking.

### 4. Audio Architecture
- Dynamic two-phrase countdown audio with procedural Web Audio API synthesis fallbacks.
- Phase 1 plays at standard cadence; Phase 2 dynamically scales across 0.75x to 1.5x tempo.

### 5. Mobile & Touch Controls
- Dedicated responsive mobile layout maximizing arena visibility.
- Virtual analog joystick with dynamic deadzone handling.
- Action buttons with integrated radial stamina ring display.

---

## Quickstart Guide

### Prerequisites
- Node.js v18+ (v20+ recommended)
- Python v3.11+

### Local Development

1. **Frontend Setup**:
   ```bash
   cd client
   npm install
   cp .env.example .env
   npm run dev
   ```

2. **Backend Setup**:
   ```bash
   cd server
   python -m venv .venv
   # Windows: .\.venv\Scripts\Activate.ps1 | Linux/macOS: source .venv/bin/activate
   pip install -r requirements.txt
   cp .env.example .env
   uvicorn server.app.main:app --host 0.0.0.0 --port 8001 --reload
   ```

### Docker Setup

```bash
docker-compose up --build
```

---

## Configuration Reference

### Backend (`server/.env`)
- `HOST`: Bind address (default: `0.0.0.0`)
- `PORT`: Port (default: `8001`)
- `ENVIRONMENT`: `development` or `production`
- `DEBUG`: `True` or `False`
- `CORS_ORIGINS`: Comma-separated list of allowed frontend origins
- `TRUSTED_PROXIES`: Trusted proxy IPs for reverse proxy setups

### Frontend (`client/.env`)
- `VITE_API_URL`: Backend REST API URL (default: `http://localhost:8001/api`)
- `VITE_WS_URL`: Backend WebSocket URL (default: `ws://localhost:8001/api/ws`)

---

## Testing & Quality Verification

```bash
# Run all client unit and integration tests (83 tests)
npm run test:client

# Run backend test suite (74 tests)
npm run test:server

# Run client production build
npm run build

# Run complete test verification
npm test
```

- **Client Tests**: 83/83 passed.
- **Backend Tests**: 74/74 passed.
- **Security Audit**: 0 vulnerabilities (npm audit). Zero hardcoded credentials.

---

## Production Deployment

- **Frontend**: Deploy static bundle (`client/dist`) to Vercel, Cloudflare Pages, or Netlify. Set `VITE_API_URL` and `VITE_WS_URL`.
- **Backend**: Deploy container or ASGI service to Railway, Render, Fly.io, or VPS. Configure `CORS_ORIGINS` to match frontend URL.
- **State Management**: Game rooms are kept in-memory for minimal latency. Deploy backend as single instance or configure session affinity on load balancers.

---

## Controls

- **Movement**: W, A, S, D / Arrow keys (or Touch Joystick)
- **Sprint**: Hold Shift (or Touch RUN button)
- **Jump**: Spacebar (or Touch JUMP button)
- **Camera Perspective**: V key (or 3P/1P button)
- **Spectator Cycling**: Q / E keys (when eliminated)
- **CCTV Toggle**: Click/tap CCTV monitor

---

## License

This project is licensed under the MIT License — see the [LICENSE](LICENSE) file for details.
