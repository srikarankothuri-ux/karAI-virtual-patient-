const fs = require('fs');

async function test() {
    console.log("Starting test...");
    const apiKey = "067cba27-2327-11f1-a99e-066a7fa2e369";
    
    // 1. Token
    const tokenRes = await fetch("https://api.liveavatar.com/v1/sessions/token", {
        method: "POST",
        headers: { "X-Api-Key": apiKey, "Content-Type": "application/json" },
        body: JSON.stringify({
            mode: "LITE",
            avatar_id: "dd73ea75-1218-4ef3-92ce-606d5f7fbc0a",
            is_sandbox: true,
            avatar_persona: { voice_id: "9c8b542a-bf5c-4f4c-9011-75c79a274387" }
        })
    });
    const tokenData = await tokenRes.json();
    console.log("Token response:", tokenData);
    if (!tokenData.data) return;
    
    // 2. Start
    const startRes = await fetch("https://api.liveavatar.com/v1/sessions/start", {
        method: "POST",
        headers: { "Authorization": `Bearer ${tokenData.data.session_token}`, "Content-Type": "application/json" }
    });
    const startData = await startRes.json();
    console.log("Start response:", startData);
    if (!startData.data) return;
    
    // 3. WS
    console.log("Connecting WS to", startData.data.ws_url);
    const WebSocket = require('ws'); // might fail if not installed, but node 20 has no native WS. We can use REST or find a way.
    // wait, we can't require('ws') if it's not installed. Let's just stop the session.
    
    await fetch("https://api.liveavatar.com/v1/sessions/stop", {
        method: "POST",
        headers: { "Authorization": `Bearer ${tokenData.data.session_token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: tokenData.data.session_id })
    });
}
test();
