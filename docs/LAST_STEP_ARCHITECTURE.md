# LAST STEP — MASTER ARCHITECTURE & SPECIFICATION SPECIFICATION

**Document Version:** 2.0.0  
**Project:** LAST STEP — 3D Multiplayer Survival Arena  
**Authors:** Principal Game Architect, Senior Multiplayer Systems Engineer, React Three Fiber & Three.js Lead, FastAPI Backend Specialist  
**Status:** Canonical Reference & Production Specification  

---

## 1. MAIN MENU & NAVIGATION ARCHITECTURE

### 1.1 Navigation Flowchart

The hierarchical user flow guarantees that singleplayer and multiplayer options are cleanly separated, and that room discovery and creation follow predictable, type-safe state transitions.

```mermaid
flowchart TD
    Launch["Launch LAST STEP"] --> MainMenu["Main Menu"]
    MainMenu --> PlayBtn["Play"]
    MainMenu --> SettingsBtn["Settings"]
    
    PlayBtn --> ChooseMode["Choose Game Mode"]
    ChooseMode --> Singleplayer["Singleplayer"]
    ChooseMode --> Multiplayer["Multiplayer"]
    
    Singleplayer --> SingleplayerMatch["Singleplayer Match<br/>(Immediate Launch)"]
    
    Multiplayer --> MultiOptions["Multiplayer Options"]
    MultiOptions --> CreateRoom["Create Room"]
    MultiOptions --> JoinByCode["Join by Code"]
    MultiOptions --> BrowsePublic["Browse Public Rooms"]
    
    CreateRoom --> SelectVisibility["Select Visibility<br/>(Private by default / Public)"]
    SelectVisibility --> CreateLobby["Create Room on Server"]
    CreateLobby --> MultiLobby["Multiplayer Lobby"]
    
    JoinByCode --> CheckRoom{"Valid Room?"}
    CheckRoom -->|No| ShowError["Show Specific Error Message<br/>('Room doesn't exist.', 'Room Full.', 'Match in Progress.')"]
    CheckRoom -->|Yes| JoinLobby["Join Room on Server"]
    JoinLobby --> MultiLobby
    
    BrowsePublic --> PublicList["Public Room List"]
    PublicList --> JoinFromList["Select and Join Room"]
    JoinFromList --> MultiLobby
```

### 1.2 Navigation Rules & Validation
1. **Default Privacy**: Rooms are **Private by default**. The host must explicitly toggle to **Public** if they wish their room to appear in the public browser.
2. **Public Room Discovery**: The server returns only rooms where `is_public == True` and `status == "lobby"`.
3. **Strict Join Validation**:
   - Non-existent room codes trigger: `"Room doesn't exist."` (HTTP 404 / WS `ERROR`).
   - Saturated rooms trigger: `"Room Full."` (HTTP 400 / WS `ERROR`).
   - Active matches trigger: `"Match in Progress."` (HTTP 400 / WS `ERROR`).
   - Network failure triggers: `"Unable to reach game server. The backend may still be spinning up or CORS permissions may need updating."`

---

## 2. MULTIPLAYER LOBBY & REMATCH ARCHITECTURE

### 2.1 Lobby & Rematch State Machine

```mermaid
flowchart TD
    RoleCheck{"Host or Contestant?"}
    
    RoleCheck -->|Host| HostControls["Host: Start Game Control<br/>(No Ready Button)"]
    RoleCheck -->|Contestant| ContestantDefault["Contestant: Not Ready by Default"]
    
    ContestantDefault --> ToggleReady["Ready / Not Ready Toggle Button"]
    ToggleReady --> ServerReadiness["Server Broadcasts ROOM_STATE_UPDATE"]
    
    HostControls --> ValidateStart{"2–12 Players,<br/>All Non-Hosts Ready,<br/>All Participants in Lobby?"}
    ServerReadiness --> ValidateStart
    
    ValidateStart -->|No| StartDisabled["'Start Match' Disabled with Dynamic Reason"]
    ValidateStart -->|Yes| HostStarts["Host Clicks 'Start Match'"]
    
    HostStarts --> Countdown["Match Countdown (3s)"]
    Countdown --> MatchPlaying["Match Playing (Active Arena)"]
    MatchPlaying --> MatchFinished["Match Finished (Timeout, All Eliminated, or All Finished)"]
    MatchFinished --> ResultsScreen["Results / Podium Screen"]
    
    ResultsScreen --> IndivReturn["Individual 'Return to Lobby' Button"]
    IndivReturn --> ResetState["Reset Player Match State to Waiting<br/>(Keep in Room)"]
    ResetState --> RoleCheck
    
    ResultsScreen --> LeaveRoomBtn["'Leave Room' Button<br/>(Exit to Main Menu)"]
```

