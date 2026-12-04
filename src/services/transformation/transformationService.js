/**
 * InfoFlip-AI Transformation Service
 *
 * Primary service entry point: transformContent(request, options)
 * Orchestrates multi-output synthesis, validation, partial failure handling,
 * and individual regeneration.
 */

import { getActiveAIProvider } from '../ai/providerRegistry.js';
import {
  createTransformationRequest,
  createTransformationResult,
  createOutputItem,
  OUTPUT_STATUSES
} from '../../types/transformation.js';
import { validateOutput } from './transformationValidator.js';
import { getOutputFormatById } from './outputFormatRegistry.js';

/**
 * Audits whether source-critical values survive transformation without alteration.
 * It reports omissions instead of silently rewriting generated text, so both AI
 * and deterministic fallback output remain inspectable and source-grounded.
 */
export function auditSourcePreservation(content, request) {
  const source = request?.source || request?.sourceContent || {};
  const analysis = request?.analysis || {};
  const sourceText = source.extractedText || source.rawText || '';
  const anchors = new Map();
  const add = (type, value) => {
    const normalized = String(value ?? '').trim();
    if (normalized && normalized.length > 1) anchors.set(`${type}:${normalized}`, { type, value: normalized });
  };

  for (const date of analysis.importantDates || []) add('date', typeof date === 'string' ? date : date.date);
  for (const number of analysis.importantNumbers || []) add('number', typeof number === 'string' ? number : number.value);
  for (const type of ['people', 'organizations', 'locations']) {
    for (const entity of analysis.entities?.[type] || []) add(type.slice(0, -1), entity);
  }

  // Capture helplines/phone contacts only when introduced by an explicit contact label.
  const contactPattern = /(?:helpline|hotline|emergency(?:\s+(?:number|line|contact))?|control\s+room)[^\d\n]{0,30}([+]?\d[\d\s().-]{1,22}\d)/gi;
  for (const match of sourceText.matchAll(contactPattern)) {
    const contact = match[1].trim().replace(/[\s().-]+$/g, '');
    if (contact.replace(/\D/g, '').length >= 3) add('emergency-contact', contact);
  }

  const rendered = typeof content === 'string' ? content : JSON.stringify(content ?? {});
  const preserved = [];
  const missing = [];
  for (const anchor of anchors.values()) {
    (rendered.includes(anchor.value) ? preserved : missing).push(anchor);
  }

  return {
    status: missing.length === 0 ? 'complete' : 'review-required',
    checkedCount: anchors.size,
    preserved,
    missing,
    note: missing.length ? 'Some source-critical values were not found verbatim in this output; review against the source before distribution.' : 'All checked source-critical values appear verbatim in this output.'
  };
}

/**
 * Validates a transformation request before dispatch.
 * @param {object} request
 * @returns {{ isValid: boolean, error?: string }}
 */
export function validateTransformationRequest(request) {
  if (!request) return { isValid: false, error: 'Transformation request is missing or null.' };

  const sourceText = request.source?.extractedText || request.source?.rawText || '';
  if (!sourceText || sourceText.trim().length < 15) {
    return { isValid: false, error: 'No source content available. Return to Input (Module 1).' };
  }
  if (!request.analysis || !request.analysis.analysisId) {
    return { isValid: false, error: 'Content understanding is required before transformation. Return to Understand (Module 2).' };
  }
  if (!Array.isArray(request.requestedOutputs) || request.requestedOutputs.length === 0) {
    return { isValid: false, error: 'Select at least one output format.' };
  }
  return { isValid: true };
}

/**
 * Main service entry point for transforming content.
 * @param {object} rawRequest
 * @param {object} options
 * @returns {Promise<object>}
 */
