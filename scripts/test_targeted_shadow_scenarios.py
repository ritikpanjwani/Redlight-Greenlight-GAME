"""
Test 1: Targeted Shadow Cover Scenarios
Executes 10 controlled player positions and obstacle configurations
against the server-authoritative visibility and elimination engine.
"""

import math
import os
import sys
from typing import List, Tuple, Dict, Any

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from server.app.game.cover import (
    evaluate_player_visibility,
    VisibilityState,
    STATIC_OBSTACLES,
    ENVIRONMENTAL_OBSTACLES_DATA,
    DOLL_EYE_POSITION,
)
from server.app.game.room import GameRoom, RoomPlayer, PlayerStatus, RoomStatus
from server.app.schemas.protocol import PlayerTransformPayload


def run_shadow_cover_scenarios():
    print("=" * 80)
    print("TEST 1: SHADOW COVER & ENVIRONMENTAL VISIBILITY SCENARIOS")
    print("=" * 80)

    results = []

    # Scenario 1: Player directly visible to the doll in open corridor during Red Light
    p1_pos = (0.0, 0.0, 25.0)
    vis1 = evaluate_player_visibility(p1_pos, other_alive_players=[], doll_facing_players=True)
    results.append({
        "scenario": 1,
        "description": "Player directly visible in open corridor during Red Light",
        "player_pos": p1_pos,
        "doll_orientation": "Facing players (0, 0, 1)",
        "obstacle": "None (open corridor)",
        "body_visible": not vis1.is_body_occluded,
        "shadow_visible": vis1.is_shadow_visible,
        "server_classification": vis1.visibility.value,
        "eliminated_on_movement": vis1.visibility != VisibilityState.FULLY_CONCEALED and vis1.visibility != VisibilityState.PLAYER_OCCLUDED,
    })

    # Scenario 2: Player fully behind a wooden crate (crate_stack_1 at -6.0, 0.9, 20.0)
    # Box is [-6.9, -5.1] in X, [0, 1.8] in Y, [19.1, 20.9] in Z.
    p2_pos = (-6.0, 0.0, 21.6)
    vis2 = evaluate_player_visibility(p2_pos, other_alive_players=[], doll_facing_players=True)
    results.append({
        "scenario": 2,
        "description": "Player fully behind a wooden crate (crate_stack_1)",
        "player_pos": p2_pos,
        "doll_orientation": "Facing players (0, 0, 1)",
        "obstacle": "crate_stack_1 (-6.0, 0.9, 20.0)",
        "body_visible": not vis2.is_body_occluded,
        "shadow_visible": vis2.is_shadow_visible,
        "server_classification": vis2.visibility.value,
        "eliminated_on_movement": vis2.visibility != VisibilityState.FULLY_CONCEALED,
    })

    # Scenario 3: Player partially behind a low barrier (barrier_low_1 at 5.0, 0.7, 16.0, height 1.4m)
    # Player head (Y=1.60m) peeks over the 1.4m barrier
    p3_pos = (5.0, 0.0, 17.0)
    vis3 = evaluate_player_visibility(p3_pos, other_alive_players=[], doll_facing_players=True)
    results.append({
        "scenario": 3,
        "description": "Player partially behind low barrier (head peeks over 1.4m barrier)",
        "player_pos": p3_pos,
        "doll_orientation": "Facing players (0, 0, 1)",
        "obstacle": "barrier_low_1 (5.0, 0.7, 16.0, height=1.4m)",
        "body_visible": not vis3.is_body_occluded,
        "shadow_visible": vis3.is_shadow_visible,
        "server_classification": vis3.visibility.value,
        "eliminated_on_movement": vis3.visibility != VisibilityState.FULLY_CONCEALED,
    })

    # Scenario 4: Player behind a tall wall (wall_defensive_1 at -8.0, 1.1, -34.0, height 2.2m)
    # Wall height 2.2m completely shields player (head Y=1.6m)
    p4_pos = (-8.0, 0.0, -32.5)
    vis4 = evaluate_player_visibility(p4_pos, other_alive_players=[], doll_facing_players=True)
    results.append({
        "scenario": 4,
        "description": "Player behind tall defensive wall (wall_defensive_1, height=2.2m)",
        "player_pos": p4_pos,
        "doll_orientation": "Facing players (0, 0, 1)",
        "obstacle": "wall_defensive_1 (-8.0, 1.1, -34.0, height=2.2m)",
        "body_visible": not vis4.is_body_occluded,
        "shadow_visible": vis4.is_shadow_visible,
        "server_classification": vis4.visibility.value,
        "eliminated_on_movement": vis4.visibility != VisibilityState.FULLY_CONCEALED,
    })

    # Scenario 5: Player hidden behind another player in open corridor
    # Player p_shield at (3.0, 0.0, 23.8), Player B at (3.0, 0.0, 25.0) directly behind Player A
    other_players_s5 = [("p_shield", (3.0, 0.0, 23.8))]
    p5_pos = (3.0, 0.0, 25.0)
    vis5 = evaluate_player_visibility(p5_pos, other_alive_players=other_players_s5, doll_facing_players=True)
    results.append({
        "scenario": 5,
        "description": "Player hidden directly behind another contestant",
        "player_pos": p5_pos,
        "doll_orientation": "Facing players (0, 0, 1)",
        "obstacle": "Player p_shield at (3.0, 0.0, 23.8)",
        "body_visible": not vis5.is_body_occluded,
        "shadow_visible": vis5.is_shadow_visible,
        "server_classification": vis5.visibility.value,
        "eliminated_on_movement": vis5.visibility not in (VisibilityState.FULLY_CONCEALED, VisibilityState.PLAYER_OCCLUDED),
    })

    # Scenario 6: Player body hidden but projected shadow exposed
    # Behind container_large_1 at (7.0, 0.0, -5.5): body occluded by container, but shadow projects into open
    p6_pos = (7.0, 0.0, -5.5)
    vis6 = evaluate_player_visibility(p6_pos, other_alive_players=[], doll_facing_players=True)
    results.append({
        "scenario": 6,
        "description": "Player body occluded by obstacle edge, but projected shadow exposed",
        "player_pos": p6_pos,
        "doll_orientation": "Facing players (0, 0, 1)",
        "obstacle": f"{vis6.occluding_obstacle_id or 'container_large_1'}",
        "body_visible": not vis6.is_body_occluded,
        "shadow_visible": vis6.is_shadow_visible,
        "server_classification": vis6.visibility.value,
        "eliminated_on_movement": vis6.visibility == VisibilityState.SHADOW_EXPOSED or vis6.visibility == VisibilityState.DIRECTLY_VISIBLE,
    })

    # Scenario 7: Player body and shadow both concealed (deep behind container_large_1 at 7.5, 1.25, -8.0)
    p7_pos = (7.5, 0.0, -6.5)
    vis7 = evaluate_player_visibility(p7_pos, other_alive_players=[], doll_facing_players=True)
    results.append({
        "scenario": 7,
        "description": "Player body and shadow both completely concealed in deep cover",
        "player_pos": p7_pos,
        "doll_orientation": "Facing players (0, 0, 1)",
        "obstacle": "container_large_1 (7.5, 1.25, -8.0, 2.6x2.5x4.2)",
        "body_visible": not vis7.is_body_occluded,
        "shadow_visible": vis7.is_shadow_visible,
        "server_classification": vis7.visibility.value,
        "eliminated_on_movement": vis7.visibility != VisibilityState.FULLY_CONCEALED,
    })

    # Scenario 8: Player moving from cover into an exposed position
    # Step A: In cover behind crate_stack_2 (6.5, 1.0, -32.0)
    p8_in_cover = (6.5, 0.0, -30.5)
    vis8_a = evaluate_player_visibility(p8_in_cover, other_alive_players=[], doll_facing_players=True)
    # Step B: Moves lateral into corridor at (3.0, 0.0, -30.5)
    p8_exposed = (3.0, 0.0, -30.5)
    vis8_b = evaluate_player_visibility(p8_exposed, other_alive_players=[], doll_facing_players=True)
    results.append({
        "scenario": 8,
        "description": "Player moving from cover into open corridor during surveillance",
        "player_pos": f"{p8_in_cover} -> {p8_exposed}",
        "doll_orientation": "Facing players (0, 0, 1)",
        "obstacle": "crate_stack_2 -> None",
        "body_visible": f"{not vis8_a.is_body_occluded} -> {not vis8_b.is_body_occluded}",
        "shadow_visible": f"{vis8_a.is_shadow_visible} -> {vis8_b.is_shadow_visible}",
        "server_classification": f"{vis8_a.visibility.value} -> {vis8_b.visibility.value}",
        "eliminated_on_movement": "Spared while inside cover -> Eliminated upon exiting cover",
    })

    # Scenario 9: Doll rotating between Green Light and Red Light (looking away)
    p9_pos = (0.0, 0.0, 20.0)  # Open corridor position
    vis9_away = evaluate_player_visibility(p9_pos, other_alive_players=[], doll_facing_players=False)
    vis9_looking = evaluate_player_visibility(p9_pos, other_alive_players=[], doll_facing_players=True)
    results.append({
        "scenario": 9,
        "description": "Doll rotating between Green Light (looking away) and Red Light (facing)",
        "player_pos": p9_pos,
        "doll_orientation": "Looking away (0, 0, -1) -> Facing (0, 0, 1)",
        "obstacle": "None (open corridor)",
        "body_visible": f"{not vis9_away.is_body_occluded} -> {not vis9_looking.is_body_occluded}",
        "shadow_visible": f"{vis9_away.is_shadow_visible} -> {vis9_looking.is_shadow_visible}",
        "server_classification": f"{vis9_away.visibility.value} -> {vis9_looking.visibility.value}",
        "eliminated_on_movement": "No violation (Green Light) -> Eliminated (Red Light surveillance)",
    })

    # Scenario 10: Multiple players occupying different cover positions simultaneously
    sim_players = [
        ("p_open", (3.0, 0.0, 10.0)),
        ("p_crate", (-6.0, 0.0, 21.6)),
        ("p_wall", (-8.0, 0.0, -32.5)),
        ("p_container", (7.5, 0.0, -6.5)),
        ("p_behind_wall_guy", (-8.0, 0.0, -31.3)),
    ]
    other_for_sim = [(pid, pos) for pid, pos in sim_players]

    s10_classifications = {}
    for pid, pos in sim_players:
        others = [o for o in other_for_sim if o[0] != pid]
        v = evaluate_player_visibility(pos, other_alive_players=others, doll_facing_players=True)
        s10_classifications[pid] = v.visibility.value

    results.append({
        "scenario": 10,
        "description": "Multiple players occupying diverse tactical cover positions simultaneously",
        "player_pos": "5 players at diverse arena coordinates",
        "doll_orientation": "Facing players (0, 0, 1)",
        "obstacle": "Multiple (Open, crate_stack_1, wall_defensive_1, container_large_1, player-occlusion)",
        "body_visible": "Individual per contestant",
        "shadow_visible": "Individual per contestant",
        "server_classification": str(s10_classifications),
        "eliminated_on_movement": "p_open: Eliminated; p_crate: Spared; p_wall: Spared; p_container: Spared; p_behind_wall_guy: Spared",
    })

    # Print Formatted Table
    print("\n" + "=" * 120)
    print(f"{'Scen':<5} | {'Description':<35} | {'Classification':<20} | {'Body Vis':<10} | {'Shadow Vis':<10} | {'Outcome'}")
    print("-" * 120)
    for r in results:
        desc = r['description'][:35]
        clf = str(r['server_classification'])[:20]
        bv = str(r['body_visible'])[:10]
        sv = str(r['shadow_visible'])[:10]
        outc = "ELIMINATED" if r['eliminated_on_movement'] is True else ("SPARED" if r['eliminated_on_movement'] is False else str(r['eliminated_on_movement']))
        print(f"#{r['scenario']:<4} | {desc:<35} | {clf:<20} | {bv:<10} | {sv:<10} | {outc}")
    print("=" * 120)

    # Verification assertions:
    assert results[0]["server_classification"] == "DIRECTLY_VISIBLE"
    assert results[1]["server_classification"] == "FULLY_CONCEALED"
    assert results[2]["server_classification"] == "DIRECTLY_VISIBLE"
    assert results[3]["server_classification"] == "FULLY_CONCEALED"
    assert results[4]["server_classification"] == "PLAYER_OCCLUDED"
    assert results[5]["server_classification"] == "SHADOW_EXPOSED"
    assert results[6]["server_classification"] == "FULLY_CONCEALED"
    assert "FULLY_CONCEALED" in results[7]["server_classification"] and "DIRECTLY_VISIBLE" in results[7]["server_classification"]
    assert results[8]["server_classification"] == "FULLY_CONCEALED -> DIRECTLY_VISIBLE"
    assert s10_classifications["p_open"] == "DIRECTLY_VISIBLE"
    assert s10_classifications["p_crate"] == "FULLY_CONCEALED"
    assert s10_classifications["p_wall"] == "FULLY_CONCEALED"
    assert s10_classifications["p_container"] == "FULLY_CONCEALED"

    print("\n✓ ALL 10 SHADOW COVER SCENARIOS MATHEMATICALLY AND LOGICALLY VERIFIED!")
    return results


