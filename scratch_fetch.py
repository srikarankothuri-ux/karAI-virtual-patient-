import json
from evaluate_fscore import generate_response

with open('test_data.json', 'r') as f:
    data = json.load(f)

print("AI Patient's actual answers to the irrelevant questions:")
for i in range(24, 29):
    q = data[i]['clinician_question']
    a = generate_response(q)
    print(f"\nQ: {q}")
    print(f"A: {a}")
