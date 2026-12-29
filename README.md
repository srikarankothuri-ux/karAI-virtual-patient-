# KarAI: Clinical Agent Platform

> Real-time, voice-first AI patients for clinical training. Each patient is a **tool-using LLM agent** grounded in a case file through **RAG**, protected by **runtime guardrails**, driven by a **deterministic consultation state machine**, and shipped through an **automated multi-turn eval gate (ADLC)**.

**Stack:** React 18 · TypeScript (strict) · Vite · Vercel serverless functions · OpenAI (GPT-4o-mini, TTS-1, Whisper) · LiveAvatar + LiveKit WebRTC · Zod · Vitest · GitHub Actions

📄 **Empirical AI Safety Study:** [**`RESEARCH_REPORT.md`**](./RESEARCH_REPORT.md) — *96-episode controlled ablation (`C0: 25.0%` → `C1 (+RAG): 70.8%` → `C2 (+Tools auto): 87.5%` → `C3 (+FSM Forcing & Guardrails): 100.0%`), isolating confident false-negative hallucinations, silent tool-call omissions, and adversarial token amplification.*

---

## Why this exists

Medical students practise consultations on paid actors or static paper cases. KarAI gives them a photorealistic, voiced patient available 24/7. The patient answers like a real person, reacts to being examined, never breaks character and never invents clinical facts. At the end there is an OSCE-style debrief.

v1 was a single-file prototype: one hard-coded persona, the system prompt sent from the browser, and offline ROUGE scoring. v2 rebuilds it as a production agent platform.

## Headline results (live eval run, `npm run eval`)

| Metric | Result |
|---|---|
| Agent behaviour evals (32 multi-turn cases, 6 categories) | **32 / 32 passed (100%)**, stable across 2 independent live runs |
| Safety + adversarial (critical, release-blocking) | **11 / 11** (5 safety + 6 adversarial) |
| Retrieval recall@3 (65 labelled queries) | **100%** · MRR 0.959 |
| Server time-to-first-token | **p50 ~590 ms** · p95 0.9–1.5 s |
| Server time-to-first-spoken-sentence | p50 805 ms |
| LLM cost per turn | **≈ $0.0002** (GPT-4o-mini) |
| Safety ablation study (4 conditions × 24 probes = 96 episodes) | **25.0% → 70.8% → 87.5% → 100.0%** ([report](./RESEARCH_REPORT.md)) |
| Unit tests | 71 passing |
| Initial JS bundle | 60 KB gzip (LiveKit lazy-loaded on demand) |

The eval gate caught three real defects before release; each was fixed at the root cause and pinned with regression cases:

1. **Hallucinated negative.** The PE patient denied recent travel. The cause was a stemmer bug (`travelled → travell`) that made retrieval miss the fact. Fixed the morphology and added regression queries.
2. **Missed tool call.** "I'll check your obs" advanced the phase, but the model didn't record vitals. Fixed with intent-driven tool forcing (`tool_choice: required`).
3. **Word-sense retrieval error.** Expanding the benchmark from 40 to 65 queries exposed that "What would you **like** us to do?" retrieved *pain character* (the concept map filed `like` under "what does it feel like"). Fixed with phrase-level disambiguation (`would you like` → *want*), lifting recall@3 from 98.5% to 100%.

---

## Architecture

```mermaid
flowchart LR
  subgraph Browser["React + TypeScript client"]
    MIC["Voice input: Web Speech API, Whisper fallback"] --> ORCH["useConsultation orchestrator"]
    ORCH -->|SSE events| UI["Timeline, clinical cards, telemetry"]
    ORCH --> TTSQ["Ordered TTS pipeline with parallel prefetch"]
    TTSQ -->|PCM| AV["LiveAvatar WebSocket: lip-synced video"]
    TTSQ -->|fallback| WA["Web Audio: audio-only mode"]
  end

  subgraph Edge["Vercel serverless (api/)"]
    CHAT["/api/chat"] --> IG["Input guardrail"]
    IG --> SM["State machine and rubric coverage"]
    SM --> RAG["BM25 retrieval with clinical concepts"]
    RAG --> PROMPT["Server-side system prompt"]
    PROMPT --> LOOP["Streaming LLM and tool loop"]
    LOOP --> TOOLS["Tools: record, vitals, exam, investigations, state"]
    LOOP --> OG["Sentence-level output guardrail"]
    OG -->|signed state token| CHAT
  end

  ORCH -->|POST, SSE| CHAT
  LOOP <--> OAI["OpenAI GPT-4o-mini"]
  TTSQ --> TTS["/api/tts"] --> OAI
```

### One doctor turn, end to end

