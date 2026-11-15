# LAST STEP — 3D Multiplayer Survival Elimination Game

[![FastAPI](https://img.shields.io/badge/FastAPI-0.115+-009688.svg?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com)
[![React](https://img.shields.io/badge/React-19.0+-61DAFB.svg?logo=react&logoColor=black)](https://react.dev)
[![Three.js](https://img.shields.io/badge/Three.js-R170+-black.svg?logo=threedotjs&logoColor=white)](https://threejs.org)
[![Vite](https://img.shields.io/badge/Vite-8.0+-646CFF.svg?logo=vite&logoColor=white)](https://vitejs.dev)
[![TailwindCSS](https://img.shields.io/badge/Tailwind-4.0+-38B2AC.svg?logo=tailwind-css&logoColor=white)](https://tailwindcss.com)

**LAST STEP** is a 3D multiplayer survival elimination game inspired by the tense Red Light, Green Light concept. Contestants must traverse an open hazard field while a giant mechanical surveillance automaton watches every step.

---

## Key Features (Phase 1)

- **Cinematic Survival Interface**: High-stakes landing screen, live server ping/status badge, nickname customization, and audio/graphics configuration.
- **Interactive Modals**:
  - *Create Room*: Configure match capacity (2–12 contestants) and generate joinable codes.
  - *Join Room*: Code input validation and real-time active lobby browser.
  - *How to Play*: Tactical manual with movement rules and survival guidelines.
  - *Settings*: Graphics presets (Low, Medium, High), dynamic shadow toggle, mouse sensitivity slider, volume sliders, and virtual touch toggle.
- **3D Playable Arena**:
  - Enclosed 38m × 92m compound surrounded by 14m concrete walls.
  - Procedural PBR grass, concrete, hazard stripes, and checkered green finish line ribbon.
  - Clear starting zone with 12 contestant pods (#001 to #012) and finish line gantry with safe zone detection.
  - Atmospheric lighting with Rayleigh sky dome, warm directional sunlight, and depth fog.
  - Environmental details: 4 corner watchtowers with spotlights, side surveillance cameras, and dense perimeter trees.
- **Surveillance Automaton & Ancient Tree**:
  - Articulated surveillance doll with dual glowing red optical sensor eyes and rhythmic scanning head rotation.
  - Massive stylized dead ancient tree spreading across the pedestal base.
  - Overhead scanning spotlight sweeping down the arena.
- **Third-Person Player Controller**:
  - Contestant character model with teal-green tracksuit (#456).
  - Smooth camera-relative movement (WASD).
  - Procedural animations: Idle breathing bob, walking leg/arm swing, sprinting forward lean, and jump posture.
  - Stamina system: Sprinting drains stamina; walking or idling recharges it.
  - Smooth orbit follow camera with pitch/yaw clamping.
- **Mobile Touch Controls**:
  - Responsive virtual joystick on bottom-left.
  - Swipe camera orbit on upper-right screen quadrant.
  - Dedicated Sprint and Jump action buttons.
- **FastAPI Backend Gateway**:
  - Health checks, lobby preview endpoints, and real-time WebSocket connection manager with keepalive ping/pong measurement.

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