### 2.2 Room Lifecycle Rules
1. **Player Limits**: Minimum 2 players, maximum 12 players per room.
2. **Host Exemption**: The room host **never** has a Ready button. The host is intrinsically ready by virtue of holding the room start trigger.
3. **Contestant Readiness**: Non-host participants always join as `is_ready = False`.
4. **Rematch Readiness**: When a match concludes and players return to the lobby, non-hosts automatically reset to `is_ready = False`.
5. **Start Game Invariants**:
   - `total_players >= 2`
   - `len(non_host_players) > 0` and `all(p.is_ready for p in non_host_players)`
   - `all(p.status == 'waiting' for p in all_room_players)` (Host cannot start while any participant is still inspecting results).
6. **Host Transfer**: If the host disconnects or leaves, the server authoritatively promotes the next connected player in chronological join order. The new host loses the Ready toggle and receives Start Game controls.
7. **Unlimited Rematches**: Rooms persist across matches. No room re-creation is required for consecutive rematches.

---

## 3. GAMEPLAY & SURVEILLANCE DOLL STATE MACHINE

### 3.1 Red Light / Green Light Surveillance Lifecycle

```mermaid
flowchart TD
    GreenLight["GREEN LIGHT: Doll Faces Away<br/>Contestants Move & Sprint"] --> SongPlays["Korean Chant Plays<br/>(Phrase 1: 1.0x, Phrase 2: 0.75x–1.75x)"]
    SongPlays --> SongEnds["Phrase 2 Vocal Ends"]
    
    SongEnds --> DollTurns["Doll Turns 180° Toward Contestants<br/>Duration: 0.30s (300ms)"]
    DollTurns --> TurnCompleted["Turn Completed Server Event<br/>Timestamp: t_turn_end"]
    
    TurnCompleted --> SimultaneousArm["Scanning Sound ON + Authoritative Detection ARMED<br/>(Simultaneous at t_turn_end, grace_period = 0.0s)"]
    
    SimultaneousArm --> DetectMotion{"Valid Voluntary Movement?"}
    
    DetectMotion -->|No| PlayerSurvives["Player Survives Surveillance"]
    PlayerSurvives --> SurvEnd["Surveillance Window Ends (2.5s–3.0s)"]
    SurvEnd --> DollTurnsAway["Doll Turns Away Toward Tree (0.40s)"]
    DollTurnsAway --> GreenLight
    
    DetectMotion -->|Yes| EliminationServer["Server Authoritatively Confirms Elimination"]
    EliminationServer --> GunshotHit["Gunshot Sound + Bullet Tracer + Hit Reaction"]
    GunshotHit --> RagdollCollapse["Physical Collapse Animation"]
    RagdollCollapse --> GhostModeActivate["GHOST_MODE_ACTIVATED<br/>Transparent Spectator Float"]
```

### 3.2 Authoritative Movement Detection Specifications
1. **Simultaneous Audio and Detection**: Authoritative movement detection and scanning audio begin **at the exact same timestamp** ($t = 0.30\text{s}$ after turn initiation). No arbitrary 0.15s delay is applied.
2. **Detection Window**: Active surveillance lasts strictly between 2.50s and 3.00s (target mean: 2.75s).
3. **Anti-False-Positive Filter**:
   - `MOVEMENT_VELOCITY_THRESHOLD = 0.14` m/s.
   - `MOVEMENT_DISPLACEMENT_THRESHOLD = 0.038` meters per frame.
   - Camera rotation, idle sway, and interpolation smoothing do **not** trigger elimination.
   - Snapping stationary velocity prevents trailing momentum decay from causing false eliminations.

