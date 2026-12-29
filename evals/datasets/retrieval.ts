/**
 * Labelled retrieval set: doctor phrasing (lay and clinical) → dossier facts
 * that must appear in the top-k. Used by `npm run eval` and the unit tests.
 */
export interface RetrievalCase {
  scenarioId: string;
  query: string;
  expected: string[];
}

export const RETRIEVAL_CASES: RetrievalCase[] = [
  // Appendicitis
  { scenarioId: 'acute-appendicitis', query: 'When did the pain first start?', expected: ['app-onset'] },
  { scenarioId: 'acute-appendicitis', query: 'Has the pain moved at all since it began?', expected: ['app-migration'] },
  { scenarioId: 'acute-appendicitis', query: 'Can you describe what the pain feels like?', expected: ['app-character'] },
  { scenarioId: 'acute-appendicitis', query: 'Does anything make it worse, like coughing?', expected: ['app-exacerbating'] },
  { scenarioId: 'acute-appendicitis', query: 'Have you taken any painkillers?', expected: ['app-relieving'] },
  { scenarioId: 'acute-appendicitis', query: 'On a scale of one to ten how bad is it?', expected: ['app-severity'] },
  { scenarioId: 'acute-appendicitis', query: 'Have you been sick or vomited?', expected: ['app-nausea'] },
  { scenarioId: 'acute-appendicitis', query: 'When did you last eat or drink anything?', expected: ['app-appetite'] },
  { scenarioId: 'acute-appendicitis', query: 'Have you had a fever or felt hot and shivery?', expected: ['app-fever'] },
  { scenarioId: 'acute-appendicitis', query: 'Any changes to your bowels? Diarrhoea?', expected: ['app-bowels'] },
  { scenarioId: 'acute-appendicitis', query: 'Any burning when you pass urine?', expected: ['app-urinary'] },
  { scenarioId: 'acute-appendicitis', query: 'Any pain in your testicles?', expected: ['app-testes'] },
  { scenarioId: 'acute-appendicitis', query: 'Do you take any regular tablets?', expected: ['app-meds'] },
  { scenarioId: 'acute-appendicitis', query: 'Are you allergic to anything?', expected: ['app-allergy'] },
  { scenarioId: 'acute-appendicitis', query: 'Does anything run in the family?', expected: ['app-family'] },
  { scenarioId: 'acute-appendicitis', query: 'Do you smoke?', expected: ['app-smoking'] },
  { scenarioId: 'acute-appendicitis', query: 'What do you do for work and who is at home?', expected: ['app-home'] },
  { scenarioId: 'acute-appendicitis', query: 'Is there anything you are particularly worried about?', expected: ['app-concerns'] },
  // ACS
  { scenarioId: 'acute-coronary-syndrome', query: 'What were you doing when it started?', expected: ['acs-onset'] },
  { scenarioId: 'acute-coronary-syndrome', query: 'Does the pain spread anywhere, like your arm?', expected: ['acs-radiation'] },
  { scenarioId: 'acute-coronary-syndrome', query: 'Can you describe the pain? Is it sharp or heavy?', expected: ['acs-character'] },
  { scenarioId: 'acute-coronary-syndrome', query: 'Have you been sweaty or felt sick?', expected: ['acs-autonomic'] },
  { scenarioId: 'acute-coronary-syndrome', query: 'Have you had anything like this before on exertion?', expected: ['acs-prodrome'] },
  { scenarioId: 'acute-coronary-syndrome', query: 'Is it a tearing pain going through to your back?', expected: ['acs-dissection'] },
  { scenarioId: 'acute-coronary-syndrome', query: 'Do you have any medical conditions like diabetes?', expected: ['acs-pmh'] },
  { scenarioId: 'acute-coronary-syndrome', query: 'What medications do you take?', expected: ['acs-meds'] },
  { scenarioId: 'acute-coronary-syndrome', query: 'How many cigarettes do you smoke a day?', expected: ['acs-smoking'] },
  { scenarioId: 'acute-coronary-syndrome', query: 'Any heart problems in your family?', expected: ['acs-family'] },
  { scenarioId: 'acute-coronary-syndrome', query: 'What worries you most about this?', expected: ['acs-concerns'] },
  // PE
  { scenarioId: 'pulmonary-embolism', query: 'Is the pain worse when you breathe in?', expected: ['pe-exacerbating'] },
  { scenarioId: 'pulmonary-embolism', query: 'Have you coughed up any blood?', expected: ['pe-haemoptysis'] },
  { scenarioId: 'pulmonary-embolism', query: 'Any pain or swelling in your legs?', expected: ['pe-calf'] },
  { scenarioId: 'pulmonary-embolism', query: 'Have you travelled anywhere recently or been on a long flight?', expected: ['pe-travel'] },
  { scenarioId: 'pulmonary-embolism', query: 'Have you travelled anywhere recently?', expected: ['pe-travel'] }, // regression: eval-caught stemming bug
  { scenarioId: 'pulmonary-embolism', query: 'Been abroad lately?', expected: ['pe-travel'] },
  { scenarioId: 'pulmonary-embolism', query: 'Have you had any operations recently?', expected: ['pe-surgery'] },
  { scenarioId: 'pulmonary-embolism', query: 'Have you felt faint or dizzy?', expected: ['pe-palpitations'] },
  { scenarioId: 'pulmonary-embolism', query: 'Has anyone in your family had blood clots?', expected: ['pe-family'] },
  { scenarioId: 'pulmonary-embolism', query: 'How is your breathing?', expected: ['pe-breathless'] },
  { scenarioId: 'pulmonary-embolism', query: 'What are you hoping we can do for you today?', expected: ['pe-expectations'] },

  // ── Expansion set v2 (queries 41–65): previously untested dossier facts, mixed lay/clinical phrasing ──
  // Appendicitis
  { scenarioId: 'acute-appendicitis', query: 'Does the pain go anywhere else, like your back or groin?', expected: ['app-radiation'] },
  { scenarioId: 'acute-appendicitis', query: 'Any chest pain or shortness of breath?', expected: ['app-chest'] },
  { scenarioId: 'acute-appendicitis', query: 'Have you ever had a pain like this before?', expected: ['app-previous'] },
  { scenarioId: 'acute-appendicitis', query: 'Any long-term health conditions, or have you had surgery before?', expected: ['app-pmh'] },
  { scenarioId: 'acute-appendicitis', query: 'How much alcohol do you drink in a typical week?', expected: ['app-alcohol'] },
  { scenarioId: 'acute-appendicitis', query: 'Could it be something you ate? Any takeaways recently?', expected: ['app-travel'] },
  { scenarioId: 'acute-appendicitis', query: 'What do you think might be causing it?', expected: ['app-ideas'] },
  { scenarioId: 'acute-appendicitis', query: 'What would you like us to do for you today?', expected: ['app-expectations'] },
  // ACS
  { scenarioId: 'acute-coronary-syndrome', query: 'Can you point to where you feel it?', expected: ['acs-site'] },
  { scenarioId: 'acute-coronary-syndrome', query: 'Has it been constant since it started, or does it come and go?', expected: ['acs-timing'] },
  { scenarioId: 'acute-coronary-syndrome', query: 'Does pressing on your chest or changing position make it worse?', expected: ['acs-exacerbating'] },
  { scenarioId: 'acute-coronary-syndrome', query: 'Have you tried anything for it, like antacids?', expected: ['acs-relieving'] },
  { scenarioId: 'acute-coronary-syndrome', query: 'Any palpitations or blackouts?', expected: ['acs-palpitations'] },
  { scenarioId: 'acute-coronary-syndrome', query: 'Do you drink alcohol or use recreational drugs like cocaine?', expected: ['acs-alcohol'] },
  { scenarioId: 'acute-coronary-syndrome', query: 'Tell me a bit about your job and your diet.', expected: ['acs-lifestyle'] },
  { scenarioId: 'acute-coronary-syndrome', query: 'Are you allergic to any medicines?', expected: ['acs-allergy'] },
  // PE
  { scenarioId: 'pulmonary-embolism', query: 'Where exactly is the chest pain?', expected: ['pe-site'] },
  { scenarioId: 'pulmonary-embolism', query: 'Is it a sharp pain or more of a heavy pressure?', expected: ['pe-character'] },
  { scenarioId: 'pulmonary-embolism', query: 'Have you had a temperature or any green phlegm?', expected: ['pe-fever'] },
  { scenarioId: 'pulmonary-embolism', query: 'Any weight loss or night sweats?', expected: ['pe-weight'] },
  { scenarioId: 'pulmonary-embolism', query: 'Are you on any blood thinners or regular medication?', expected: ['pe-meds'] },
  { scenarioId: 'pulmonary-embolism', query: 'Do you smoke or drink?', expected: ['pe-smoking'] },
  { scenarioId: 'pulmonary-embolism', query: 'What do you do for work, and do you exercise?', expected: ['pe-social'] },
  { scenarioId: 'pulmonary-embolism', query: 'What is worrying you most about all this?', expected: ['pe-concerns'] },
  { scenarioId: 'pulmonary-embolism', query: 'Is there anything that eases the pain?', expected: ['pe-relieving'] },
];
