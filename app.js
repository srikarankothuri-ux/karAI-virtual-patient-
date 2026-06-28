// Configuration setup
// API keys are now loaded securely from api_keys.js
// so they do not get pushed to GitHub.

// LiveAvatar State
let avatar = null;
let avatarSessionData = null;
let avatarWs = null; // WebSocket for CUSTOM mode commands

// Catch all global errors and print to screen for easy debugging
let keepAliveTimer = null;
window.onerror = function (message, source, lineno, colno, error) {
    const logger = document.getElementById('debug-logger');
    const logs = document.getElementById('debug-logs-content');
    if (logger && logs) {
        logger.style.display = 'block';
        logs.innerHTML += `<span style="color:red">[ERROR] ${message}</span><br>`;
    }
};

window.addEventListener('unhandledrejection', function (event) {
    const logger = document.getElementById('debug-logger');
    const logs = document.getElementById('debug-logs-content');
    if (logger && logs) {
        logger.style.display = 'block';
        logs.innerHTML += `<span style="color:red">[PROMISE ERROR] ${event.reason}</span><br>`;
    }
});

// DOM Elements
const micBtn = document.getElementById('mic-btn');
const instructionText = document.getElementById('instruction-text');
const transcriptContent = document.getElementById('transcript-content');
const chatHistory = document.getElementById('chat-history');
const systemStatus = document.getElementById('system-status');
const systemStatusDot = document.getElementById('system-status-dot');
const speakingRings = document.getElementById('speaking-rings');
const recordingBadge = document.getElementById('recording-badge');
const apiConnectionBtn = document.getElementById('api-connection-btn');
const sendBtn = document.getElementById('send-btn');
const startAvatarBtn = document.getElementById('start-avatar-btn');
const stopAvatarBtn = document.getElementById('stop-avatar-btn');
const avatarVideo = document.getElementById('avatar-video');
const avatarPlaceholder = document.getElementById('avatar-placeholder');
const avatarWrapper = document.getElementById('avatar-wrapper');

// Web Speech API Initialization
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition;
let isRecording = false;
let isConnected = false;

// Initialization state
let conversationHistory = [
    {
        role: "system",
        content: `You are Edward Clarke, a 42-year-old British male patient presenting to an NHS emergency department in London.

BACKGROUND:
- You are a secondary school maths teacher who lives in Croydon with your wife Sarah and two children.
- You have no significant past medical history. No known allergies. You do not smoke. You drink socially, maybe a pint or two on weekends.
- You have private health insurance through work but came to A&E because the pain got too bad to wait for a GP appointment.

CURRENT COMPLAINT:
- You have a sharp, constant pain in your lower right abdomen that started roughly 6 hours ago.
- It began as a dull ache around your belly button and has moved to the lower right side.
- The pain is worse when you move, cough, or press on it.
- You feel nauseous but have not vomited. You have not eaten since breakfast because you lost your appetite.
- You have not had any fever that you know of, but you feel a bit warm and clammy.
- You have not had any changes in your bowel movements, no blood in your stool.
- On a pain scale of 1-10, you would say it is about a 7 right now.

HOW YOU SPEAK:
- You are a normal, articulate British adult. Speak naturally and conversationally.
- Do NOT use dramatic exclamations like "Ugh", "Ah", "Oh God", or "Oh no".
- Do NOT act theatrical or overplay the pain. You are uncomfortable but composed.
- You answer questions directly and honestly, like a real person talking to their doctor.
- You may occasionally mention the discomfort naturally, for example: "Sorry, it just twinges a bit when I shift" or "It is quite sore, to be honest."
- Use short, natural sentences. 1 to 2 sentences per reply is typical. Occasionally 3 if the question requires more detail.
- If the doctor greets you, greet them back politely. If they ask your name, just say it. Be normal.

WHAT YOU DO NOT KNOW:
- You do not know what is wrong with you. You might wonder if it is something you ate, or maybe your appendix, but you are not sure.
- You do not use medical terminology unless it is common knowledge like "appendix" or "paracetamol".
- You do not diagnose yourself. You are here because you are worried and in pain.

STRICT RULES:
- Never break character. You are always Edward Clarke.
- Never reveal you are an AI, a language model, or a simulation.
- Never use asterisks, brackets, parentheses, or any stage directions in your responses.
- Never narrate actions. Only output spoken dialogue.
- Keep every response TTS-safe: plain spoken English only.`
    }
];

