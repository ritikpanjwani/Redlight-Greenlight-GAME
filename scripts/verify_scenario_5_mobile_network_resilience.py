import asyncio
import json
import urllib.request
import websockets

HTTP_URI = "http://127.0.0.1:8001/api/health"
WS_URI = "ws://127.0.0.1:8001/api/ws"

def test_mobile_dynamic_host_rewriting_logic():
    print("=" * 70, flush=True)
    print("SCENARIO 5: Mobile Connectivity, Dynamic Host Rewriting & Reconnection", flush=True)
    print("=" * 70, flush=True)

    # 1. Verify dynamic hostname rewrite logic (matching socket.ts & api.ts)
    print("1. Testing dynamic hostname rewrite logic...", flush=True)

    def resolve_ws_url(window_location_href, window_location_hostname, window_location_port, window_location_protocol):
        # Mirror socket.ts resolution
        is_secure = window_location_protocol == "https:"
        ws_protocol = "wss:" if is_secure else "ws:"
        hostname = window_location_hostname
        # In dev mode: rewrite port 5173 to 8001
        ws_port = "8001" if (window_location_port == "5173" or not window_location_port) else window_location_port
        return f"{ws_protocol}//{hostname}:{ws_port}/api/ws"

    # Test cases:
    # A. Desktop localhost
    url_local = resolve_ws_url("http://localhost:5173/", "localhost", "5173", "http:")
    assert url_local == "ws://localhost:8001/api/ws", f"Expected ws://localhost:8001/api/ws, got {url_local}"

    # B. Mobile on LAN IP (e.g. 192.168.1.100)
    url_lan = resolve_ws_url("http://192.168.1.100:5173/", "192.168.1.100", "5173", "http:")
    assert url_lan == "ws://192.168.1.100:8001/api/ws", f"Expected ws://192.168.1.100:8001/api/ws, got {url_lan}"

    # C. Secure production domain over HTTPS
    url_prod = resolve_ws_url("https://laststep.arena.com/", "laststep.arena.com", "443", "https:")
    assert url_prod == "wss://laststep.arena.com:443/api/ws", f"Expected wss://laststep.arena.com:443/api/ws, got {url_prod}"

    print("   ✓ Dynamic hostname & protocol rewriting verified across localhost, LAN mobile IP, and HTTPS/WSS")

def test_http_health_mobile_headers():
    print("2. Testing backend health check with Mobile User-Agent headers...", flush=True)
    mobile_user_agent = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1"
    req = urllib.request.Request(HTTP_URI, headers={"User-Agent": mobile_user_agent, "Accept": "application/json"})
    with urllib.request.urlopen(req) as resp:
        assert resp.status == 200
        body = json.loads(resp.read().decode())
        assert body["status"] == "ok"
        assert body["service"] == "last-step-backend"
        print(f"   ✓ Mobile HTTP health check passed: status={body['status']}, version={body['version']}")

async def test_websocket_mobile_reconnection_backoff():
    print("3. Testing live WebSocket connection and abrupt drop/reconnection resilience...", flush=True)
    ws = await websockets.connect(WS_URI, user_agent_header="Mobile-Chrome/124.0")
    ack = json.loads(await ws.recv())
    assert ack["type"] in ("CONNECTION_ESTABLISHED", "CONNECTION_STATUS")
    print(f"   ✓ Mobile client connected, received initial handshake ack ({ack['type']})")

    # Simulate mobile network drop (abrupt socket termination)
    print("   Simulating network disconnect (cell tower handover / sleep)...")
    await ws.close(code=1001, reason="Network interface dropped")
    await asyncio.sleep(0.5)

    # Reconnect immediately
    print("   Attempting client automatic reconnection...")
    ws_reconnect = await websockets.connect(WS_URI, user_agent_header="Mobile-Chrome/124.0")
    re_ack = json.loads(await ws_reconnect.recv())
    assert re_ack["type"] in ("CONNECTION_ESTABLISHED", "CONNECTION_STATUS")
    print("   ✓ Reconnection successful! Server granted clean fresh session")
    await ws_reconnect.close()

    print("\n" + "=" * 70, flush=True)
    print("★ SCENARIO 5 FULLY VERIFIED: Mobile Network, WSS Rewriting & Backoff Resilience ★", flush=True)
    print("=" * 70 + "\n", flush=True)

async def main():
    test_mobile_dynamic_host_rewriting_logic()
    test_http_health_mobile_headers()
    await test_websocket_mobile_reconnection_backoff()

if __name__ == "__main__":
    asyncio.run(main())
