import { auditSourcePreservation } from '../services/transformation/transformationService.js';
import { buildTransformationSystemPrompt } from '../services/transformation/transformationPrompts.js';

const source = {
  extractedText: 'Issued 12 June 2026. Flood warning for Riverdale. Emergency helpline: 112. Residents must move to the marked shelters.'
};
const request = {
  source,
  analysis: {
    importantDates: [{ date: '12 June 2026', context: 'Issue date' }],
    importantNumbers: [{ value: '112', label: 'Helpline' }],
    entities: { locations: ['Riverdale'] }
  }
};

const content = { text: 'Flood warning for Riverdale. Issued 12 June 2026. Emergency helpline: 112.' };
const complete = auditSourcePreservation(content, request);
if (complete.status !== 'complete' || complete.checkedCount !== 3) {
  throw new Error(`Expected all three critical anchors to be preserved; got ${JSON.stringify(complete)}`);
}

const incomplete = auditSourcePreservation({ text: 'Flood warning for Riverdale.' }, request);
if (incomplete.status !== 'review-required' || incomplete.missing.length !== 2) {
  throw new Error(`Expected omitted date and helpline to be reported; got ${JSON.stringify(incomplete)}`);
}

const prompt = buildTransformationSystemPrompt();
for (const required of ['helplines', 'natural, idiomatic', 'Never invent', 'distinct']) {
  if (!prompt.toLowerCase().includes(required.toLowerCase())) {
    throw new Error(`Transformation prompt is missing requirement: ${required}`);
  }
}
console.log('Module 3 content transformation preservation tests passed.');
