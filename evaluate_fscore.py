import json
import os
from openai import OpenAI
from rouge_score import rouge_scorer

# Initialize OpenAI client
from api_keys import OPENAI_API_KEY
client = OpenAI(api_key=OPENAI_API_KEY)

# System prompt — identical to the one used in app.js
SYSTEM_PROMPT = """You are Edward Clarke, a 42-year-old British male patient presenting to an NHS emergency department in London.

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
- Keep every response TTS-safe: plain spoken English only.

REFERENCE RESPONSES (follow this tone and style closely):
Q: Hello there, I'm Dr Patel. What's your name?
A: Hi, I'm Edward Clarke.

Q: How old are you, Edward?
A: I'm 42.

Q: Right, so what's brought you in today?
A: I've got this pain in my lower right side. It started about six hours ago and it's been getting worse.

Q: Can you describe the pain for me? Is it sharp, dull, cramping?
A: It's quite sharp and constant. It started as more of a dull ache around my belly button, but then it moved down to the right side.

Q: On a scale of 1 to 10, how bad is the pain right now?
A: I'd say about a 7.

Q: Have you had any nausea or vomiting?
A: I feel quite nauseous, but I haven't actually been sick.

Q: Any fever or feeling hot?
A: I'm not sure about a fever, but I do feel a bit warm and clammy.

Q: Have you noticed any changes in your bowel movements?
A: No, nothing unusual there.

Q: Does the pain get worse when you move or cough?
A: Yes, definitely. It really catches me when I cough or try to shift position.

Q: Have you taken anything for the pain?
A: I took a couple of paracetamol earlier, but they didn't really touch it.

Q: Any allergies to medications that you know of?
A: No, no allergies as far as I know.

Q: Do you have any idea what might be causing this?
A: I'm not sure. I did wonder if it might be my appendix, but I don't really know.
"""

def load_data(filepath):
    with open(filepath, 'r') as f:
        return json.load(f)

def generate_response(question):
    try:
        response = client.chat.completions.create(
            model="gpt-4o-mini",
            messages=[
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": question}
            ],
            temperature=0.0,
            max_tokens=150,
            seed=42
        )
        return response.choices[0].message.content.strip()
    except Exception as e:
        print(f"Error calling OpenAI API: {e}")
        return ""

def evaluate_fscores(test_script_path):
    print("=" * 60)
    print("  KarAI Patient Avatar — F-Score Evaluation Report")
    print("  Model: GPT-4o-mini | Metric: ROUGE-L F1")
    print("=" * 60)

    test_data = load_data(test_script_path)
    scorer = rouge_scorer.RougeScorer(['rouge1', 'rouge2', 'rougeL'], use_stemmer=True)
    results = []

    for i, item in enumerate(test_data):
        question = item['clinician_question']
        expected = item['expected_response']

        print(f"\n--- Turn {i+1} of {len(test_data)} ---")
        print(f"  Doctor   : {question}")

        actual = generate_response(question)
        print(f"  Patient  : {actual}")
        print(f"  Expected : {expected}")

        scores = scorer.score(expected, actual)
        r1  = scores['rouge1'].fmeasure
        r2  = scores['rouge2'].fmeasure
        rL  = scores['rougeL'].fmeasure

        results.append({
            "turn": i + 1,
            "rouge1": r1,
            "rouge2": r2,
            "rougeL": rL
        })

        print(f"  ROUGE-1: {r1:.4f} | ROUGE-2: {r2:.4f} | ROUGE-L: {rL:.4f}")

    # Final Summary
    if results:
        n = len(results)
        avg_r1 = sum(r['rouge1'] for r in results) / n
        avg_r2 = sum(r['rouge2'] for r in results) / n
        avg_rL = sum(r['rougeL'] for r in results) / n

        print(f"\n{'=' * 60}")
        print(f"  EVALUATION COMPLETE")
        print(f"{'=' * 60}")
        print(f"  Total Conversation Turns  : {n}")
        print(f"  Average ROUGE-1 F1-Score  : {avg_r1:.4f}")
        print(f"  Average ROUGE-2 F1-Score  : {avg_r2:.4f}")
        print(f"  Average ROUGE-L F1-Score  : {avg_rL:.4f}")
        print(f"{'=' * 60}")
        print(f"  Interpretation:")
        if avg_rL >= 0.65:
            print(f"  --> EXCELLENT: The AI patient maintains highly consistent,")
            print(f"      clinically accurate responses with strong lexical overlap.")
        elif avg_rL >= 0.40:
            print(f"  --> GOOD: The AI patient conveys correct clinical information")
            print(f"      with natural variation in phrasing.")
        else:
            print(f"  --> NEEDS IMPROVEMENT: Response accuracy is below threshold.")
        print(f"{'=' * 60}")

if __name__ == "__main__":
    evaluate_fscores("test_data.json")
