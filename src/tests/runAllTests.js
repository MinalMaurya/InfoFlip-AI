import { spawnSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

console.log('====================================================');
console.log('🚀 INFOFLIP-AI FULL TEST SUITE (MODULES 1–6 & GEMINI)');
console.log('====================================================');

const suites = [
  ['Module 1', 'module1.test.js'],
  ['Module 2', 'module2.test.js'],
  ['Module 3', 'module3.test.js'],
  ['Module 3 content preservation', 'module3ContentTransformation.test.js'],
  ['Module 4', 'module4.test.js'],
  ['Module 5', 'module5.test.js'],
  ['Module 6', 'module6.test.js'],
  ['Gemini integration', 'geminiIntegration.test.js']
];

for (const [label, filename] of suites) {
  const result = spawnSync('node', [path.join(__dirname, filename)], { stdio: 'inherit' });
  if (result.status !== 0) {
    console.error(`\n❌ ${label} test suite failed!`);
    process.exit(result.status || 1);
  }
}

console.log('====================================================');
console.log('🎉 ALL TEST SUITES PASSED');
console.log('====================================================\n');
