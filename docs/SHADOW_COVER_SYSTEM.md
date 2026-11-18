# GREEN LIGHT AND RED LIGHT — ENVIRONMENTAL COVER & SHADOW VISIBILITY SYSTEM
## Technical Architecture, Mathematical Foundations & Authoritative Validation

### 1. Overview
The **Shadow Cover and Environmental Visibility System** transforms the 140-meter arena into a tactical stealth environment. Players can strategically hide behind environmental cover structures (wooden crates, jersey barriers, shipping containers, playground climbing frames, and high defensive blast walls) or conceal themselves within their projected shadows.

Surveillance during Red Light is **server-authoritative**, computing raycasts and analytical shadow footprints both on the FastAPI server and in the React Three Fiber client with deterministic parity.

---

### 2. Environmental Cover Layout & Track Geometry

The arena track extends from $Z = 36.0$ (Starting Line) to $Z = -104.0$ (Finish Line), spanning 140 meters with lateral limits $X \in [-18.0, 18.0]$.

Fifteen static cover obstacles are positioned in strategic clusters to create tactical hiding zones while preserving balanced, readable running lanes:

| Obstacle ID | Type | Dimensions $(W \times H \times D)$ | Center Position $(X, Y, Z)$ | AABB Bounds $[X_{\min}, X_{\max}] \times [Z_{\min}, Z_{\max}]$ |
|---|---|---|---|---|
| `crate_pair_1` | Wooden Crates Pair | $2.2 \times 1.6 \times 1.8$ | $(-1.0, 0.8, 11.0)$ | $[-2.1, 0.1] \times [10.1, 11.9]$ |
| `barrier_low_1` | Concrete Jersey Barrier | $4.0 \times 1.4 \times 0.9$ | $(4.5, 0.7, 7.5)$ | $[2.5, 6.5] \times [7.05, 7.95]$ |
| `box_cluster_1` | Stacked Wooden Boxes | $2.6 \times 2.2 \times 2.4$ | $(-7.5, 1.1, 1.0)$ | $[-8.8, -6.2] \times [-0.2, 2.2]$ |
| `wall_short_1` | Defensive Barrier Wall | $4.8 \times 1.5 \times 0.9$ | $(-3.5, 0.75, -18.0)$ | $[-5.9, -1.1] \times [-18.45, -17.55]$ |
| `crate_single_1` | Heavy Cargo Box | $1.8 \times 1.8 \times 1.8$ | $(5.5, 0.9, -15.5)$ | $[4.6, 6.4] \times [-16.4, -14.6]$ |
| `playground_structure`| Playground Jungle Gym | $5.2 \times 3.0 \times 3.6$ | $(6.0, 1.5, -24.0)$ | $[3.4, 8.6] \times [-25.8, -22.2]$ |
| `container_mid` | Shipping Container | $6.4 \times 2.8 \times 2.8$ | $(-5.0, 1.4, -42.0)$ | $[-8.2, -1.8] \times [-43.4, -40.6]$ |
| `barrier_mid_1` | Low Blast Barrier | $4.2 \times 1.4 \times 0.9$ | $(4.0, 0.7, -46.5)$ | $[1.9, 6.1] \times [-46.95, -46.05]$ |
| `crate_stack_mid` | Mid-Course Crate Stack | $2.4 \times 2.0 \times 2.2$ | $(-1.5, 1.0, -56.0)$ | $[-2.7, -0.3] \times [-57.1, -54.9]$ |
| `wall_mid_2` | Tactical Wall Left | $5.0 \times 1.8 \times 0.9$ | $(-6.5, 0.9, -68.0)$ | $[-9.0, -4.0] \times [-68.45, -67.55]$ |
| `barrier_mid_2` | Tactical Barrier Right | $4.5 \times 1.4 \times 0.9$ | $(5.0, 0.7, -72.0)$ | $[2.75, 7.25] \times [-72.45, -71.55]$ |
| `crate_cluster_deep` | High Crate Cluster | $2.8 \times 2.4 \times 2.6$ | $(0.5, 1.2, -78.0)$ | $[-0.9, 1.9] \times [-79.3, -76.7]$ |
| `wall_defensive_1` | Final Defensive Wall L | $5.5 \times 2.2 \times 0.9$ | $(-4.5, 1.1, -88.0)$ | $[-7.25, -1.75] \times [-88.45, -87.55]$ |
| `wall_defensive_2` | Final Defensive Wall R | $5.5 \times 2.2 \times 0.9$ | $(4.0, 1.1, -91.0)$ | $[1.25, 6.75] \times [-91.45, -90.55]$ |
| `box_final` | Finish Line Observation Box| $2.4 \times 2.0 \times 2.2$ | $(-0.5, 1.0, -97.0)$ | $[-1.7, 0.7] \times [-98.1, -95.9]$ |

---

### 3. Sunlight Vector & Projected Shadow Mathematics

The main directional sun position is calibrated at:
$$\vec{L}_{\text{pos}} = (60.0, 45.0, 30.0)$$
pointing towards the origin $(0, 0, 0)$.

Thus, the light direction vector $\vec{D}_{\text{light}}$ is:
$$\vec{D}_{\text{light}} = (-60.0, -45.0, -30.0)$$