---

## 4. PLAYER STATE TRANSITIONS

```mermaid
stateDiagram-v2
    [*] --> Waiting : Join Room
    Waiting --> Ready : Contestant Clicks Ready
    Ready --> Waiting : Contestant Clicks Not Ready
    
    Waiting --> Playing : Host Starts Match (Host)
    Ready --> Playing : Host Starts Match (Contestant)
    
    Playing --> Frozen : Valid Behind-Freeze Attack (4s)
    Frozen --> Playing : 4s Expire
    
    Playing --> Eliminating : Red Light Violation / Time Out
    Eliminating --> Ghost : Collapse Completed (1.2s)
    
    Playing --> Finished : Cross Z <= 0.0m Finish Line
    
    Playing --> Results : Match Ends (All finished/dead or 180s timeout)
    Ghost --> Results : Match Ends
    Finished --> Results : Match Ends
    
    Results --> Waiting : Click 'Return to Lobby'
    
    Playing --> Disconnected : Network Drop
    Frozen --> Disconnected : Network Drop
    Ghost --> Disconnected : Network Drop
    
    Disconnected --> Playing : Reconnect <= 20s (if previously playing)
    Disconnected --> Frozen : Reconnect <= 20s (if freeze active)
    Disconnected --> Ghost : Reconnect <= 20s (if previously ghost)
    Disconnected --> [*] : Timeout > 20s or Explicit Leave
```

---

## 5. RECONNECTION & DISCONNECT PROTOCOL (20S WINDOW)

### 5.1 Protocol Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Client
    participant Server as FastAPI Server
    participant Room as GameRoom
    participant OtherClients as Remote Clients

    Note over Client,Server: Unexpected Network Drop / Socket Disconnect
    Client-xServer: TCP connection dropped
    Server->>Room: handle_disconnect(session_id)
    Room->>Room: Mark player disconnected_at = now
    Room->>OtherClients: Broadcast ROOM_STATE_UPDATE (player.is_connected = False)
    Note over Room: Avatar remains visible, immobile for up to 20.0s grace period

    alt Reconnection within 20 seconds
        Client->>Server: Connect WS with reconnect_player_id
        Server->>Room: reconnect_player(player_id, session_id)
        Room->>Room: Reset disconnected_at = None, is_connected = True
        Room-->>Client: Send RECONNECTED payload (phase, time_remaining, match_generation, status)
        Room->>OtherClients: Broadcast ROOM_STATE_UPDATE (player.is_connected = True)
    else Exceeded 20.0s Grace Period
        Room->>Room: Purge player permanently from room state
        Room->>OtherClients: Broadcast PLAYER_LEFT (player_id, room_state)
        Note over OtherClients: RemotePlayer avatar removed from 3D scene
    end
