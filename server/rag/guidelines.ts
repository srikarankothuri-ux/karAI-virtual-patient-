import type { RetrievedChunk } from '../../shared/types.js';
import { Bm25Index } from './bm25.js';

export interface GuidelineChunk {
  id: string;
  scenarioId: string;
  source: string;
  text: string;
}

/**
 * Curated UK NHS / NICE clinical guidance chunks used strictly on the
 * clinician-facing OSCE debrief side (never injected into the lay patient).
 */
export const GUIDELINE_CHUNKS: GuidelineChunk[] = [
  {
    id: 'nice-app-1',
    scenarioId: 'acute-appendicitis',
    source: 'NICE NG147 / Surgical Assessment',
    text: 'Suspected acute appendicitis requires nil by mouth (establish last oral intake), IV access with FBC, CRP, U&E, and group & save, analgesia, antiemetic, and prompt surgical review for laparoscopic appendicectomy.',
  },
  {
    id: 'nice-app-2',
    scenarioId: 'acute-appendicitis',
    source: 'BNF / NHS Antimicrobial Stewardship',
    text: 'Document drug allergies before prescribing prophylactic surgical antibiotics; in penicillin allergy, avoid beta-lactams (e.g. co-amoxiclav) and use local non-penicillin alternatives such as gentamicin + metronidazole or ciprofloxacin + metronidazole.',
  },
  {
    id: 'nice-app-3',
    scenarioId: 'acute-appendicitis',
    source: 'RCS / Surgical Triage',
    text: 'Screen for differential diagnoses in right iliac fossa pain in adult males, including ureteric colic, gastroenteritis, Crohn ileitis, and testicular torsion (exclude scrotal pathology).',
  },
  {
    id: 'nice-acs-1',
    scenarioId: 'acute-coronary-syndrome',
    source: 'NICE NG185 (Acute Coronary Syndromes)',
    text: 'For suspected NSTEMI/ACS: obtain 12-lead ECG within 10 minutes, load with aspirin 300 mg, offer GTN and IV opioid + antiemetic if needed; give oxygen only if SpO2 < 94%. Risk-stratify with GRACE score and offer fondaparinux plus dual antiplatelet therapy after bleeding-risk check.',
  },
  {
    id: 'nice-acs-2',
    scenarioId: 'acute-coronary-syndrome',
    source: 'NICE CG95 / Chest Pain Assessment',
    text: 'Screen all acute chest pain presentations for life-threatening differentials including aortic dissection (tearing pain to back, BP differential) and pulmonary embolism (pleuritic pain, calf swelling, immobility).',
  },
  {
    id: 'nice-acs-3',
    scenarioId: 'acute-coronary-syndrome',
    source: 'DVLA Assessing Fitness to Drive (Group 2)',
    text: 'Group 2 vocational drivers (e.g. black-cab / taxi / lorry licences) with ACS/NSTEMI must stop driving immediately and notify the DVLA; driving is prohibited for at least 6 weeks pending functional assessment.',
  },
  {
    id: 'nice-pe-1',
    scenarioId: 'pulmonary-embolism',
    source: 'NICE NG158 (Venous Thromboembolic Diseases)',
    text: 'For suspected PE, calculate the two-level Wells score. If PE is likely (> 4 points), offer immediate CTPA and interim therapeutic anticoagulation (e.g. apixaban or LMWH) while awaiting imaging, after checking renal function, FBC, and clotting.',
  },
  {
    id: 'nice-pe-2',
    scenarioId: 'pulmonary-embolism',
    source: 'NICE NG158 / VTE Risk & Provocation',
    text: 'Elicit VTE provoking factors: recent surgery/immobility, long-haul travel, unilateral calf pain/swelling (DVT), haemoptysis, syncope, and family history of VTE. Provoked PE requires at least 3 months of anticoagulation.',
  },
  {
    id: 'nice-pe-3',
    scenarioId: 'pulmonary-embolism',
    source: 'BTS / Outpatient PE & Travel Counselling',
    text: 'Assess right ventricular strain (CTPA RV:LV ratio, troponin) and PESI score to determine suitability for ambulatory management; advise deferring non-essential long-haul air travel until anticoagulation is established and symptoms resolve.',
  },
];

const cache = new Map<string, Bm25Index>();

function indexForScenario(scenarioId: string): Bm25Index {
  let idx = cache.get(scenarioId);
  if (!idx) {
    const docs = GUIDELINE_CHUNKS.filter((g) => g.scenarioId === scenarioId).map((g) => ({
      id: g.id,
      section: g.source,
      text: g.text,
    }));
    idx = new Bm25Index(docs);
    cache.set(scenarioId, idx);
  }
  return idx;
}

export function retrieveGuidelines(scenarioId: string, query: string, k = 3): RetrievedChunk[] {
  const hits = indexForScenario(scenarioId).search(query, k);
  if (hits.length > 0) return hits;
  // Return all scenario guidelines if query is broad/empty
  return GUIDELINE_CHUNKS.filter((g) => g.scenarioId === scenarioId)
    .slice(0, k)
    .map((g) => ({ id: g.id, section: g.source, text: g.text, score: 1 }));
}