On the flat arena ground plane ($Y = 0$), any point $(x, y, z)$ casts a ground shadow at:
$$x_{\text{shadow}} = x - y \cdot \left(\frac{-60.0}{-45.0}\right) = x - y \cdot \left(\frac{4}{3}\right)$$
$$z_{\text{shadow}} = z - y \cdot \left(\frac{-30.0}{-45.0}\right) = z - y \cdot \left(\frac{2}{3}\right)$$

#### Closed-Form Parallelogram Shadow Footprint Test
An obstacle of height $H$ with ground base $[x_{\min}, x_{\max}] \times [z_{\min}, z_{\max}]$ extrudes a projected ground shadow on $Y = 0$.
The displacement vector of the top face is:
$$\Delta x = -H \cdot \left(\frac{4}{3}\right), \quad \Delta z = -H \cdot \left(\frac{2}{3}\right)$$

For any ground point $(sx, 0, sz)$:
1. Inverse-project the ground point up to height $y$ along the sun ray:
   $$x'(y) = sx + y \cdot \left(\frac{4}{3}\right), \quad z'(y) = sz + y \cdot \left(\frac{2}{3}\right)$$
2. A ground point is in shadow if and only if there exists some height $y \in [0, H]$ such that $(x'(y), z'(y))$ lies within the obstacle's horizontal footprint $[x_{\min}, x_{\max}] \times [z_{\min}, z_{\max}]$:
   $$y \in \left[\max\left(0, \frac{x_{\min} - sx}{4/3}, \frac{z_{\min} - sz}{2/3}\right), \min\left(H, \frac{x_{\max} - sx}{4/3}, \frac{z_{\max} - sz}{2/3}\right)\right]$$
3. If this valid height interval is non-empty ($\text{interval}_{\min} \le \text{interval}_{\max}$), the point is verified to be completely occluded inside the analytical shadow volume.

This enables instantaneous $O(1)$ analytical shadow tests without expensive depth buffer readbacks.

---

### 4. Doll Surveillance & Raycast Line-of-Sight

- **Doll Viewpoint**: Located at $\vec{E} = (0.0, 4.0, -114.0)$ atop the surveillance podium.
- **Viewing Angle**: Facing south along $+Z$ towards contestants during Red Light.
- **Field of View**: $150.0^\circ$ horizontal cone.
- **Max Viewing Distance**: $220.0$ meters (covers entire $140$m course).

#### 4-Point Body Raycast Sampling
To eliminate false occlusion when only part of a player's body is hidden, line of sight is evaluated across 4 anatomical anchor points:
1. **Head**: $(px, py + 1.60, pz)$
2. **Chest**: $(px, py + 1.10, pz)$
3. **Left Shoulder**: $(px - 0.28, py + 1.25, pz)$
4. **Right Shoulder**: $(px + 0.28, py + 1.25, pz)$

A ray segment $\vec{S}(t) = \vec{E} + t(\vec{P}_{\text{sample}} - \vec{E})$ for $t \in [0, 1]$ is tested against every obstacle AABB using the Slab Intersection Algorithm. If every body sample ray is occluded by obstacles, the player's physical body is classified as **Behind Environmental Cover**.

---

### 5. Visibility Classification States

Surveillance categorizes each player into one of five definitive visibility states:

1. **`FULLY_CONCEALED`**:
   - The player's body is occluded by static cover or another player, AND the player's projected ground shadow disk is contained within the obstacle's shadow footprint.
   - **Protection Rule**: Player movement is completely immune to elimination during Red Light.
2. **`SHADOW_EXPOSED`**:
   - The player's physical body is occluded behind a cover barrier, BUT their projected ground shadow extends out into the illuminated track.
   - **Elimination Rule**: If the player moves while their shadow is exposed, the doll detects the moving shadow silhouette and eliminates them with reason `"Moving shadow detected by surveillance while behind cover"`.
3. **`PLAYER_OCCLUDED`**:
   - The player is concealed directly behind another contestant's body cylinder (radius $0.45$m, height $1.8$m).
   - Dynamic protection: If the forward player moves or is eliminated, occlusion instantly collapses.
4. **`DIRECTLY_VISIBLE`**:
   - One or more body rays have an unobstructed line of sight to the doll's surveillance optics.
   - **Elimination Rule**: Any horizontal movement ($>0.2$ m/s), jumping ($>0.1$ m/s), or physical action causes immediate elimination.
5. **`BEHIND_ENVIRONMENTAL_COVER`**:
   - General classification indicating obstacle obstruction.

---

### 6. Physical Collision Resolution

Players cannot clip through or penetrate cover obstacles. Capsule-AABB collision resolution pushes the player capsule (radius $0.45$m) out of obstacle boundaries:
- Calculates clamped closest point $(cx, cz)$ on the obstacle AABB to the player $(px, pz)$.
- If distance is less than capsule radius, pushes player along minimum penetration normal.
- Seamlessly resolves multi-obstacle corner collisions and maintains stable ground contact.

---

### 7. Performance Optimizations

1. **Spatial Z-Band Filtering**: Only obstacles within $[Z_{\text{doll}} - 2, Z_{\text{player}} + 5]$ are evaluated for line-of-sight and shadow calculations.
2. **Client-Side Throttled Evaluation**: Visibility classification on the client is throttled to every 4th animation frame ($15$–$30$ Hz) during Green Light, while evaluating at full tick rate ($20$ Hz) on the authoritative server during Red Light.
3. **Zero GPU Readbacks**: Pure mathematical polygon and ray intersection eliminates WebGL readPixels stalls and GPU memory transfers.