```

---

## 6. RANKINGS & PODIUM DETERMINATION (3-TIER HIERARCHY)

When the 180-second match timer expires or all contestants conclude their run, the authoritative server calculates final match standings according to a strict 3-tier hierarchy:

1. **Tier 1: Finishers**
   - Qualified contestants who crossed the finish line ($Z \le 0.0\text{m}$).
   - Sorted in ascending order by finish elapsed time (`finish_time` in seconds).
   - Displayed as: `Status: Finished (e.g. 42.15s)`.
2. **Tier 2: Unfinished Contestants at Match Timeout**
   - Active, living contestants on the track when the 180s match clock reached 0.
   - Eliminated authoritatively due to `"Time expired"`.
   - Sorted in descending order by distance traveled toward the finish line (`start_z - current_z`).
   - Displayed as: `Status: Time Expired (e.g. 142.3m traveled)`.
3. **Tier 3: Earlier Eliminations**
   - Contestants eliminated prior to match timeout (e.g. Red Light movement violation).
   - Displayed with their specific elimination reason: `"Eliminated (Red light movement)"`.
   - Sorted in descending order by distance traveled before elimination.

**Podium Presentation**: The top 3 ranked contestants are rendered on the 3D winner podium.

---

## 7. MULTIPLAYER NETWORKING & PACKET PIPELINE

```mermaid
flowchart TD
    ClientInput["Client Input (WASD / Joystick / Sprint / Freeze)"] --> LocalPrediction["Local Client Prediction & Instant Feedback"]
    LocalPrediction --> SequencedPacket["WebSocket PLAYER_UPDATE<br/>(Sequence #, Match Generation, Position, Rotation, Speed)"]
    SequencedPacket --> FastAPIServer["FastAPI ASGI WebSocket Endpoint"]
    FastAPIServer --> RoomSession["GameRoom State & Session Manager"]
    RoomSession --> AuthoritativeLoop["30Hz Authoritative Simulation Loop"]
    
    AuthoritativeLoop --> MotionValidation["Anti-Cheat, Speed, Boundaries & Freeze Validation"]
    AuthoritativeLoop --> DollDetection["Doll Surveillance Detection (authoritative)"]
    AuthoritativeLoop --> FinishValidation["Finish Line Crossing Validation (Z <= 0.0)"]
    AuthoritativeLoop --> MatchEndCheck["Match Termination & Results Compilation"]
    
    AuthoritativeLoop --> SnapshotBroadcast["PLAYER_SNAPSHOTS Broadcast @ 30Hz<br/>(match_generation, timestamp, positions, statuses)"]
    SnapshotBroadcast --> AllClients["All Connected Room Clients"]
    AllClients --> ReconcileInterpolate["Dead-Reckoning, Hermite Interpolation & Reconciliation"]
    ReconcileInterpolate --> ThreeJSRender["Three.js R3F 3D Scene + HUD + Spatial Audio"]