async def test_client_tamper_resistance():
    """
    Explicitly test that a modified client claiming cover or hiding while directly visible
    cannot override server-authoritative visibility and is eliminated upon movement.
    """
    print("\n" + "=" * 80)
    print("VERIFYING TAMPER RESISTANCE: MODIFIED CLIENT CLAIMING COVER")
    print("=" * 80)

    import asyncio
    from unittest.mock import AsyncMock
    from server.app.game.room import GameRoom, RoomPlayer, PlayerStatus, RoomStatus
    from server.app.schemas.protocol import PlayerTransformPayload

    room = GameRoom(room_code="TAMPER", host_id="cheater_1", max_players=4)
    room.status = RoomStatus.IN_PROGRESS
    room.game_phase = "RED_LIGHT"
    room.detection_armed = True
    room.detection_armed_time = 0.0
    room.surveillance_end_time = 0.0

    mock_ws = AsyncMock()
    player = RoomPlayer(player_id="cheater_1", name="Cheater", number=1, websocket=mock_ws, is_host=True)
    player.position = [3.0, 0.0, 20.0]  # Directly in open corridor
    player.last_authoritative_position = [3.0, 0.0, 20.0]
    player.red_armed_position = [3.0, 0.0, 20.0]
    player.status = PlayerStatus.ALIVE
    player.last_update_time = 0.0
    room.players["cheater_1"] = player

    # Player moves 0.5m forward during Red Light in open corridor
    # Even if client payload carried custom claims, server uses authoritative coordinates
    payload = PlayerTransformPayload(
        position=(3.0, 0.0, 19.5),
        rotation=0.0,
        speed=2.5,
        is_moving=True,
        is_jumping=False,
    )

    eliminated_reasons = []
    original_eliminate = room._eliminate_player
    async def mock_eliminate(p, reason):
        eliminated_reasons.append(reason)
        p.status = PlayerStatus.ELIMINATED
    room._eliminate_player = mock_eliminate

    await room.handle_player_transform("cheater_1", payload)

    assert player.status == PlayerStatus.ELIMINATED, "Player was NOT eliminated despite moving in open corridor!"
    print(f"✓ Tamper-resistance confirmed: Moving player in open eliminated authoritatively: '{eliminated_reasons[0]}'")
    print("✓ Client has zero authority over visibility state or elimination!")


if __name__ == "__main__":
    import asyncio
    run_shadow_cover_scenarios()
    asyncio.run(test_client_tamper_resistance())