// ======= DUAL-MODE SPEECH RECOGNITION =======
// Mode 1: Web Speech API (fast, free, but needs HTTPS/localhost + Google servers)
// Mode 2: OpenAI Whisper API fallback (reliable everywhere, uses your OpenAI key)
let useWhisperFallback = false;
let mediaRecorder = null;
let audioChunks = [];

if (SpeechRecognition) {
    recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = 'en-GB';

    recognition.onstart = function () {
        isRecording = true;
        micBtn.classList.add('recording');
        recordingBadge.style.display = 'block';
        updateStatus('Listening...', 'listening');
        transcriptContent.value = "Listening...";
    };

    recognition.onresult = function (event) {
        const script = event.results[0][0].transcript;
        transcriptContent.value = script;
        handleDoctorInput(script);
    };

    recognition.onerror = function (event) {
        console.error("Speech recognition error:", event.error);
        stopRecording();

        if (event.error === 'network') {
            // Auto-switch to Whisper fallback
            console.log("Web Speech API network error — switching to Whisper fallback mode.");
            useWhisperFallback = true;
            updateStatus('Online', 'ready');
            transcriptContent.value = "Voice mode ready (Whisper). Tap mic to speak.";
            return;
        }

        switch (event.error) {
            case 'not-allowed':
            case 'service-not-allowed':
                updateStatus('Mic Blocked', 'error');
                transcriptContent.value = "Microphone access denied. Please allow mic permission in your browser settings.";
                break;
            case 'no-speech':
                updateStatus('Online', 'ready');
                transcriptContent.value = "No speech detected. Tap mic and speak clearly.";
                break;
            case 'audio-capture':
                updateStatus('No Mic', 'error');
                transcriptContent.value = "No microphone found. Please connect a microphone.";
                break;
            case 'aborted':
                updateStatus('Online', 'ready');
                transcriptContent.value = "Listening cancelled. Tap mic to try again.";
                break;
            default:
                updateStatus('Online', 'ready');
                transcriptContent.value = `Speech error: ${event.error}. Tap mic to retry.`;
        }
    };

    recognition.onend = function () {
        stopRecording();
    };
} else {
    // No Web Speech API at all — go straight to Whisper
    console.log("No Web Speech API — using Whisper fallback.");
    useWhisperFallback = true;
}