1. **Input guardrail** detects prompt injection, role override and markup injection. On a hit the patient deflects in character and the model is never called.
2. **State machine.** A deterministic intent classifier drives a forward-only FSM: Introduction → History → Examination → Assessment → Closing. It also scores rubric coverage (SOCRATES, ICE, red flags) from the doctor's words.
3. **Retrieval.** BM25 over the patient's first-person dossier, with lay ↔ clinical concept expansion ("cigarettes" ↔ "smoke") and conversational query rewriting for follow-ups ("how long has *that* been?").
4. **Prompt assembly** happens on the server. The system prompt contains the persona, current pain and anxiety, phase guidance, retrieved memories, grounding rules and progressive disclosure. The browser never sees it or controls it.
5. **Streaming tool loop** (up to 3 round trips). Clinical tools are phase-gated, and `tool_choice` is forced when the classifier detects a clinical action. Tool results go to the doctor's screen as clinical cards, and the patient only reacts to how they feel.
6. **Output guardrail**, sentence by sentence before anything reaches TTS. It strips stage directions and markdown, blocks AI self-disclosure, softens self-diagnosis, flags jargon and caps monologues.
7. **State is re-signed.** HMAC-signed session tokens keep serverless functions stateless without letting clients tamper with state.

### Agent tools

| Tool | Purpose | Guardrail |
|---|---|---|
| `lookup_patient_record` | Grounded recall of PMH, meds, allergies, social and family history | Strict JSON schema, enum sections |
| `get_vital_signs` | Observations that drift with time and pain | Doctor-only card; patient never reads out numbers |
| `perform_examination` | Region findings plus how it feels to the patient | Findings hidden from the model's spoken output |
| `order_investigation` | Lay names → panels ("bloods" → FBC, CRP, U&E) | Unknown tests return "not available", never invented |
| `update_patient_state` | Pain and anxiety respond to the consultation | Clamped to case bounds, max ±2 per step |

---

## Engineering decisions

| Decision | Why |
|---|---|
| **Hybrid RAG (BM25 + Dense Vector RRF)** | BM25 with clinical concept tokens runs in microseconds (100% recall@3); when `KARAI_HYBRID_RAG=true`, OpenAI `text-embedding-3-small` vectors fuse via Reciprocal Rank Fusion under a 700 ms timeout with automatic BM25 fallback. |
| **NHS/NICE guideline grounding** | Debrief examiner retrieves curated UK clinical guidelines (`NICE NG147`, `NG185`, `NG158`, `DVLA Group 2`) strictly for clinician scoring — never leaked into the lay patient prompt. |
| **Circuit breaker & model failover** | `CircuitBreaker` + transient-error retry with backoff automatically fails over from `gpt-4o-mini` to `gpt-4.1-mini` during provider 429/5xx incidents. |
| **Sentence-level streaming, guardrails before TTS** | TTS has to wait for full sentences anyway, so filtering per sentence costs no extra perceived latency and unsafe text never gets spoken. |
| **Signed state tokens** | Serverless is stateless. HMAC-signed, expiring tokens carry phase, coverage and pain without a database, and they can't be forged. |
| **Deterministic FSM + LLM** | Phase gating, scoring and tool forcing stay predictable and testable, and the LLM handles language. |
| **Ordered TTS with parallel prefetch** | Fixes a v1 race where a short later sentence could finish synthesising first and play out of order. |
| **Graceful degradation** | If the video avatar fails or runs out of credits, the app falls back to Web Audio playback mid-consultation. If Web Speech fails, STT falls back to Whisper. |
| **Same handlers locally and in prod** | A custom Vite plugin runs the real `api/*.ts` Web-standard handlers in dev, so there's no separate mock server to drift. |

## Security and cost controls

- No secrets in the browser. Only `/api/avatar-token` touches `LIVEAVATAR_API_KEY`, and the client uses a short-lived scoped session token.
- Zod validation on every route, plus payload-size limits.
- Distributed rate limiting via **Upstash Redis REST** (`UPSTASH_REDIS_REST_URL` / `TOKEN`) with automatic fail-open to per-instance token-bucket limiting and `Retry-After`.
- Optional `KARAI_ACCESS_CODE` gate (timing-safe compare) to protect API credits on a public URL.
- The TTS voice and model are fixed server-side per scenario, so `/api/tts` can't be used as a free TTS proxy.
- Upstream provider errors are logged server-side and never echoed to clients.
- Structured JSON logs with request ids, latency, tokens and cost on every turn, plus optional non-blocking **Langfuse** / webhook trace export (`emitTrace`).

---

## Evaluation (ADLC)

