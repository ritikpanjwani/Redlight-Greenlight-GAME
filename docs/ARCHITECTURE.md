# LAST STEP — System Architecture Documentation

## Overview
**LAST STEP** is a high-stakes 3D survival game inspired by the Red Light, Green Light concept. It is engineered with a modern, decoupled monorepo architecture designed for high performance across desktop and mobile browsers (iOS & Android).

---

## High-Level Architecture Diagram

```
+-------------------------------------------------------------------------+
|                              CLIENT TIER                                |
|  React 19 + TypeScript + Vite + Tailwind CSS                            |
|                                                                         |
|  +--------------------------------+   +-------------------------------+ |
|  |           UI LAYER             |   |         3D GAME LAYER         | |
|  | - Landing Screen (Cinematic)   |   | - React Three Fiber (Three.js)| |
|  | - Room Creation & Join Modals  |   | - Drei Helpers (Sky, Text)    | |
|  | - How to Play Manual           |   | - Procedural PBR Arena Mesh   | |
|  | - Settings (Graphics & Audio)  |   | - Third-Person Player Controller|
|  | - In-Game Survival HUD         |   | - Articulated Surveillance Doll| |
|  | - Virtual Touch Controls       |   | - Smooth Follow Camera        | |
|  +--------------------------------+   +-------------------------------+ |
|                   |                                   |                 |
|                   +-----------------+-----------------+                 |
|                                     |                                   |
|                        +-------------------------+                      |
|                        |   Zustand Game Store    |                      |
|                        | (Inputs, State, Net)    |                      |
|                        +-------------------------+                      |
|                                     |                                   |
+-------------------------------------|-----------------------------------+
                                      | HTTP REST & WebSocket (ws://)
+-------------------------------------|-----------------------------------+
|                              BACKEND TIER                               |
|  FastAPI + Python 3.13 + Uvicorn + Pydantic                             |
|                                                                         |
|  +--------------------------------+   +-------------------------------+ |
|  |           REST API             |   |       WEBSOCKET GATEWAY       | |
|  | - /api/health (Health check)   |   | - /api/ws (Live Connection)   | |
|  | - /api/info (Engine metadata)  |   | - ConnectionManager (Rooms)   | |
|  | - /api/rooms (Lobby preview)   |   | - Real-time Ping-Pong latency | |
|  | - /api/rooms/create & join     |   | - Phase 2 Multi-state Sync    | |
|  +--------------------------------+   +-------------------------------+ |
+-------------------------------------------------------------------------+
```

---

## Directory Structure