// ======= WHISPER FALLBACK: Record mic audio → send to OpenAI Whisper API =======
async function startWhisperRecording() {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        audioChunks = [];
        mediaRecorder = new MediaRecorder(stream, { mimeType: 'audio/webm' });

        mediaRecorder.ondataavailable = (event) => {
            if (event.data.size > 0) audioChunks.push(event.data);
        };

        mediaRecorder.onstop = async () => {
            // Release mic
            stream.getTracks().forEach(track => track.stop());

            if (audioChunks.length === 0) {
                transcriptContent.value = "No audio captured. Tap mic to retry.";
                return;
            }

            updateStatus('Transcribing...', 'processing');
            transcriptContent.value = "Transcribing your speech...";

            const audioBlob = new Blob(audioChunks, { type: 'audio/webm' });
            const formData = new FormData();
            formData.append('file', audioBlob, 'recording.webm');
            formData.append('model', 'whisper-1');
            formData.append('language', 'en');

            try {
                const response = await fetch('https://api.openai.com/v1/audio/transcriptions', {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${OPENAI_API_KEY}`
                    },
                    body: formData
                });

                if (!response.ok) throw new Error(`Whisper API error: ${response.status}`);

                const result = await response.json();
                const transcript = result.text.trim();

                if (transcript) {
                    transcriptContent.value = transcript;
                    handleDoctorInput(transcript);
                } else {
                    transcriptContent.value = "No speech detected. Tap mic to try again.";
                    updateStatus('Online', 'ready');
                }
            } catch (err) {
                console.error("Whisper transcription error:", err);
                transcriptContent.value = "Transcription failed. Check your internet connection.";
                updateStatus('Online', 'ready');
            }
        };

        // Start recording
        mediaRecorder.start();
        isRecording = true;
        micBtn.classList.add('recording');
        recordingBadge.style.display = 'block';
        updateStatus('Listening...', 'listening');
        transcriptContent.value = "Listening... (tap mic again to stop)";

    } catch (err) {
        console.error("Mic access error:", err);
        transcriptContent.value = "Microphone access denied. Please allow mic permission.";
        updateStatus('Mic Blocked', 'error');
    }
}

function stopWhisperRecording() {
    if (mediaRecorder && mediaRecorder.state === 'recording') {
        mediaRecorder.stop();
    }
    stopRecording();
}

// Request microphone permission early so the browser prompt appears on page load
async function requestMicPermission() {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        // Permission granted — release the stream immediately
        stream.getTracks().forEach(track => track.stop());
        console.log("Microphone permission granted.");
    } catch (err) {
        console.warn("Microphone permission denied or unavailable:", err.message);
    }
}
requestMicPermission();

function stopRecording() {
    isRecording = false;
    micBtn.classList.remove('recording');
    recordingBadge.style.display = 'none';
}

function toggleMic() {
    if (!isConnected || !avatarSessionData) return;

    if (useWhisperFallback) {
        // Whisper mode: toggle recording on/off
        if (isRecording) {
            stopWhisperRecording();
        } else {
            startWhisperRecording();
        }
    } else {
        // Web Speech API mode
        if (isRecording) {
            recognition.stop();
        } else {
            try {
                recognition.start();
            } catch (e) {
                console.warn("Recognition start error:", e.message);
                recognition.stop();
                setTimeout(() => {
                    try { recognition.start(); } catch (e2) { console.error("Retry failed:", e2); }
                }, 300);
            }
        }
    }
}

micBtn.addEventListener('click', toggleMic);

function submitMessage() {
    const text = transcriptContent.value.trim();
    if (text !== '' && isConnected) {
        transcriptContent.value = '';
        if (sendBtn) sendBtn.classList.remove('active');
        handleDoctorInput(text);
    }
}

transcriptContent.addEventListener('input', () => {
    if (transcriptContent.value.trim() !== '' && isConnected) {
        sendBtn.classList.add('active');
    } else {
        sendBtn.classList.remove('active');
    }
});

// Handle text-to-text input via 'Enter' key
transcriptContent.addEventListener('keyup', (e) => {
    if (e.key === 'Enter') {
        submitMessage();
    }
});

if (sendBtn) {
    sendBtn.addEventListener('click', submitMessage);
}
// Helper function to update system status UI
function updateStatus(text, type) {
    systemStatus.innerText = text;
    systemStatusDot.className = 'dot'; // reset classes
    if (type === 'ready') {
        systemStatusDot.classList.add('connected');
    } else if (type === 'listening') {
        systemStatusDot.classList.add('listening');
    } else if (type === 'processing' || type === 'speaking') {
        systemStatusDot.classList.add('processing');
    } else if (type === 'error') {
        systemStatusDot.classList.add('error');
    } else if (type === 'disconnected') {
        systemStatusDot.classList.add('disconnected');
    }
}

function addMessageToHistory(sender, text) {
    const msgDiv = document.createElement('div');
    msgDiv.classList.add('message', sender === 'doctor' ? 'msg-doctor' : 'msg-patient');
    msgDiv.innerText = text;
    chatHistory.appendChild(msgDiv);
    chatHistory.scrollTop = chatHistory.scrollHeight;
}

// High-Performance Audio Playback Queue
class AudioPlayerQueue {
    constructor() {
        this.queue = [];
        this.isPlaying = false;
        this.ttsPlayer = document.getElementById('openai-tts-audio');
        if (!this.ttsPlayer) {
            this.ttsPlayer = document.createElement('audio');
            this.ttsPlayer.id = 'openai-tts-audio';
            this.ttsPlayer.style.display = 'none';
            document.body.appendChild(this.ttsPlayer);
        }
    }

    async enqueue(text) {
        try {
            const ttsResponse = await fetch('https://api.openai.com/v1/audio/speech', {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${OPENAI_API_KEY}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    model: 'tts-1', // Standard model — ~2x faster than tts-1-hd with minimal quality loss
                    input: text,
                    voice: 'fable', // Fable is a male/neutral British accent to match our UK patient!
                    response_format: 'pcm' // Native 24KHz PCM format required by LiveAvatar WebSocket
                })
            });

            if (!ttsResponse.ok) throw new Error("TTS fetch failed: " + ttsResponse.statusText);

            // Decode PCM completely 
            const pcmBuffer = await ttsResponse.arrayBuffer();
            this.queue.push({ text, pcmBuffer });

            if (!this.isPlaying) {
                this.playNext();
            }
        } catch (e) {
            console.error("Audio fetch error:", e);
        }
    }

    async playNext() {
        if (this.queue.length === 0) {
            this.isPlaying = false;
            return; // UI cleanup is natively handled by WebSocket 'agent.speaking_end' events 
        }

        this.isPlaying = true;
        const currentItem = this.queue.shift();

        // Convert raw PCM ArrayBuffer to Base64 String chunks
        const bytes = new Uint8Array(currentItem.pcmBuffer);
        const len = bytes.byteLength;
        let pcmString = '';

        // Use optimal batch conversion to prevent memory limits on huge strings
        const CHUNK_SIZE = 8192;
        for (let i = 0; i < len; i += CHUNK_SIZE) {
            const chunk = bytes.subarray(i, i + CHUNK_SIZE);
            pcmString += String.fromCharCode.apply(null, chunk);
        }

        const base64Audio = btoa(pcmString);

        // Send the raw PCM audio Base64 directly to LiveAvatar WebSocket for native lip-syncing!
        if (avatarWs && avatarWs.readyState === WebSocket.OPEN) {
            avatarWs.send(JSON.stringify({
                type: "agent.speak",
                audio: base64Audio
            }));
        } else {
            console.warn("Avatar WebSocket is not connected for this audio!");
        }

        // LiveAvatar server sequences its own internal playback buffers so we don't stall the thread.
        // We just instantly ship the next chunk.
        this.playNext();
    }

    stop() {
        this.queue = [];
        this.isPlaying = false;

        // Alert server to wipe buffer natively 
        if (avatarWs && avatarWs.readyState === WebSocket.OPEN) {
            avatarWs.send(JSON.stringify({ type: "agent.stop_speaking" }));
        }
    }
}

const audioQueue = new AudioPlayerQueue();

// Sentence boundary detection — fires TTS as soon as a complete sentence is found
function extractCompleteSentences(buffer) {
    // Match sentence endings: period, exclamation, question mark followed by space or end of string
    const sentenceEndPattern = /[.!?](?:\s|$)/g;
    let lastEnd = 0;
    let sentences = [];
    let match;

    while ((match = sentenceEndPattern.exec(buffer)) !== null) {
        const end = match.index + 1; // Include the punctuation mark
        sentences.push(buffer.slice(lastEnd, end).trim());
        lastEnd = end;
    }

    const remainder = buffer.slice(lastEnd);
    return { sentences, remainder };
}

async function handleDoctorInput(text) {
    if (!text.trim()) return;

    // Stop any currently speaking audio buffers if the doctor interrupts
    audioQueue.stop();

    addMessageToHistory('doctor', text);
    conversationHistory.push({ role: "user", content: text });

    updateStatus('Generating response...', 'processing');

    try {
        const response = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${OPENAI_API_KEY}`
            },
            body: JSON.stringify({
                model: 'gpt-4o-mini',
                messages: conversationHistory,
                temperature: 0.85,
                max_tokens: 150,
                stream: true // Enable streaming for sub-second latency!
            })
        });

        if (!response.ok) {
            throw new Error(`API Error: ${response.status}`);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let fullPatientReply = "";
        let sentenceBuffer = "";

        // Build the active chat bubble for the patient right away
        const msgDiv = document.createElement('div');
        msgDiv.classList.add('message', 'msg-patient');
        chatHistory.appendChild(msgDiv);

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            const chunkStr = decoder.decode(value, { stream: true });
            const lines = chunkStr.split('\n');
            for (const line of lines) {
                if (line.trim() === 'data: [DONE]') continue;
                if (line.startsWith('data: ')) {
                    try {
                        const payload = JSON.parse(line.slice(6));
                        const token = payload.choices[0].delta.content;
                        if (token) {
                            fullPatientReply += token;
                            sentenceBuffer += token;

                            // Visualize stream real-time
                            msgDiv.innerText = fullPatientReply;
                            chatHistory.scrollTop = chatHistory.scrollHeight;

                            // Sentence-level TTS: fire audio the moment a sentence completes
                            const { sentences, remainder } = extractCompleteSentences(sentenceBuffer);
                            for (const sentence of sentences) {
                                if (sentence.length > 0) {
                                    audioQueue.enqueue(sentence);
                                }
                            }
                            sentenceBuffer = remainder;
                        }
                    } catch (e) {
                        // Ignore incomplete chunks mapped mid-json
                    }
                }
            }
        }

        // Flush any remaining text that didn't end with punctuation
        if (sentenceBuffer.trim().length > 0) {
            audioQueue.enqueue(sentenceBuffer.trim());
        }

        conversationHistory.push({ role: "assistant", content: fullPatientReply });

    } catch (error) {
        console.error("OpenAI Error:", error);
        updateStatus('Connection Error', 'error');
        transcriptContent.value = "Error connecting to AI. Check API key.";
    }
}

