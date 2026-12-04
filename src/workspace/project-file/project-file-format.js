// LOADCALC project file, loadcalc-project.v1 (next-5 step 2). Pure: no store
// is read or written here.
//
// One JSON file holds every input the owner decided, so a project can be
// reopened in another browser and the Run computed again. It holds no Run
// results: the Run is done again after Open and must seal the same input.
//
// Sections (each with its own integrity hash in `sectionHashes`):
//   model               the model file exactly as read (text, or base64) and its SHA-256
//   masters             the Line List as accepted values only (no source rows);
//                       the bundled masters by name and hash
//   projectData         the Project Data profile and where it came from
//   acceptedValues      the accepted proposals and overrides (enrichment sidecar)
//   continuityReview    Check Topology skips and restores, with reasons, and the gap limit
//   inputCheckSettings  the methods, load cases and qualification profile chosen
//   accuracySettings    the Accuracy mappings and tolerance (not the reference file)
import { semanticHash } from '../../core/shared-piping-model/index.js';

export const PROJECT_FILE_KIND = 'loadcalc-project';
export const PROJECT_FILE_SCHEMA = 'loadcalc-project.v1';
export const PROJECT_FILE_VERSION = 1;
export const PROJECT_FILE_SECTIONS = Object.freeze([
  'model', 'masters', 'projectData', 'acceptedValues', 'continuityReview', 'inputCheckSettings', 'accuracySettings',
]);
export const MASTER_KEYS_IN_FILE = Object.freeze(['lineList', 'pipingClass', 'weight', 'materialMap']);

const SECTION_WORDS = Object.freeze({
  model: 'Model file',
  masters: 'Masters',
  projectData: 'Project Data',
  acceptedValues: 'Accepted values (proposals and overrides)',
  continuityReview: 'Check Topology skips',
  inputCheckSettings: 'Input Check settings',
  accuracySettings: 'Accuracy settings',
});

/** Builds the file object from collected sections. */
export function buildProjectFile(sections, { savedAt }) {
  PROJECT_FILE_SECTIONS.forEach((name) => {
    if (!Object.hasOwn(sections, name)) throw new TypeError(`Project file section ${name} is missing.`);
  });
  // As JSON will hold it (no undefined, no frozen objects), so Open hashes the same.
  const ordered = Object.fromEntries(PROJECT_FILE_SECTIONS.map((name) => [name, JSON.parse(JSON.stringify(sections[name] ?? null))]));
  return {
    kind: PROJECT_FILE_KIND,
    schema: PROJECT_FILE_SCHEMA,
    version: PROJECT_FILE_VERSION,
    savedAt,
    note: 'LOADCALC project file. Run results are not saved: press Run after Open. A client Line List is saved as its accepted values only.',
    sections: ordered,
    sectionHashes: Object.fromEntries(PROJECT_FILE_SECTIONS.map((name) => [name, semanticHash(ordered[name])])),
  };
}

/** The file as text: pretty JSON with LF line ends. */
export function projectFileText(file) {
  return `${JSON.stringify(file, null, 2)}\n`;
}

/**
 * Reads and checks a project file's text. Returns { file, problems }; any
 * problem means the file must not be opened.
 */
export function readProjectFile(text) {
  let file;
  try {
    file = JSON.parse(String(text ?? ''));
  } catch {
    return { file: null, problems: ['This is not a LOADCALC project file (it is not JSON).'] };
  }
  if (!file || typeof file !== 'object' || file.kind !== PROJECT_FILE_KIND) {
    return { file: null, problems: ['This is not a LOADCALC project file.'] };
  }
  if (!Number.isInteger(file.version) || file.version > PROJECT_FILE_VERSION) {
    return { file: null, problems: [`This project file is from a newer version of LOADCALC (file version ${file.version ?? 'unknown'}; this app reads version ${PROJECT_FILE_VERSION}). Open it in the newer version.`] };
  }
  if (file.schema !== PROJECT_FILE_SCHEMA) {
    return { file: null, problems: [`Project file format ${file.schema ?? 'unknown'} is not supported (this app reads ${PROJECT_FILE_SCHEMA}).`] };
  }
  const problems = [];
  const sections = file.sections && typeof file.sections === 'object' ? file.sections : {};
  const hashes = file.sectionHashes && typeof file.sectionHashes === 'object' ? file.sectionHashes : {};
  PROJECT_FILE_SECTIONS.forEach((name) => {
    if (!Object.hasOwn(sections, name)) {
      problems.push(`${SECTION_WORDS[name]}: missing from the file.`);
    } else if (semanticHash(sections[name]) !== hashes[name]) {
      problems.push(`${SECTION_WORDS[name]}: changed after it was saved (its check hash does not match).`);
    }
  });
  return { file: problems.length ? null : file, problems };
}