```
d:/Mygame/
├── package.json               # Root scripts (dev, dev:client, dev:server, build, test)
├── .gitignore                 # Monorepo git rules
├── README.md                  # Project overview & quickstart
├── docs/
│   ├── ARCHITECTURE.md        # Complete architectural specification
│   └── DEVELOPMENT_ROADMAP.md # Phase-by-phase roadmap & task tracker
├── client/                    # Frontend application
│   ├── index.html             # High-DPI & mobile viewport setup
│   ├── package.json           # Dependencies: Three.js, R3F, Drei, Zustand, Lucide
│   ├── vite.config.ts         # Vite build configuration with Tailwind plugin
│   ├── tsconfig.json          # Strict TypeScript configuration
│   ├── .env.example           # Client environment template
│   └── src/
│       ├── types/index.ts     # Core domain types (GameScreen, Settings, Player)
│       ├── store/
│       │   └── useGameStore.ts# Reactive state store for physics, UI, settings
│       ├── services/
│       │   ├── api.ts         # Backend REST API client
│       │   └── socket.ts      # WebSocket client with ping latency tracking
│       ├── hooks/
│       │   └── useKeyboardControls.ts # Multi-key input listener
│       ├── utils/
│       │   └── textures.ts    # Procedural PBR canvas textures (grass, concrete, hazards)
│       ├── components/
│       │   ├── ui/
│       │   │   ├── LandingScreen.tsx   # Cinematic landing page
│       │   │   ├── RoomModals.tsx      # Create / Join room interfaces
│       │   │   ├── HowToPlayModal.tsx  # Survival manual
│       │   │   ├── SettingsModal.tsx   # Graphics, audio, input configuration
│       │   │   ├── GameHUD.tsx         # In-game telemetry, stamina, safe zone alert
│       │   │   └── MobileControls.tsx  # Virtual joystick & touch buttons
│       │   └── game/
│       │       ├── GameCanvas.tsx      # R3F Canvas container
│       │       ├── Scene.tsx           # Scene orchestrator
│       │       ├── LightingAndSky.tsx  # Dynamic sun, sky dome, shadows, atmospheric fog
│       │       ├── Arena.tsx           # Grassy field, perimeter walls, start & finish lines
│       │       ├── Doll.tsx            # Articulated surveillance automaton & dead tree
│       │       ├── EnvironmentalDetails.tsx # Corner watchtowers & outer trees
│       │       ├── Player.tsx          # Third-person character with procedural animations
│       │       └── ThirdPersonCamera.tsx # Spherical follow camera with pitch/yaw clamping
└── server/                    # Backend application
    ├── requirements.txt       # Dependencies: FastAPI, Uvicorn, Pydantic, WebSockets
    ├── .env.example           # Backend environment template
    ├── app/
    │   ├── main.py            # FastAPI app instantiation, CORS, lifecycle
    │   ├── config.py          # Pydantic Settings configuration
    │   ├── api/
    │   │   ├── routes.py      # Health, rooms preview, and WebSocket endpoints
    │   │   └── websockets.py  # Thread-safe WebSocket connection manager
    │   └── schemas/
    │       └── room.py        # Pydantic validation schemas
    └── tests/
        └── test_health.py     # Automated pytest suite for HTTP and WebSocket
```

---

## Core Systems Implementation

### 1. 3D Arena & Rendering Pipeline
- **Field Scale**: 38m wide by 92m long outdoor compound surrounded by 14m high textured concrete walls.
- **Procedural PBR Textures**: Zero-network-latency CanvasTexture generation for grass, concrete seams, yellow/black hazard stripes, and checkered green finish line ribbon.
- **Atmospheric Model**: Atmospheric Rayleigh sky scattering, directional sunlight with configurable soft shadow maps, and distance-based depth fog (`#a8c0d8`).

### 2. Player Controller & Character System
- **Controller**: Third-person camera-relative movement. Pressing forward aligns with horizontal camera yaw.
- **Physics**: Real-time velocity integration, grounded collision detection at `Y = 0`, jump impulse with parabolic gravity decay, and hard boundary clamping preventing clipping through arena perimeter walls.
- **Procedural Animations**:
  - *Idle*: Vertical chest breathing oscillation and gentle arm sway.
  - *Walk*: Dynamic sinusoidal leg swinging with opposing arm counterweights.
  - *Sprint*: 15-20° forward torso lean, heightened leg drive, and accelerated arm pump.
  - *Jump*: Tucked airborne posture with landing compression.
- **Stamina Dynamics**: Sprinting at 10.5 m/s drains energy; walking at 5.2 m/s or stopping regenerates stamina.

### 3. Mobile Touch Controller
- **Virtual Joystick**: 2D vector calculation with radius bounding and smooth normalized delta output.
- **Camera Swipe**: Multi-touch tracking on the upper-right viewport for pitch and yaw orbit.
- **Touch Actions**: Hardware-accelerated with `touch-action: none; select-none` to guarantee zero gesture interference on iOS Safari and Android Chrome.

### 4. Backend Gateway
- **FastAPI**: Asynchronous Python ASGI server running on Uvicorn.
- **Real-Time Communication**: WebSocket gateway supporting instant handshakes, keepalive ping/pong measurement, and broadcast capabilities for Phase 2 multi-client synchronization.