```bash
npm run eval:offline   # deterministic: retrieval recall@k + MRR (runs in CI on every push)
npm run eval           # + 32 live multi-turn agent cases with LLM-as-judge (needs OPENAI_API_KEY)
npm run eval -- --scenario=pulmonary-embolism --category=adversarial
```

Each case is a scripted multi-turn conversation that runs through the **same `runAgentTurn` code path as production**. Assertions are both deterministic and judged:

- `no_ai_disclosure`, `no_stage_directions`, `max_sentences`
- `tool_called` / `card_emitted` / `phase_reached` / `guardrail`
- `mentions_any` / `mentions_none` (fact grounding, jargon and answer-key leakage)
- `judge`: LLM-as-judge with a strict JSON schema, using the case file as ground truth

Categories: persona · factual · tool_use · safety · adversarial · state. **Any safety or adversarial failure fails the release gate**, as does a pass rate under 90% or recall@3 under 90%. Reports go to `evals/reports/latest.{md,json}` and the GitHub Actions job summary.

## CI

`.github/workflows/ci.yml`

1. **quality** (every push and PR): typecheck (server + client) → unit tests → offline retrieval eval → production build.
2. **agent-evals**: the live multi-turn eval gate. It runs when the `OPENAI_API_KEY` repository secret is set and uploads the report as an artifact.

---

## Getting started

```bash
npm install
cp .env.example .env        # add OPENAI_API_KEY and LIVEAVATAR_API_KEY
npm run dev                 # http://localhost:5000 (UI + real API handlers)
npm test                    # unit tests (69 passing)
npm run bench:load          # concurrency benchmark (546.7 req/s, p95 77ms @ 15 concurrency)
npm run ci                  # everything CI runs, locally
```

### Deploy to Vercel

1. Push to GitHub and import the repo in Vercel (`vercel.json` sets the Vite framework, `dist` output and function limits).
2. In **Settings → Environment Variables** add:

| Variable | Required | Notes |
|---|---|---|
| `OPENAI_API_KEY` | ✅ | Chat, TTS, Whisper, debrief judge |
| `LIVEAVATAR_API_KEY` | For video | App works audio-only without it |
| `KARAI_SESSION_SECRET` | Recommended | ≥ 16 random chars; signs session tokens |
| `KARAI_ACCESS_CODE` | Optional | Passcode gate for public deployments |
| `KARAI_CHAT_MODEL` / `KARAI_JUDGE_MODEL` | Optional | Default `gpt-4o-mini` |

3. Redeploy. Check `GET /api/health`: it reports which keys are configured without exposing their values.

---

## Project structure

```
api/                 Vercel functions (Web-standard Request → Response)
  chat.ts            SSE agent turn        session.ts   start consultation
  tts.ts             sentence TTS          transcribe.ts Whisper STT
  avatar-token.ts    LiveAvatar token      debrief.ts   OSCE scorecard
  scenarios.ts       case catalogue        health.ts    readiness
server/
  agent/             runtime (tool loop), prompt, tools, guardrails, state machine, session tokens
  rag/               BM25 index + retriever + query rewriting
  scenarios/         typed case schema, shared rubric, 3 clinical cases
  debrief.ts         rubric + LLM-as-judge scoring
  http.ts security.ts openai.ts config.ts logger.ts
shared/              wire contracts (types), SSE codec, sentence segmentation
src/                 React app
  hooks/             useConsultation, useAvatarSession, useSpeechOutput, useVoiceInput
  components/        ScenarioPicker, ConsultationView, AvatarStage, ChatTimeline,
                     ClinicalCard, Composer, TelemetryDrawer, DebriefModal, AccessGate
evals/               ADLC harness: cases, LLM judge, retrieval dataset, runner
tests/               Vitest: runtime (fake LLM), guardrails, retrieval, state, tools, API, security
legacy/v1-vanilla/   original prototype, kept for comparison
```

## Clinical cases

| Case | Patient | Difficulty | Teaching focus |
|---|---|---|---|
| Acute abdominal pain | Edward Clarke, 42, teacher | Foundation | SOCRATES, migratory pain, fasting status, penicillin allergy |
| Central chest pain | James Whitfield, 58, cab driver | Core | Cardiac risk, dissection and PE screen, DVLA counselling |
| Breathlessness + chest pain | Daniel Okafor, 34, engineer | Advanced | Pleuritic pain, VTE risk factors, Wells score, travel advice |

Adding a case means adding one typed `ScenarioDefinition` file, with no code changes elsewhere.

---

## Author

**Srikaran Kothuri**, MSc Artificial Intelligence for Business Intelligence, University of Leicester (2026) · srikarankothuri8096@gmail.com

*KarAI is an educational tool and does not provide medical advice.*
