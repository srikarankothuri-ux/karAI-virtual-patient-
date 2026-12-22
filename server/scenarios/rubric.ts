import type { RubricItem } from './types.js';

/**
 * Reusable history-taking rubric items (SOCRATES + standard clerking).
 * Scenarios compose these with case-specific red flags.
 */
export const HISTORY = {
  introduction: { id: 'introduction', label: 'Introduced self and confirmed patient identity', patterns: ["my name is", "i'?m (dr|doctor)", 'confirm your (name|date of birth)', "what'?s your name", 'can i (get|have|take) your name'] },
  openQuestion: { id: 'open_question', label: 'Opened with an open question', patterns: ["what'?s (brought|brings) you", 'what (has|can i)', 'how can i help', "tell me (what'?s|about) (been )?happen", 'what seems to be'] },
  site: { id: 'site', label: 'Site of the pain', patterns: ['where (is|does|exactly)', 'point to', 'show me where', 'which (side|part)', 'location'] },
  onset: { id: 'onset', label: 'Onset and duration', patterns: ['when did', 'how long', 'since when', 'start(ed)? suddenly', 'come on (suddenly|gradually)', 'onset'] },
  character: { id: 'character', label: 'Character of the pain', patterns: ['describe', 'what (does|is) (it|the pain) like', 'what kind of pain', 'sharp|dull|stabbing|burning|crushing|cramp'] },
  radiation: { id: 'radiation', label: 'Radiation', patterns: ['radiat', '(go|spread|move|travel)\\w* (anywhere|to|else|elsewhere)', 'anywhere else'] },
  associated: { id: 'associated', label: 'Associated symptoms', patterns: ['any other symptoms', 'anything else (going on|you.ve noticed)', 'associated'] },
  timing: { id: 'timing', label: 'Timing / pattern', patterns: ['constant|comes and goes|on and off|intermittent', 'all the time', 'getting (worse|better)', 'had (this|it) before', 'ever had'] },
  exacerbating: { id: 'exacerbating', label: 'Exacerbating factors', patterns: ['worse', 'aggravat', 'anything make'] },
  relieving: { id: 'relieving', label: 'Relieving factors and analgesia tried', patterns: ['better', 'eas(e|ier)', 'reliev', 'help(s|ed)? (it|the pain)', 'taken anything for', 'painkiller'] },
  severity: { id: 'severity', label: 'Severity score', patterns: ['scale', 'out of (10|ten)', 'how (bad|severe|strong)', 'severity', 'worst pain'] },
  pmh: { id: 'pmh', label: 'Past medical history', patterns: ['medical (history|problems|conditions)', 'past (medical )?history', 'any (other |long.term )?(conditions|illnesses|health problems)', 'see (your|a) (gp|doctor) for', 'diabet', 'blood pressure'] },
  surgical: { id: 'surgical', label: 'Surgical history', patterns: ['operations?', 'surger', 'been in hospital', 'procedures?'] },
  medications: { id: 'medications', label: 'Medication history', patterns: ['medic', 'tablets?', 'pills?', 'take anything (regularly|for)', 'prescri', 'inhaler', 'over the counter'] },
  allergies: { id: 'allergies', label: 'Allergies', patterns: ['allerg', 'react(ion)? to (any )?(medicine|drug|antibiotic)'] },
  family: { id: 'family', label: 'Family history', patterns: ['family', 'run in', 'parents?|mum|dad|mother|father|brother|sister|sibling'] },
  smoking: { id: 'smoking', label: 'Smoking history', patterns: ['smok', 'cigarette', 'vape', 'tobacco'] },
  alcohol: { id: 'alcohol', label: 'Alcohol and recreational drugs', patterns: ['alcohol', 'drink', 'recreational', 'drugs? (do you|have you)', 'units'] },
  social: { id: 'social', label: 'Occupation and home situation', patterns: ['work', 'job', 'for a living', 'live (with|alone)', 'at home', 'who.s at home'] },
  ideas: { id: 'ideas', label: 'Explored patient ideas', patterns: ['what do you think (it|is|might|could)', 'any ideas', 'thoughts (on|about) what'] },
  concerns: { id: 'concerns', label: 'Explored patient concerns', patterns: ['worr', 'concern', 'scared', 'frighten', 'anxious'] },
  expectations: { id: 'expectations', label: 'Explored patient expectations', patterns: ['expect', 'hoping (for|to)', 'what would you like', 'how can we help'] },
  summary: { id: 'summary', label: 'Summarised back to the patient', patterns: ['(just )?to summari[sz]e', 'let me (just )?recap', 'so (just )?to check', 'have i got that right'] },
} satisfies Record<string, RubricItem>;
