"""
Kill all active LiveAvatar sessions to clear the
"Session concurrency limit reached" error.
"""
import requests

API_KEY = "ca237f42-71e8-403a-81d3-2afa578f7662"
BASE_URL = "https://api.liveavatar.com/v1"

headers = {
    "Content-Type": "application/json",
    "X-Api-Key": API_KEY
}

print("=== Listing ACTIVE sessions ===\n")

resp = requests.get(
    f"{BASE_URL}/sessions",
    headers=headers,
    params={"type": "active"}
)
print(f"GET /sessions?type=active => {resp.status_code}")
data = resp.json()
print(f"Response: {data}\n")

sessions = data.get("data", [])
if isinstance(sessions, list) and len(sessions) > 0:
    print(f"Found {len(sessions)} active session(s). Stopping them all...\n")
    for s in sessions:
        sid = s.get("session_id", s.get("id", ""))
        token = s.get("session_token", "")
        status = s.get("status", "unknown")
        print(f"  Session: {sid} (status: {status})")
        
        # Try with X-Api-Key header
        stop_resp = requests.post(
            f"{BASE_URL}/sessions/stop",
            headers=headers,
            json={"session_id": sid}
        )
        print(f"    Stop (api-key) => {stop_resp.status_code}: {stop_resp.text[:200]}")
        
        # If that didn't work, try creating a token for it
        if stop_resp.status_code != 200 and token:
            stop_resp2 = requests.post(
                f"{BASE_URL}/sessions/stop",
                headers={
                    "Content-Type": "application/json",
                    "Authorization": f"Bearer {token}"
                },
                json={"session_id": sid}
            )
            print(f"    Stop (bearer) => {stop_resp2.status_code}: {stop_resp2.text[:200]}")
elif isinstance(sessions, dict):
    # Paginated
    print(f"Data object: {sessions}")
    items = sessions.get("sessions", sessions.get("items", []))
    print(f"Found {len(items)} session(s)")
    for s in items:
        sid = s.get("session_id", s.get("id", ""))
        print(f"  Stopping: {sid}")
        stop_resp = requests.post(
            f"{BASE_URL}/sessions/stop",
            headers=headers,
            json={"session_id": sid}
        )
        print(f"    => {stop_resp.status_code}: {stop_resp.text[:200]}")
else:
    print("No active sessions found (or API returned empty data).")
    print("The concurrency limit may just need time to reset (wait 2-5 minutes).")

print("\nDone!")