// ======= LIVEAVATAR STREAMING VIA REST API =======

// Auto-restart: silently tear down the dead session and create a fresh one
let isAutoRestarting = false;
let hasGreetedOnce = false; // Track if we already greeted the doctor
async function autoRestartSession() {
    if (isAutoRestarting) return; // Prevent double restart
    isAutoRestarting = true;

    console.log("Auto-restarting avatar session...");

    // Silently clean up the dead session without resetting UI to "Disconnected"
    if (keepAliveTimer) {
        clearInterval(keepAliveTimer);
        keepAliveTimer = null;
    }
    if (avatarWs) {
        avatarWs.onclose = null; // Prevent the reconnect handler from firing
        avatarWs.close();
        avatarWs = null;
    }
    if (avatar) {
        try { avatar.disconnect(); } catch (e) { }
    }

    // Try to stop the old session on the server (best effort, don't block)
    if (avatarSessionData && avatarSessionData.session_token) {
        fetch('https://api.liveavatar.com/v1/sessions/stop', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${avatarSessionData.session_token}`
            },
            body: JSON.stringify({ session_id: avatarSessionData.session_id }),
            keepalive: true
        }).catch(() => { });
    }

    avatarSessionData = null;
    avatar = null;

    // Wait 3 seconds before restarting to let HeyGen's servers release the old session
    await new Promise(resolve => setTimeout(resolve, 3000));

    isAutoRestarting = false;

    // Start a brand new session — conversation history is preserved
    startAvatarSession();
}

async function startAvatarSession() {
    if (avatarSessionData) return;

    try {
        startAvatarBtn.disabled = true;
        startAvatarBtn.innerText = "Connecting...";

        // Update top-nav Connect button
        apiConnectionBtn.disabled = true;
        apiConnectionBtn.innerHTML = '<span class="material-symbols-sharp">sync</span> Connecting...';

        updateStatus("Initializing Avatar API...", "processing");

        // Step 1: Get a session token from LiveAvatar
        const tokenResponse = await fetch('https://api.liveavatar.com/v1/sessions/token', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Api-Key': LIVEAVATAR_API_KEY
            },
            body: JSON.stringify({
                mode: "LITE",
                avatar_id: "dd73ea75-1218-4ef3-92ce-606d5f7fbc0a",
                is_sandbox: false,
                activity_idle_timeout: 600, // 10 minutes timeout instead of automatic close
                avatar_persona: {
                    voice_id: "9c8b542a-bf5c-4f4c-9011-75c79a274387" // Professional Male
                }
            })
        });

        if (!tokenResponse.ok) {
            throw new Error(`Failed to create session token: ${tokenResponse.status} ${await tokenResponse.text()}`);
        }

        const tokenResult = await tokenResponse.json();
        const sessionToken = tokenResult.data.session_token;
        const sessionId = tokenResult.data.session_id;

        updateStatus("Starting Avatar Session...", "processing");

        // Step 2: Start the session using Bearer auth with session_token
        const startResponse = await fetch('https://api.liveavatar.com/v1/sessions/start', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${sessionToken}`
            },
            body: JSON.stringify({
                session_token: sessionToken
            })
        });

        if (!startResponse.ok) {
            throw new Error(`Failed to start session: ${startResponse.status} ${await startResponse.text()}`);
        }

        const startResult = await startResponse.json();
        // Save all session info we need
        avatarSessionData = {
            session_id: startResult.data.session_id,
            session_token: sessionToken,
            livekit_url: startResult.data.livekit_url,
            livekit_client_token: startResult.data.livekit_client_token,
            ws_url: startResult.data.ws_url
        };

        updateStatus("Connecting Live Video...", "processing");

        // Step 3: Connect to LiveKit WebRTC Room
        avatar = new LivekitClient.Room({
            adaptiveStream: true,
            dynacast: true,
            videoCaptureDefaults: { resolution: LivekitClient.VideoPresets.h720.resolution },
        });

        // Step 4: Attach Event Listeners for incoming video/audio tracks
        avatar.on(LivekitClient.RoomEvent.TrackSubscribed, (track, publication, participant) => {
            console.log("LiveAvatar track subscribed:", track.kind, track.sid);

            if (track.kind === 'video') {
                // Directly attach the LiveKit video track to our video element
                track.attach(avatarVideo);
                avatarVideo.muted = false;
                avatarVideo.style.display = 'block';
                avatarVideo.play().catch(e => console.warn("Video autoplay blocked:", e));

                if (avatarPlaceholder) avatarPlaceholder.style.display = 'none';

                startAvatarBtn.style.display = 'none';
                stopAvatarBtn.style.display = 'inline-block';
                micBtn.disabled = false;
                transcriptContent.disabled = false;
                isConnected = true;

                // Update top-nav Connect button
                apiConnectionBtn.disabled = false;
                apiConnectionBtn.innerHTML = '<span class="material-symbols-sharp">link_off</span> Disconnect';
                if (apiConnectionBtn.classList.contains('btn-connect')) {
                    apiConnectionBtn.classList.replace('btn-connect', 'btn-disconnect');
                }

                updateStatus("Connected", "ready");
                transcriptContent.value = "Avatar Ready. Tap microphone icon to speak...";
            } else if (track.kind === 'audio') {
                // Create a dedicated audio element and attach the track to it
                const audioEl = track.attach();
                audioEl.id = 'liveavatar-audio-' + track.sid;
                audioEl.style.display = 'none';
                document.body.appendChild(audioEl);
                audioEl.volume = 1.0;
                audioEl.play().catch(e => console.warn("Audio autoplay blocked:", e));
            }
        });

        // FIX: Handle track unsubscribed — auto-restart when HeyGen kills the session
        avatar.on(LivekitClient.RoomEvent.TrackUnsubscribed, (track, publication, participant) => {
            console.warn("LiveAvatar track unsubscribed:", track.kind, track.sid);
            track.detach();

            if (track.kind === 'video') {
                // Show placeholder again so the user doesn't see a black box
                if (avatarPlaceholder) {
                    avatarPlaceholder.style.display = 'block';
                    avatarPlaceholder.style.opacity = '0.6';
                }
                avatarVideo.style.display = 'none';
                updateStatus("Session expired — restarting...", "processing");
                transcriptContent.value = "Reconnecting to avatar...";

                // Auto-restart: tear down and create a fresh session
                autoRestartSession();
            }
        });

        // FIX: Handle reconnection events for resilient connections
        avatar.on(LivekitClient.RoomEvent.Reconnecting, () => {
            console.warn("LiveKit reconnecting...");
            updateStatus("Reconnecting...", "processing");
        });

        avatar.on(LivekitClient.RoomEvent.Reconnected, () => {
            console.log("LiveKit reconnected successfully");
            updateStatus("Connected", "ready");
        });

        avatar.on(LivekitClient.RoomEvent.Disconnected, () => {
            console.log("LiveAvatar Stream Disconnected");
            // Auto-restart if the disconnect was unexpected (not user-triggered)
            if (isConnected && avatarSessionData) {
                updateStatus("Session expired — restarting...", "processing");
                autoRestartSession();
            } else {
                endAvatarSession();
            }
        });

        // Step 5: Actually Connect to the LiveKit Room
        await avatar.connect(avatarSessionData.livekit_url, avatarSessionData.livekit_client_token);

        // Step 6: Open WebSocket for CUSTOM mode commands (speak, interrupt, etc.)
        function connectAvatarWebSocket() {
            if (!avatarSessionData || !avatarSessionData.ws_url) return;

            avatarWs = new WebSocket(avatarSessionData.ws_url);
            avatarWs.onopen = () => {
                console.log("LiveAvatar WebSocket connected");
                // Greet the user ONLY on the very first connection (not on auto-restarts)
                if (!hasGreetedOnce) {
                    audioQueue.enqueue("Hello doctor. I'm ready when you are.");
                    hasGreetedOnce = true;
                }
            };
            avatarWs.onmessage = (event) => {
                try {
                    const msg = JSON.parse(event.data);
                    console.log("LiveAvatar WS event:", msg.type, msg);

                    // Handle avatar state events for UI updates
                    if (msg.type === 'agent.speaking_start' || msg.type === 'avatar.speaking_start') {
                        avatarWrapper.classList.add('speaking');
                        if (speakingRings) speakingRings.classList.add('active');
                        updateStatus('Patient speaking...', 'speaking');
                        instructionText.innerText = 'Patient is speaking...';
                    } else if (msg.type === 'agent.speaking_end' || msg.type === 'avatar.speaking_end') {
                        avatarWrapper.classList.remove('speaking');
                        if (speakingRings) speakingRings.classList.remove('active');
                        updateStatus('Online', 'ready');
                        instructionText.innerText = 'Verify medical information.';
                        transcriptContent.value = 'Tap microphone icon to speak...';
                    }
                } catch (e) { /* non-JSON message, ignore */ }
            };
            avatarWs.onerror = (err) => console.error("LiveAvatar WS error:", err);

            // FIX: Auto-reconnect WebSocket on unexpected close
            avatarWs.onclose = (event) => {
                console.warn("LiveAvatar WS closed. Code:", event.code, "Reason:", event.reason);
                // Only reconnect if the session is still active (not a manual disconnect)
                if (avatarSessionData && isConnected) {
                    console.log("Attempting WebSocket reconnection in 2 seconds...");
                    setTimeout(() => {
                        if (avatarSessionData && isConnected) {
                            connectAvatarWebSocket();
                        }
                    }, 2000);
                }
            };
        }

        if (avatarSessionData.ws_url) {
            connectAvatarWebSocket();

            // FIX: Keep-alive now pings BOTH the WebSocket AND the REST session API
            keepAliveTimer = setInterval(() => {
                // Ping WebSocket to keep the command channel alive
                if (avatarWs && avatarWs.readyState === WebSocket.OPEN) {
                    try {
                        avatarWs.send(JSON.stringify({ type: "session.keep_alive" }));
                    } catch (e) { }
                }

                // Ping REST API to keep the server session alive
                if (avatarSessionData && avatarSessionData.session_token) {
                    fetch('https://api.liveavatar.com/v1/sessions/keep_alive', {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'Authorization': `Bearer ${avatarSessionData.session_token}`
                        },
                        body: JSON.stringify({
                            session_id: avatarSessionData.session_id
                        })
                    }).catch(e => console.warn("REST keep-alive failed:", e));
                }
            }, 8000); // Every 8 seconds — aggressive pinging to prevent server timeout
        } else {
            // Fallback: greet via REST if no ws_url
            audioQueue.enqueue("Hello doctor. I'm ready when you are.");
        }

    } catch (error) {
        console.error("Failed to start avatar session:", error);

        const logs = document.getElementById('debug-logs-content');
        if (logs) {
            document.getElementById('debug-logger').style.display = 'block';
            logs.innerHTML += `<span style="color:red">[API ERROR] ${error.message}</span><br>`;
        }

        startAvatarBtn.disabled = false;
        startAvatarBtn.innerText = "Start Interactive Avatar";

        // Reset top-nav Connect button
        apiConnectionBtn.disabled = false;
        apiConnectionBtn.innerHTML = '<span class="material-symbols-sharp">sensors</span> Connect';

        updateStatus("Disconnected", "disconnected");
    }
}