export async function transformContent(rawRequest, options = {}) {
  const onProgress = options.onProgress || (() => {});
  const delay = options.delayMs ?? 180;

  onProgress({ step: 1, stage: 'reading', title: 'Reading source and analysis data', detail: 'Loading normalized source text and Module 2 facts...' });
  if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));

  const validation = validateTransformationRequest(rawRequest);
  if (!validation.isValid) throw new Error(validation.error);
  const structuredRequest = createTransformationRequest(rawRequest);

  onProgress({ step: 2, stage: 'understanding', title: 'Applying content understanding', detail: `Integrating ${structuredRequest.analysis.keyFacts?.length || 0} facts, entities, and urgency signals...` });
  if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));

  onProgress({ step: 3, stage: 'preferences', title: 'Applying user preferences', detail: `Calibrating for ${structuredRequest.configuration.targetAudience?.join(', ')} in ${structuredRequest.configuration.language} (${structuredRequest.configuration.tone} tone)...` });
  if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));

  const formatsList = structuredRequest.requestedOutputs;
  const perFormatStatus = Object.fromEntries(formatsList.map(format => [format, 'pending']));
  onProgress({ step: 4, stage: 'generating', title: `Generating ${formatsList.length} outputs`, detail: `Synthesizing ${formatsList.map(format => getOutputFormatById(format)?.shortName || format).join(', ')}...`, perFormatStatus });

  const provider = getActiveAIProvider();
  let generatedItems = [];
  try {
    generatedItems = await provider.transform(structuredRequest, options);
  } catch (error) {
    console.error('AI transformation batch failed:', error);
    throw new Error(`We couldn't generate the requested outputs. ${error.message || 'Please try again.'}`);
  }

  onProgress({ step: 5, stage: 'validating', title: 'Validating results & source preservation', detail: 'Checking output structure and whether critical source values remain unchanged...' });
  if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));

  const validatedOutputs = [];
  for (const formatId of formatsList) {
    const item = generatedItems.find(output => output.format === formatId);
    if (!item) {
      validatedOutputs.push(createOutputItem({
        transformationId: structuredRequest.transformationId,
        format: formatId,
        status: OUTPUT_STATUSES.NEEDS_REGENERATION,
        content: null,
        metadata: { provider: provider.name, generatedAt: new Date().toISOString(), errorReason: 'Output missing from AI generation batch.' }
      }));
      continue;
    }

    const sourceIntegrity = auditSourcePreservation(item.content, structuredRequest);
    const itemWithAudit = {
      ...item,
      metadata: {
        ...item.metadata,
        sourceIntegrity,
        // Fallback status/reason remain explicit; this field makes the mode easy to surface in QA.
        generationMode: item.metadata?.isFallback ? 'deterministic-fallback' : 'ai-generated'
      }
    };
    const check = validateOutput(item.format, item.content);
    if (!check.isValid) {
      validatedOutputs.push({
        ...itemWithAudit,
        status: OUTPUT_STATUSES.NEEDS_REGENERATION,
        metadata: { ...itemWithAudit.metadata, errorReason: check.error || 'Output failed structural validation.' }
      });
    } else {
      validatedOutputs.push({ ...itemWithAudit, status: OUTPUT_STATUSES.GENERATED });
    }
  }

  onProgress({ step: 6, stage: 'complete', title: 'Transformation complete', detail: `${validatedOutputs.filter(output => output.status === OUTPUT_STATUSES.GENERATED).length} of ${formatsList.length} outputs generated successfully.` });
  return createTransformationResult({
    transformationId: structuredRequest.transformationId,
    sourceId: structuredRequest.source.sourceId,
    analysisId: structuredRequest.analysis.analysisId,
    configuration: structuredRequest.configuration,
    outputs: validatedOutputs,
    createdAt: structuredRequest.createdAt
  });
}

/** Regenerates one output format without re-running the entire batch. */
export async function regenerateSingleOutput(baseRequest, outputId, formatId, options = {}) {
  const singleRequest = { ...baseRequest, requestedOutputs: [formatId] };
  const provider = getActiveAIProvider();
  const results = await provider.transform(singleRequest, options);
  const regeneratedItem = results.find(item => item.format === formatId) || results[0];
  if (!regeneratedItem) throw new Error(`Failed to regenerate output for format ${formatId}.`);

  const check = validateOutput(formatId, regeneratedItem.content);
  const sourceIntegrity = auditSourcePreservation(regeneratedItem.content, singleRequest);
  return {
    ...regeneratedItem,
    outputId: outputId || regeneratedItem.outputId,
    status: check.isValid ? OUTPUT_STATUSES.GENERATED : OUTPUT_STATUSES.NEEDS_REGENERATION,
    metadata: {
      ...regeneratedItem.metadata,
      sourceIntegrity,
      generationMode: regeneratedItem.metadata?.isFallback ? 'deterministic-fallback' : 'ai-generated',
      generatedAt: new Date().toISOString(),
      errorReason: check.isValid ? null : check.error
    }
  };
}
