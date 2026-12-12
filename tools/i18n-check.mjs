import fs from 'node:fs';
import path from 'node:path';

const I18N_DIR = path.resolve(process.cwd(), 'src/i18n');
const EN_PATH = path.join(I18N_DIR, 'en.json');
const HI_PATH = path.join(I18N_DIR, 'hi.json');

/**
 * Recursively flatten nested JSON object keys to dot-separated paths.
 */
function flattenKeys(obj, prefix = '') {
  const result = new Map();
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      const nested = flattenKeys(value, fullKey);
      for (const [nk, nv] of nested.entries()) {
        result.set(nk, nv);
      }
    } else {
      result.set(fullKey, value);
    }
  }
  return result;
}

/**
 * Extract {{placeholder}} names from an i18n string.
 */
function extractPlaceholders(text) {
  if (typeof text !== 'string') return [];
  const matches = text.match(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g) ?? [];
  return matches.map((m) => m.replace(/\{\{|\}\}/g, '').trim()).sort();
}

function readJson(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(raw);
}

function main() {
  if (!fs.existsSync(EN_PATH) || !fs.existsSync(HI_PATH)) {
    console.error('Error: Missing src/i18n/en.json or src/i18n/hi.json');
    process.exit(1);
  }

  const enMap = flattenKeys(readJson(EN_PATH));
  const hiMap = flattenKeys(readJson(HI_PATH));

  const missingInHi = [];
  const missingInEn = [];
  const emptyValues = [];
  const placeholderMismatches = [];

  for (const [key, enVal] of enMap.entries()) {
    if (!hiMap.has(key)) {
      missingInHi.push(key);
      continue;
    }
    const hiVal = hiMap.get(key);
    if (typeof enVal !== 'string' || enVal.trim() === '') {
      emptyValues.push(`en:${key}`);
    }
    if (typeof hiVal !== 'string' || hiVal.trim() === '') {
      emptyValues.push(`hi:${key}`);
    }
    const enVars = extractPlaceholders(enVal);
    const hiVars = extractPlaceholders(hiVal);
    if (JSON.stringify(enVars) !== JSON.stringify(hiVars)) {
      placeholderMismatches.push(`${key} (en: [${enVars.join(', ')}], hi: [${hiVars.join(', ')}])`);
    }
  }

  for (const key of hiMap.keys()) {
    if (!enMap.has(key)) {
      missingInEn.push(key);
    }
  }

  let hasError = false;

  if (missingInHi.length > 0) {
    hasError = true;
    console.error('Missing keys in hi.json:\n  - ' + missingInHi.join('\n  - '));
  }
  if (missingInEn.length > 0) {
    hasError = true;
    console.error('Missing keys in en.json:\n  - ' + missingInEn.join('\n  - '));
  }
  if (emptyValues.length > 0) {
    hasError = true;
    console.error('Empty or non-string i18n values:\n  - ' + emptyValues.join('\n  - '));
  }
  if (placeholderMismatches.length > 0) {
    hasError = true;
    console.error(
      'Interpolation placeholder mismatches:\n  - ' + placeholderMismatches.join('\n  - ')
    );
  }

  if (hasError) {
    process.exit(1);
  }

  console.log(`i18n check passed: ${enMap.size} keys verified across en.json and hi.json.`);
}

main();
