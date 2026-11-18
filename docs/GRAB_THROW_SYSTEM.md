# GREEN LIGHT AND RED LIGHT — MULTIPLAYER GRAB AND THROW SYSTEM
## Technical Specification, Authoritative Protocol & Combat Physics

### 1. Overview
The **Multiplayer Grab and Throw System** introduces dynamic player-versus-player interaction during the Green Light phase. Contestants can approach an opponent from behind, grab them to disrupt their sprint or pull them out of environmental cover, and throw them forward or behind an obstacle.

All interactions are **strictly server-authoritative**: the backend validates geometry, angles, cooldowns, and obstacles before accepting a grab, anchors the restrained player, and enforces a controlled physical impulse.

---

### 2. Grab Initiation Conditions

A player (the **Attacker**) may only initiate a grab on an opponent (the **Target**) when all of the following conditions are strictly verified by the server:

1. **Match State**: Room is in progress and in the `GREEN_LIGHT` phase (doll is looking away). Grabbing is strictly prohibited during Red Light surveillance.
2. **Player States**: Both Attacker and Target must be `ALIVE`. Neither player can be currently engaged in an active grab interaction.
3. **Range Distance**:
   $$\text{Distance} = \sqrt{(X_{\text{target}} - X_{\text{attacker}})^2 + (Z_{\text{target}} - Z_{\text{attacker}})^2}$$
   $$0.80\text{ m} \le \text{Distance} \le 1.80\text{ m}$$
   (Nominal execution distance is $1.0$–$1.6$ meters, with a $0.8$–$1.8$m tolerance for network packet latency).
4. **Attacker Facing Direction**:
   $$\vec{D} = \frac{\vec{P}_{\text{target}} - \vec{P}_{\text{attacker}}}{\|\vec{P}_{\text{target}} - \vec{P}_{\text{attacker}}\|}$$
   $$\vec{F}_{\text{attacker}} = (\sin(\theta_{\text{attacker}}), \cos(\theta_{\text{attacker}}))$$
   $$\vec{F}_{\text{attacker}} \cdot \vec{D} > 0.40$$
   (Attacker must be oriented facing toward the target).
5. **Rear Approach Orientation (Behind Target's Back)**:
   $$\vec{F}_{\text{target}} = (\sin(\theta_{\text{target}}), \cos(\theta_{\text{target}}))$$
   $$\vec{F}_{\text{target}} \cdot \vec{D} > 0.20$$
   (Target must be facing roughly away from attacker; head-on or frontal grabs are rejected).
6. **Line of Sight**: Ray segment between Attacker and Target must not intersect any static cover obstacle.
7. **Cooldown Expiration**: Attacker must not have executed a grab within the preceding $5.0$ seconds.

---

### 3. Holding State & Restraint Mechanics

Once `GRAB_ACCEPTED` is broadcast by the server:
- **Maximum Duration**: $2.0$ seconds.
- **Auto-Expire Task**: If the attacker does not execute a throw within $2.0$ seconds, an authoritative timer automatically triggers a throw release.
- **Physical Restraint Anti-Cheat**:
  - The Target player's movement input is disabled.
  - In `handle_player_transform`, the server clamps the target's position to anchor directly in front of the attacker:
    $$\vec{P}_{\text{target}} = (X_{\text{attacker}} + 0.90 \cdot \sin(\theta_{\text{attacker}}), Y_{\text{attacker}}, Z_{\text{attacker}} + 0.90 \cdot \cos(\theta_{\text{attacker}}))$$
  - Spoofed displacement packets sent by the client while restrained are rejected.

---

### 4. Throw Mechanics & Impulse Physics

When the Attacker triggers the throw action (via `E` key or mobile touch button):
1. **Throw Request**: Client dispatches `THROW_REQUEST` containing `interaction_id` and optional target trajectory vector.
2. **Controlled Server Impulse**:
   - The server applies a calibrated throw velocity of $6.0$ m/s with a subtle upward loft ($+1.5$ m/s on $Y$):
     $$\vec{V}_{\text{throw}} = (6.0 \cdot \sin(\theta_{\text{attacker}}), 1.5, 6.0 \cdot \cos(\theta_{\text{attacker}}))$$
3. **Target Stumble Duration**:
   - The thrown player enters a stumble state lasting exactly $0.80$ seconds.
   - During the stumble window, the player's inputs are disabled as they lurch forward with decaying momentum.
4. **Attacker Cooldown**:
   - The attacker enters an enforced $5.0$-second cooldown before being permitted to initiate another grab.

---

### 5. Red Light Interruption & Safety Guarantees

- When the doll begins turning towards contestants at the onset of Red Light, `_transition_to_red_light()` immediately executes `cleanup_all_interactions()`.
- Active grab interactions are instantly terminated and broadcast with `INTERACTION_CANCELLED`.
- Both the attacker and target are immediately released and given full autonomy so neither is trapped in a movement violation.

---

### 6. WebSocket Protocol Specification

| Action Name | Direction | Payload Schema | Description |
|---|---|---|---|
| `GRAB_REQUEST` | Client $\to$ Server | `{"target_id": string}` | Initiates rear grab on adjacent player. |
| `GRAB_ACCEPTED` | Server $\to$ Room | `{"interaction_id": str, "attacker_id": str, "target_id": str, "duration": float, "expires_at": float}` | Authoritative confirmation that grab is locked. |
| `GRAB_REJECTED` | Server $\to$ Client | `{"target_id": str, "reason": str}` | Grab denied (out of range, front angle, cooldown, obstacle). |
| `THROW_REQUEST` | Client $\to$ Server | `{"interaction_id": str, "throw_direction": [x, y, z]}` | Attacker releases held target with throw force. |
| `THROW_RESULT` | Server $\to$ Room | `{"interaction_id": str, "attacker_id": str, "target_id": str, "impulse": [vx, vy, vz], "stumble_duration": float}` | Applies $6.0$ m/s impulse and $0.8$s stumble. |
| `INTERACTION_CANCELLED` | Server $\to$ Room | `{"interaction_id": str, "reason": str}` | Released early (Red Light transition, disconnect). |
| `INTERACTION_COMPLETED` | Server $\to$ Room | `{"interaction_id": str}` | Interaction concluded naturally. |

---

### 7. Controls & Procedural Animations

#### Desktop Controls
- **`[E]` Key**: Contextual Action Key.
  - When in range behind an opponent: `"Press [E] to Grab Contestant"`.
  - When holding an opponent: `"Press [E] to Throw"`.
- **`[F]` Key**: Dedicated secondary Throw Key.

#### Mobile Controls
- Dedicated on-screen **Grab/Throw** button on the bottom-right interface.
- Displays an amber pulsing outline when an eligible contestant is within rear grab range.
- Transforms into an active crimson **THROW** button while holding a player.

#### Procedural Limb & Torso Animations
1. **Attacker Holding**: Torso pitches forward ($0.28$ rad); both arms extend forward in a locking grapple grip ($X = -1.4$ rad).
2. **Restrained Target**: Arms pinned tightly behind back ($X = +0.65$ rad); upper torso vibrates with high-frequency struggle tremor; head swivels side-to-side.
3. **Thrown Stumble**: Torso lurches forward ($0.42$ rad); arms flail erratically ($22$ Hz harmonic cycle); legs execute rapid off-balance stumbling strides for $0.8$s before recovering equilibrium.
