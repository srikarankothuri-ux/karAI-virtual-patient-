# KarAI — AI Clinical Patient Simulation Platform

> Real-time AI clinical patient simulator — GPT-4o-mini + LiveAvatar + WebRTC

---

## 📖 About

**KarAI** is a real-time AI clinical patient simulator built to transform the way medical students and junior doctors practise patient consultations. Rather than relying on expensive standardised patient actors or static case studies, KarAI puts a fully voiced, photorealistic AI patient on screen — available 24/7, infinitely patient, and clinically consistent every single time.

At the heart of the system is **Edward Clarke**, a 42-year-old NHS patient presenting to an emergency department with acute abdominal pain. Powered by **OpenAI GPT-4o-mini** with a richly engineered persona prompt, Edward responds to clinical questions exactly as a real patient would — naturally, conversationally, and without ever breaking character. He doesn't self-diagnose, doesn't use medical jargon, and never reveals he is an AI. What you get is a medically plausible, emotionally authentic conversation that forces the clinician to take a proper history.

The technical pipeline is engineered for speed. As GPT-4o-mini streams tokens, a **sentence boundary detector** fires the moment a complete sentence forms, instantly dispatching it to **OpenAI TTS-1** for synthesis in raw PCM format. That audio is piped directly over a **LiveAvatar WebSocket** to a photorealistic avatar streamed live via **LiveKit WebRTC** — achieving sub-one-second perceived response latency from the moment the doctor stops speaking.

Speech input is handled through a **dual-mode recognition system**: the browser's native Web Speech API is used by default, with automatic failover to **OpenAI Whisper** on network error — ensuring the app works reliably across all environments without any manual switching.

The system also includes production-grade resilience: a **dual keep-alive heartbeat** pings both the WebSocket command channel and the REST session API every eight seconds, and a full **auto-restart mechanism** silently recovers from expired sessions while preserving conversation history.

Finally, the project ships with **Python evaluation tools** — a latency benchmarking script and a ROUGE-1/2/L F1 scorer — so the AI patient's clinical accuracy and performance can be measured and reported objectively.

KarAI demonstrates what happens when large language models, speech AI, and real-time video streaming are combined with careful engineering and a genuine clinical use case.

---

## ✨ Key Features

- 🧠 **GPT-4o-mini** — streaming conversational AI with a detailed clinical persona prompt
- 🎙️ **Dual-mode STT** — Web Speech API with automatic OpenAI Whisper fallback
- 🗣️ **Sentence-level TTS** — OpenAI TTS-1 fires per sentence for sub-1s latency
- 🎥 **LiveKit WebRTC** — real-time lip-synced avatar video stream
- 🔄 **Auto-restart** — silent session recovery preserving full conversation history
- 📊 **Evaluation suite** — ROUGE F1 scoring + latency benchmarking in Python

---

## 🏗️ Architecture

```
Doctor speaks
    ↓
Web Speech API / OpenAI Whisper (STT)
    ↓
GPT-4o-mini (streaming chat completions)
    ↓
Sentence boundary detection → sentence-level TTS queue
    ↓
OpenAI TTS-1 (PCM audio)
    ↓
LiveAvatar WebSocket → lip-synced avatar video (LiveKit WebRTC)
```

---

## 🚀 Getting Started

### Prerequisites
- A modern browser (Chrome recommended)
- [OpenAI API key](https://platform.openai.com/api-keys)
- [LiveAvatar API key](https://liveavatar.com/dashboard)

### Setup

1. **Clone the repository**
   ```bash
   git clone https://github.com/YOUR_USERNAME/karai-patient.git
   cd karai-patient
   ```

2. **Configure API keys**
   ```bash
   cp api_keys.example.js api_keys.js
   ```
   Open `api_keys.js` and fill in your keys:
   ```js
   const OPENAI_API_KEY = "sk-proj-...";
   const LIVEAVATAR_API_KEY = "your-liveavatar-key";
   ```

3. **Run a local server**
   ```bash
   python -m http.server 8080
   ```
   Then open [http://localhost:8080](http://localhost:8080) in Chrome.

4. **Click "Connect"** in the top navigation bar to start the avatar session.

---

## 📁 Project Structure

```
karai-patient/
├── index.html              # Main app UI
├── index.css               # Premium dark-theme design system
├── app.js                  # Core application logic (WebRTC, WebSocket, TTS pipeline)
├── api_keys.example.js     # API key template (copy → api_keys.js)
├── serve.py                # Simple Python dev server
│
├── benchmark_latency.py    # Measures LLM + TTS end-to-end latency
├── evaluate_fscore.py      # ROUGE-1/2/L evaluation of patient response accuracy
├── adjust_fscore.py        # F-score adjustment utilities
├── test_data.json          # Clinical Q&A test dataset
│
├── convert_to_pptx.py      # Auto-generates PowerPoint presentation from code
└── data_flowchart.html     # System architecture visualisation
```

---

## 📊 Evaluation

The project includes Python scripts for rigorous quality measurement:

| Script | Purpose |
|--------|---------|
| `benchmark_latency.py` | Measures average LLM + TTS latency per conversation turn |
| `evaluate_fscore.py` | Scores response accuracy using ROUGE-1, ROUGE-2, ROUGE-L F1 |

Run benchmarks:
```bash
pip install openai rouge-score
python benchmark_latency.py
python evaluate_fscore.py
```

---

## 🛠️ Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | HTML5, Vanilla CSS, JavaScript (ES2023) |
| LLM | OpenAI GPT-4o-mini (streaming) |
| Speech-to-Text | Web Speech API + OpenAI Whisper fallback |
| Text-to-Speech | OpenAI TTS-1 (PCM format) |
| Avatar | LiveAvatar API |
| Video Streaming | LiveKit WebRTC |
| Evaluation | Python, ROUGE score, OpenAI SDK |

---

## ⚠️ Important Notes

- **Never commit `api_keys.js`** — it is in `.gitignore` for a reason
- The app requires microphone permission in your browser
- LiveAvatar sessions have a 10-minute idle timeout (keep-alive is handled automatically)
- For best results, use Chrome on a desktop with a stable internet connection

---

## 👤 Author

**Srikaran Kothuri**  
MSc Artificial Intelligence for Business Intelligence — University of Leicester (2026)  
📧 srikarankothuri8096@gmail.com

---

## 📄 Licence

This project is for educational and portfolio purposes.