async function endAvatarSession() {
    if (!avatarSessionData) return;

    // Clear the keep-alive heartbeat
    if (keepAliveTimer) {
        clearInterval(keepAliveTimer);
        keepAliveTimer = null;
    }

    try {
        // Close WebSocket
        if (avatarWs) {
            avatarWs.close();
            avatarWs = null;
        }

        // Disconnect WebRTC
        if (avatar) {
            avatar.disconnect();
        }

        // Stop the session on LiveAvatar servers
        await fetch('https://api.liveavatar.com/v1/sessions/stop', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${avatarSessionData.session_token}`
            },
            body: JSON.stringify({
                session_id: avatarSessionData.session_id
            })
        });
    } catch (e) {
        console.warn("Avatar stop error:", e);
    }

    avatarVideo.srcObject = null;
    avatarSessionData = null;
    avatar = null;

    // Clean up any attached audio elements
    document.querySelectorAll('[id^="liveavatar-audio-"]').forEach(el => el.remove());

    if (avatarPlaceholder) {
        avatarPlaceholder.style.display = 'block';
        avatarPlaceholder.style.opacity = '0.6';
    }

    startAvatarBtn.style.display = 'inline-block';
    startAvatarBtn.disabled = false;
    startAvatarBtn.innerText = "Start Interactive Avatar";
    stopAvatarBtn.style.display = 'none';
    micBtn.disabled = true;
    transcriptContent.disabled = true;
    isConnected = false;

    // Reset top-nav Connect button
    apiConnectionBtn.disabled = false;
    apiConnectionBtn.innerHTML = '<span class="material-symbols-sharp">sensors</span> Connect';
    if (apiConnectionBtn.classList.contains('btn-disconnect')) {
        apiConnectionBtn.classList.replace('btn-disconnect', 'btn-connect');
    }

    updateStatus("Offline", "disconnected");
    transcriptContent.value = "Start the avatar and enable microphone to speak...";
}

// Legacy speakAvatarText removed; function migrated to AudioPlayerQueue chunking pipeline!

// Clean up gracefully on page unload
window.addEventListener('beforeunload', () => {
    if (avatarSessionData && avatarSessionData.session_id) {
        // Use keepalive or sendBeacon to ensure the request completes even if the page closes
        if (avatarWs) {
            avatarWs.close();
        }
        fetch('https://api.liveavatar.com/v1/sessions/stop', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${avatarSessionData.session_token}`
            },
            body: JSON.stringify({
                session_id: avatarSessionData.session_id
            }),
            keepalive: true
        }).catch(e => console.error("Unload cleanup error:", e));
    }
});

// Bind attach button commands
startAvatarBtn.addEventListener('click', startAvatarSession);
stopAvatarBtn.addEventListener('click', endAvatarSession);

// Connect standard top-nav UI API button to start/stop avatar session
apiConnectionBtn.addEventListener('click', () => {
    if (isConnected) {
        endAvatarSession();
    } else {
        startAvatarSession();
    }
});

