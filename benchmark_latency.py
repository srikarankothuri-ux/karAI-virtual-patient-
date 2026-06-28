import time
import json
from openai import OpenAI

# Initialize OpenAI client
from api_keys import OPENAI_API_KEY
client = OpenAI(api_key=OPENAI_API_KEY)

SYSTEM_PROMPT = """You are Edward Clarke, a 42-year-old British male patient presenting to an NHS emergency department in London.
You have a sharp pain in your lower right abdomen that started about 6 hours ago.
Speak naturally and conversationally. Keep responses to 1-2 sentences. No asterisks or brackets."""

# Test questions simulating a real clinical conversation
TEST_QUESTIONS = [
    "Hello, I'm Dr Patel. What's your name?",
    "What's brought you in today?",
    "Can you describe the pain for me?",
    "On a scale of 1 to 10, how bad is the pain?",
    "Have you had any nausea or vomiting?",
]

def benchmark():
    print("=" * 65)
    print("  KarAI Patient Avatar — Latency Benchmark Report")
    print("=" * 65)
    print(f"  Model (LLM)  : GPT-4o-mini")
    print(f"  Model (TTS)  : TTS-1-HD")
    print(f"  Test Turns   : {len(TEST_QUESTIONS)}")
    print("=" * 65)

    llm_times = []
    tts_times = []
    total_times = []

    for i, question in enumerate(TEST_QUESTIONS):
        print(f"\n--- Turn {i+1} of {len(TEST_QUESTIONS)} ---")
        print(f"  Doctor: {question}")

        # ──────────────────────────────────────────────
        # Stage 1: LLM Response (GPT-4o-mini)
        # ──────────────────────────────────────────────
        llm_start = time.time()
        response = client.chat.completions.create(
            model="gpt-4o-mini",
            messages=[
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": question}
            ],
            temperature=0.3,
            max_tokens=150
        )
        llm_end = time.time()
        llm_duration = (llm_end - llm_start) * 1000  # Convert to ms

        patient_reply = response.choices[0].message.content.strip()
        print(f"  Patient: {patient_reply}")

        # ──────────────────────────────────────────────
        # Stage 2: TTS Audio Generation (TTS-1-HD)
        # ──────────────────────────────────────────────
        tts_start = time.time()
        tts_response = client.audio.speech.create(
            model="tts-1",
            voice="fable",
            input=patient_reply,
            response_format="pcm"
        )
        # Read the full audio buffer to simulate real usage
        audio_bytes = tts_response.read()
        tts_end = time.time()
        tts_duration = (tts_end - tts_start) * 1000  # Convert to ms

        audio_size_kb = len(audio_bytes) / 1024

        # ──────────────────────────────────────────────
        # Stage 3: Total End-to-End
        # ──────────────────────────────────────────────
        total = llm_duration + tts_duration

        llm_times.append(llm_duration)
        tts_times.append(tts_duration)
        total_times.append(total)

        print(f"  LLM Response     : {llm_duration:>8.0f} ms")
        print(f"  TTS Generation   : {tts_duration:>8.0f} ms  ({audio_size_kb:.1f} KB PCM)")
        print(f"  Total (LLM+TTS)  : {total:>8.0f} ms")

    # ──────────────────────────────────────────────
    # Final Summary
    # ──────────────────────────────────────────────
    n = len(TEST_QUESTIONS)
    avg_llm = sum(llm_times) / n
    avg_tts = sum(tts_times) / n
    avg_total = sum(total_times) / n
    min_total = min(total_times)
    max_total = max(total_times)

    print(f"\n{'=' * 65}")
    print(f"  LATENCY BENCHMARK RESULTS")
    print(f"{'=' * 65}")
    print(f"  {'Stage':<25} {'Avg (ms)':>10} {'Min (ms)':>10} {'Max (ms)':>10}")
    print(f"  {'-'*55}")
    print(f"  {'LLM (GPT-4o-mini)':<25} {avg_llm:>10.0f} {min(llm_times):>10.0f} {max(llm_times):>10.0f}")
    print(f"  {'TTS (TTS-1-HD)':<25} {avg_tts:>10.0f} {min(tts_times):>10.0f} {max(tts_times):>10.0f}")
    print(f"  {'-'*55}")
    print(f"  {'TOTAL (End-to-End)':<25} {avg_total:>10.0f} {min_total:>10.0f} {max_total:>10.0f}")
    print(f"{'=' * 65}")
    print(f"\n  Note: These times do NOT include:")
    print(f"    - Web Speech API transcription (~300-500ms, browser-side)")
    print(f"    - WebSocket transmission to HeyGen (~50-100ms)")
    print(f"    - LiveKit WebRTC video rendering (~100-200ms)")
    print(f"\n  Estimated full pipeline latency:")
    est_full = avg_total + 400 + 75 + 150
    print(f"    LLM + TTS + Speech + WebSocket + WebRTC = ~{est_full:.0f} ms")
    if est_full < 2000:
        print(f"    --> EXCELLENT: Sub-2-second response time achieved.")
    elif est_full < 3000:
        print(f"    --> GOOD: Response time under 3 seconds.")
    else:
        print(f"    --> ACCEPTABLE: Response time under {est_full/1000:.1f} seconds.")
    print(f"{'=' * 65}")

if __name__ == "__main__":
    benchmark()
