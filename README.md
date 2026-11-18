# GREEN LIGHT AND RED LIGHT — 3D Multiplayer Survival Elimination Game

[![FastAPI](https://img.shields.io/badge/FastAPI-0.115+-009688.svg?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com)
[![React](https://img.shields.io/badge/React-19.0+-61DAFB.svg?logo=react&logoColor=black)](https://react.dev)
[![Three.js](https://img.shields.io/badge/Three.js-R170+-black.svg?logo=threedotjs&logoColor=white)](https://threejs.org)
[![Vite](https://img.shields.io/badge/Vite-8.0+-646CFF.svg?logo=vite&logoColor=white)](https://vitejs.dev)
[![TailwindCSS](https://img.shields.io/badge/Tailwind-4.0+-38B2AC.svg?logo=tailwind-css&logoColor=white)](https://tailwindcss.com)

**GREEN LIGHT AND RED LIGHT** is a 3D multiplayer survival elimination game inspired by the tense Red Light, Green Light concept. Contestants must traverse an open hazard field while a giant mechanical surveillance automaton watches every step.

---

## Key Features

### Real-Time Multiplayer (Phase 3)
- **Room & Lobby Matchmaking**:
  - Create rooms with 6-character room codes and customizable capacity (2 to 12 contestants).
  - Join rooms with instant code validation and error notifications.
  - Interactive lobby with contestant roster, contestant numbers (#456, #218, #067, etc.), host crown badge, ready toggles, and copyable room codes.
  - Host controls match start with validation enforcing minimum 2 players.
  - Automatic host migration if the original host disconnects.
- **Server-Authoritative Game Loop**:
  - 20Hz non-blocking room loop controlling synchronized 3-2-1 countdown, 300s match timer, and phase transitions.
  - Server-side anti-cheat: speed clamping ($15.0\text{ m/s}$ threshold) and coordinate boundary enforcement.
  - Authoritative Red Light surveillance movement violation detection ($> 0.15\text{ m/s}$ or $> 0.04\text{m}$ displacement after $1.35\text{s}$ turn and $0.15\text{s}$ settling grace period).
  - Authoritative finish line detection ($Z \le -104.0\text{m}$) and final ranked leaderboard generation.
  - One-click Rematch resetting room cleanly back to lobby.
- **Multiplayer 3D Entity Synchronization**:
  - Remote contestant 3D avatars with smooth LERP position and rotation interpolation (`14 * dt`).
  - Procedural walk/sprint animations, dynamic lean, floating nametags, and contestant number badges.
  - Synchronized elimination collapse and victory celebration poses.
- **Spectator Mode & HUD**:
  - Non-blocking spectator mode upon elimination cycling through alive survivors (`Q` / `E` keys or on-screen controls).
  - Live HUD with alive/eliminated counters and match telemetry.
- **Single-Player Mode Preserved**:
  - Offline single-player local trial accessible directly via "Play Now".

### 3D Gameplay & Physics (Phases 1, 2, 2.1, 2.2, 2.3)
- **Extended 140m Playable Arena**: Playable track spanning $Z = 36.0\text{m}$ to $Z = -104.0\text{m}$ with distance markers every 10m, watchtowers, and perimeter walls.
- **Deliberate Doll Rotation & Fair Surveillance**: 1.35s cubic-eased 180° head turn with 150ms settling grace period.
- **Two-Phrase Dynamic Music Tempo**: First line locked at steady 1.0x tempo; second line dynamically varying across $[0.75\text{x}, 1.0\text{x}, 1.25\text{x}, 1.50\text{x}]$ with pitch preservation. No extraneous musical fanfares.
- **Stable Third-Person Controller**: Upright character posture with zero Euler angle compounding, jump impulse, and stamina simulation.
- **Mobile Touch Controls**: Responsive virtual joystick, swipe camera orbit, and dedicated touch buttons.

---

## Quickstart Guide

### Prerequisites
- Node.js (v18+)
- Python (v3.10+)

### 1. Installation

```bash
# Clone the repository
git clone <repo-url>
cd Mygame

# Install frontend dependencies
cd client
npm install
cd ..

# Set up Python backend environment
cd server
python -m venv .venv
# On Windows:
.venv\Scripts\activate
# On Linux/macOS:
source .venv/bin/activate

pip install -r requirements.txt
cd ..
```

### 2. Running Locally

#### Option A: Dedicated Terminal Windows
```bash
# Terminal 1: Start Backend (Port 8001)
cd server
.venv\Scripts\python.exe -m uvicorn server.app.main:app --host 0.0.0.0 --port 8001 --reload

# Terminal 2: Start Frontend (Port 5173)
cd client
npm run dev
```

#### Option B: Root NPM Scripts
```bash
# Run client dev server
npm run dev:client

# Run server
npm run dev:server

# Run test suites
npm run test
```

Access the game at: `http://localhost:5173`  
Backend API documentation at: `http://localhost:8001/docs`

---

## Controls Reference

| Action | Desktop Keyboard & Mouse | Mobile Touch Controls |
|---|---|---|
| **Move** | W / A / S / D (or Arrow Keys) | Virtual Left Joystick |
| **Look / Orbit** | Mouse Drag / Pointer Lock | Swipe upper-right screen |
| **Sprint** | Hold `Shift` | Tap / Hold `Sprint` button |
| **Jump** | `Spacebar` | Tap `Jump` button |
| **Menu / Pause** | `ESC` | Top-right Menu button |

---

## Tech Stack

| Domain | Technology |
|---|---|
| Frontend Framework | React 19, TypeScript, Vite |
| 3D Engine | Three.js, React Three Fiber (R3F), Drei |
| Styling | Tailwind CSS v4, Lucide Icons |
| State Management | Zustand |
| Backend Framework | Python 3.13, FastAPI, Pydantic |
| Server Gateway | Uvicorn, WebSockets |
| Test Suites | Pytest, TypeScript Compiler (`tsc`) |

---

## Documentation
- [Architecture Guide](docs/ARCHITECTURE.md)
- [Development Roadmap](docs/DEVELOPMENT_ROADMAP.md)
