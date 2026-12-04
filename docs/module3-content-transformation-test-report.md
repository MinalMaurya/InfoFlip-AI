# Module 3 — Content Transformation test report

## Scope

The Module 3 branch changes strengthen transformation guidance for all seven formats and add a source-preservation audit to both normal generation and single-output regeneration.

## Automated checks

`npm test` (the repository's `src/tests/runAllTests.js` runner) now includes `module3ContentTransformation.test.js`. The focused test checks that analyzed dates, numbers/helplines, and locations are reported as preserved when found verbatim and as missing when omitted. It also checks that the shared generation prompt requires source grounding, natural multilingual phrasing, and format distinction.

## Safety and fallback behavior

- Source values are audited, not silently rewritten; omissions are marked `review-required` in output metadata.
- Existing provider metadata remains intact. `generationMode` explicitly identifies `deterministic-fallback` versus `ai-generated`.
- Generation instructions prohibit invented values, preserve safety language and technical terminology, and require natural English, Hindi, and Marathi.

## Manual review still required

The automated checks do not certify translation quality. Before release, review the same representative source in English, Hindi, and Marathi for all seven formats, especially emergency instructions, technical terms, proper names, and phone numbers. This report does not claim that a live Gemini or human translation review was performed.