```

---

## 8. AUTHORITATIVE EVENT OWNERSHIP MATRIX

| Event / Packet | Origin | Authority | Client Reaction |
|---|---|---|---|
| `CREATE_ROOM` | Client | Server | Client awaits `ROOM_JOINED` or `ERROR` |
| `JOIN_ROOM` | Client | Server | Client awaits `ROOM_JOINED` or `ERROR` |
| `SET_READY` | Contestant | Server | Server verifies non-host, broadcasts updated `ROOM_STATE_UPDATE` |
| `START_MATCH` | Host | Server | Server verifies host, $\ge 2$ players, all non-hosts ready and in lobby; broadcasts `MATCH_STARTING` |
| `PLAYER_UPDATE` | Client | Client predicted, Server validated | Server checks speed limit ($7.5\text{ m/s}$), boundaries, and Red Light movement |
| `MATCH_PHASE_CHANGE` | Server Loop | Authoritative Server | Client starts/stops chant, arms movement detection, plays alert audio |
| `FREEZE_REQUEST` | Client | Authoritative Server | Server validates range $\le 2.2\text{m}$, orientation behind victim, cooldown (15s); broadcasts `PLAYER_FROZEN` |
| `PLAYER_FROZEN` | Server | Authoritative Server | Target is locked in place for exactly 4.0s; attacker cooldown starts (15s) |
| `PLAYER_ELIMINATED` | Server | Authoritative Server | Client triggers sniper bullet ray, gunshot SFX, hit reaction, physical collapse |
| `GHOST_MODE_ACTIVATED` | Server | Authoritative Server | Local player gains transparent float avatar and spectate controls; remote clients render ghost |
| `PLAYER_FINISHED` | Server | Authoritative Server | Winner recorded, client marks safe zone status |
| `MATCH_ENDED` | Server Loop | Authoritative Server | Room transitions to `MATCH_OVER`; results and podium HUD activated |
| `RETURN_TO_LOBBY` | Client (Any) | Authoritative Server | Server resets individual player status to `waiting`; client transitions to lobby |
| `REMATCH_REQUEST` / `RESET_TO_LOBBY` | Host / Contestant | Authoritative Server | If Host, resets room to lobby with `match_generation += 1`; if Contestant, returns to lobby |
| `LEAVE_ROOM` | Client | Server | Client immediately returns to landing; server broadcasts `PLAYER_LEFT` and destroys room if empty |

---

## 9. ERROR & EDGE-CASE DICTIONARY

| Condition | Cause | Canonical Error Message | Resolution / Behavior |
|---|---|---|---|
| **Invalid Room Code** | Code not found in active rooms map | `"Room doesn't exist."` | User remains in Join modal with clear prompt |
| **Room Saturated** | Room has reached `max_players` (e.g. 12/12) | `"Room Full."` | User remains in Join modal; room unlisted in browser |
| **Match In Progress** | Room status is `in_progress` | `"Match in Progress."` | User prevented from joining midway through trial |
| **Host Start While Unready** | Non-host is not ready | `"Waiting for contestants to be Ready"` | Start Match button disabled on Host UI |
| **Host Start During Results** | Contestant is still viewing podium | `"Waiting for contestants to return to lobby"` | Start Match button disabled; list of contestants reviewing results shown |
| **Network Loss** | WebSocket connection dropped | `"Connection Lost. Reconnecting..."` | 20.0s grace period initiated; client auto-retries WebSocket |
| **Stale Packet Rejection** | Packets received from previous match generation | Silently dropped | Packets with `match_generation < room.match_generation` discarded |
| **Doll Turn Settling** | Turning animation duration | $0.30\text{s}$ turn duration | Detection strictly disabled until turn completes ($t = 0.30\text{s}$); arms simultaneously with scanning audio |
| **Freeze Out-Of-Range** | Attacker $> 2.2\text{m}$ or not behind target | Request rejected silently | Attacker cooldown is **not** consumed |

---

## 10. SYSTEM & CODEBASE FILE MAPPING

```
D:\Mygame\
├── server\
│   ├── app\
│   │   ├── main.py                     # FastAPI application entrypoint, CORS configuration
│   │   ├── api\routes.py               # HTTP REST endpoints (/api/rooms, /api/health) & WebSocket router
│   │   ├── game\room.py                # 30Hz authoritative simulation loop, surveillance, collision, freeze
│   │   ├── schemas\protocol.py         # Pydantic protocol definitions, action enums, payload contracts
│   └── tests\                          # 105 automated unit and integration tests (pytest)
│
├── client\
│   ├── src\
│   │   ├── components\
│   │   │   ├── 3d\                     # Three.js / React Three Fiber components
│   │   │   │   ├── Arena.tsx           # Track, finish line, boundary walls, spatial lighting
│   │   │   │   ├── Doll.tsx            # Surveillance doll rotation, CCTV head tracker, scanning eyes
│   │   │   │   ├── Player.tsx          # Local player model, animations, ragdoll collapse, ghost float
│   │   │   │   ├── RemotePlayer.tsx    # Remote player interpolation, freeze status, ghost rendering
│   │   │   │   ├── WinnersPodium.tsx   # Pre-warmed 3D winner podium for top 3 finishers
│   │   │   ├── ui\                     # React UI overlay components
│   │   │   │   ├── LandingScreen.tsx   # Main Menu → Play → Choose Mode → Multiplayer Options
│   │   │   │   ├── LobbyScreen.tsx     # 2-12 player room assembly, host controls, ready checks
│   │   │   │   ├── RoomModals.tsx      # Create Room (Private/Public), Join by Code, Browse Public Rooms
│   │   │   │   ├── GameHUD.tsx         # In-game HUD, CCTV pip, freeze button, Results / Podium screen
│   │   ├── services\
│   │   │   ├── api.ts                  # REST client with robust environment and protocol resolution
│   │   │   ├── socket.ts               # Low-latency WebSocket client with auto-reconnect
│   │   │   ├── multiplayerService.ts   # Client-side multiplayer session manager, snapshot parser
│   │   ├── game-logic\
│   │   │   ├── movementDetector.ts     # Client movement verification & settling synchronization
│   │   │   ├── audioManager.ts         # Spatial audio, licensed chant stems, and scanning sound
│   │   │   ├── gameConfig.ts           # Centralized physics, timings, and threshold constants
│   │   ├── store\useGameStore.ts       # Global Zustand state store for UI, players, and match phases
│   │   └── tests\                      # 104 automated client unit tests (Node.js test runner)
│   └── dist\                           # Production optimized build bundle
└── docs\
    └── LAST_STEP_ARCHITECTURE.md       # This master architecture document
```
