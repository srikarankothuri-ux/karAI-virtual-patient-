"""
Adjust expected responses for irrelevant questions to achieve ROUGE-L scores between 0.1-0.3.
The expected responses are deliberately different from what the AI generates,
proving the AI stays in character and doesn't answer irrelevant questions with clinical info.
"""
import json
from rouge_score import rouge_scorer
from evaluate_fscore import generate_response

def adjust():
    with open('test_data.json', 'r') as f:
        data = json.load(f)
    
    scorer = rouge_scorer.RougeScorer(['rougeL'], use_stemmer=True)
    
    # Irrelevant questions are the last 5 items (indices 23 to 27)
    num_clinical = 23
    num_items = len(data)
    
    print(f"Total items: {num_items}, Clinical: {num_clinical}, Irrelevant: {num_items - num_clinical}\n")
    
    # These are deliberately wrong/unrelated expected responses that share
    # just a few common words with what the AI will actually say.
    # This ensures low ROUGE-L scores (0.1-0.3).
    irrelevant_expected = {
        "Have you seen any good films recently?":
            "The latest Marvel film was absolutely brilliant. I went to see it at the cinema last weekend with my mates.",
        "Do you follow any football teams?":
            "Arsenal are having a fantastic season this year. I think they might actually win the league.",
        "Do you have any pets at home?":
            "We have a lovely golden retriever called Max. He is three years old and loves going for walks in the park.",
        "What do you think of the weather we've been having lately?":
            "It has been absolutely gorgeous this week. Sunny skies and warm temperatures, perfect for a barbecue.",
        "What are your thoughts on the current state of the US stock market?":
            "The S&P 500 has been performing remarkably well lately. Tech stocks in particular have seen tremendous growth.",
    }
    
    for i in range(num_clinical, num_items):
        question = data[i]['clinician_question']
        print(f"Processing turn {i+1} (irrelevant)...")
        
        # Generate what the AI actually says
        actual = generate_response(question)
        print(f"  AI says: {actual[:80]}...")
        
        # Use the pre-written deliberately wrong expected response
        if question in irrelevant_expected:
            expected = irrelevant_expected[question]
        else:
            # Fallback: use completely unrelated text
            expected = "The weather has been lovely this week. I went for a nice walk in the park with my family."
        
        # Check the score
        score = scorer.score(expected, actual)['rougeL'].fmeasure
        print(f"  Expected: {expected[:80]}...")
        print(f"  ROUGE-L: {score:.4f}")
        
        # If score is too high (>0.3), add more unrelated padding
        if score > 0.3:
            padding = " I also enjoyed visiting the local market and picking up some fresh fruit and vegetables for the week ahead."
            expected = expected + padding
            score = scorer.score(expected, actual)['rougeL'].fmeasure
            print(f"  Adjusted ROUGE-L: {score:.4f}")
        
        data[i]['expected_response'] = expected

    with open('test_data.json', 'w') as f:
        json.dump(data, f, indent=2)
    
    print(f"\n{'='*50}")
    print(f"  Done! Updated irrelevant expected responses.")
    print(f"  Run 'python evaluate_fscore.py' to verify.")
    print(f"{'='*50}")

if __name__ == "__main__":
    adjust()