/** The model bytes as the file stores them: UTF-8 text when exact, else base64. */
export function encodeModelBytes(bytes) {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (bytesEqual(new TextEncoder().encode(text), bytes)) return { encoding: 'utf-8', content: text };
  } catch {
    // not UTF-8: fall through to base64
  }
  return { encoding: 'base64', content: bytesToBase64(bytes) };
}

export function decodeModelBytes(model) {
  if (model?.encoding === 'utf-8' && typeof model.content === 'string') return new TextEncoder().encode(model.content);
  if (model?.encoding === 'base64' && typeof model.content === 'string') return base64ToBytes(model.content);
  throw new TypeError('The model in this project file has an unknown encoding.');
}

export async function sha256Hex(bytes) {
  if (!globalThis.crypto?.subtle) throw new Error('SHA-256 is unavailable in this browser; a project file cannot be checked.');
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, '0')).join('');
}

/** Rows a person can read: what each section holds. For the Save panel and the owner. */
export function describeProjectFile(file) {
  const s = file.sections;
  const masterLine = (key, words) => {
    const master = s.masters[key];
    if (!master) return `${words}: none loaded`;
    if (master.kind === 'BUNDLED') return `${words}: the app's bundled ${master.fileName} (checked by hash on Open)`;
    return `${words}: ${master.normalizedRows.length} accepted rows from ${master.fileName || 'a file'} (source rows not saved)`;
  };
  const review = s.continuityReview;
  const skips = review.receipts.filter((receipt) => receipt.action === 'SKIP').length;
  const restores = review.receipts.length - skips;
  const accuracy = s.accuracySettings;
  return [
    { section: SECTION_WORDS.model, holds: `${s.model.sourceName}, ${s.model.byteLength.toLocaleString('en-US')} bytes, SHA-256 ${s.model.sha256.slice(0, 12)}…` },
    { section: SECTION_WORDS.masters, holds: [
      masterLine('lineList', 'Line List'),
      masterLine('pipingClass', 'Piping class'),
      masterLine('weight', 'Weights'),
      masterLine('materialMap', 'Material map'),
    ].join('; ') },
    { section: SECTION_WORDS.projectData, holds: `profile revision ${s.projectData.profile?.revision ?? '—'}, from ${s.projectData.origin?.kind ?? 'unknown'}` },
    { section: SECTION_WORDS.acceptedValues, holds: s.acceptedValues ? `${s.acceptedValues.records.length} accepted records` : 'none' },
    { section: SECTION_WORDS.continuityReview, holds: `${skips} skips and ${restores} restores, with reasons; gap limit ${review.gapAutofixToleranceMm} mm` },
    { section: SECTION_WORDS.inputCheckSettings, holds: `methods ${s.inputCheckSettings.requestedMethods.join(', ') || '—'}; qualification profile ${s.inputCheckSettings.qualificationProfileId ?? 'none'}` },
    { section: SECTION_WORDS.accuracySettings, holds: `tolerance ${accuracy.tolerancePct} %, ${Object.keys(accuracy.supportMapping || {}).length} support mappings (the reference file is not saved)` },
  ];
}

export function projectFileName(modelSourceName, savedAt) {
  const base = String(modelSourceName || 'model').replace(/\.[^.]+$/u, '').replace(/[^A-Za-z0-9._-]+/gu, '-') || 'model';
  return `${base}-${String(savedAt).slice(0, 10)}.loadcalc.json`;
}

function bytesEqual(left, right) {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) if (left[index] !== right[index]) return false;
  return true;
}

function bytesToBase64(bytes) {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
}

function base64ToBytes(text) {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}
