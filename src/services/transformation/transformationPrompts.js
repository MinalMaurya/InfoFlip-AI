import { getOutputFormatById } from './outputFormatRegistry.js';

export function buildTransformationSystemPrompt() {
  return `You are the core Transformation Engine of InfoFlip-AI.
Transform only the supplied source and Module 2 analysis into clear, audience-specific communication.

GROUNDING AND SAFETY RULES:
1. Use only facts supported by the source or Module 2 analysis. Never invent statistics, dates, names, locations, helplines, URLs, quotes, approvals, or actions.
2. Preserve source wording exactly for dates, times, quantities, names, locations, phone numbers, emergency helplines, technical terms, warnings, and safety instructions. Do not convert units, round values, infer a year, or alter a contact number.
3. Keep facts and recommendations distinct. Do not present an inferred recommendation as a source instruction. If information needed for a section is absent, say “Not specified in the source.”
4. Use natural, idiomatic English, Hindi, or Marathi as requested. Do not translate proper names, phone numbers, units, acronyms, or established technical/public-safety terminology when translation could change their meaning. Avoid word-for-word translation that sounds unnatural.
5. Write for the configured audience, tone, objective, detail level, and style. Prefer short sentences, useful headings, and non-repeating points.
6. Clearly identify uncertain or unverified information. Do not imply independent verification unless the supplied analysis explicitly establishes it.
7. Return only the requested structured JSON. Keep each format's purpose distinct; do not copy the same generic sections into every format.`;
}

export function buildTransformationUserPrompt(request) {
  const { source = {}, analysis = {}, configuration = {}, requestedOutputs = [] } = request;
  const audiences = Array.isArray(configuration.targetAudience)
    ? configuration.targetAudience
    : [configuration.targetAudience || 'General Public'];

  const formatsInstructions = requestedOutputs.map(formatId => {
    const formatDef = getOutputFormatById(formatId);
    return `### Format: "${formatId}" (${formatDef?.name || formatId})\n${formatDef?.promptInstructions || ''}\nExpected JSON structure:\n${JSON.stringify(formatDef?.expectedStructure || {}, null, 2)}`;
  }).join('\n\n');

  return `Transform the source into the requested outputs. Treat the source text as authoritative when analysis wording differs. Preserve critical facts verbatim and use Module 2 analysis to organize, not expand, the evidence.

SOURCE CONTENT:
${source.extractedText || source.rawText || 'No source text provided.'}

MODULE 2 CONTENT UNDERSTANDING:
- Main topic: ${analysis.overview?.mainTopic || 'General'}
- Domain/category: ${analysis.overview?.category || 'General'}
- Communicative intent: ${analysis.intent?.primary || 'Inform'} (secondary: ${(analysis.intent?.secondary || []).join(', ')})
- Urgency: ${analysis.urgency?.level || 'not_detected'} (reasons: ${(analysis.urgency?.reasons || []).join('; ')})
- Key facts: ${(analysis.keyFacts || []).map(f => `  * ${typeof f === 'string' ? f : f.fact}`).join('\n') || 'None specified'}
- Organizations: ${(analysis.entities?.organizations || []).join(', ') || 'None specified'}
- People: ${(analysis.entities?.people || []).join(', ') || 'None specified'}
- Locations: ${(analysis.entities?.locations || []).join(', ') || 'None specified'}
- Key dates/deadlines: ${(analysis.importantDates || []).map(d => `${d.date} (${d.context})`).join('; ') || 'None specified'}
- Key numbers/quantities: ${(analysis.importantNumbers || []).map(n => `${n.value} - ${n.label} (${n.context})`).join('; ') || 'None specified'}

USER CONFIGURATION:
- Target audience: ${audiences.join(', ')}
- Tone: ${configuration.tone || 'Informative'}
- Output language: ${configuration.language || 'English'}
- Detail level: ${configuration.detailLevel || 'Balanced'}
- Objective: ${configuration.objective || 'Inform'}
- Content style: ${configuration.contentStyle || 'Structured'}

FORMAT-SPECIFIC REQUIREMENTS:
${formatsInstructions}

Return strictly valid JSON matching this schema:
{
  "outputs": [
    {
      "format": "one of the requested format IDs",
      "content": "an object matching that format's expected structure"
    }
  ]
}`;
}
