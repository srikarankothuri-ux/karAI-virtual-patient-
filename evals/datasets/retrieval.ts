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
];
