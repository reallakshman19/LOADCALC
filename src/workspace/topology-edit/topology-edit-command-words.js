// Plain words for what 3D Edit cannot do yet (next-5 step 4). Pure.
// The codes stay on the error object; the status line says what happened
// and what to do instead.
import { SUPPORT_GEOMETRY_POLICY_REQUIRED } from './professional/topology-edit-support-geometry-dependency.js';

/** Status text for a 3D Edit command that failed. */
export function topologyEditCommandFailureText(error) {
  if (error?.code === SUPPORT_GEOMETRY_POLICY_REQUIRED) {
    const count = new Set((error.dependencies || []).map((row) => row.supportId)).size || 1;
    return `Not moved: ${count} support${count === 1 ? ' sits' : 's sit'} on the pipe at this node. `
      + '3D Edit does not move pipe that carries a support yet. Pick a node whose pipes have no support, '
      + 'or change the model at its source and import it again.';
  }
  return `Command failed: ${error instanceof Error ? error.message : String(error)}`;
}

// The model's short type codes, as words.
const TYPE_WORDS = Object.freeze({
  ELBO: 'elbow', ELBOW: 'elbow', FLAN: 'flange', FLANGE: 'flange', GASK: 'gasket', GASKET: 'gasket',
  OLET: 'olet', REDU: 'reducer', REDUCER: 'reducer', INST: 'instrument', INSTRUMENT: 'instrument',
  VALV: 'valve', VALVE: 'valve', TEE: 'tee', PIPE: 'pipe', SUPPORT: 'support', NODE: 'node',
});
const typeWord = (type) => TYPE_WORDS[String(type || '').toUpperCase()] || String(type || 'this').toLowerCase();

/** Table rows with no editor: say which types can be edited. */
export function topologyEditReadOnlyRowText(elementType, editableTypes) {
  const names = [...editableTypes].map(typeWord);
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names.join('');
  return `${typeWord(elementType)} rows cannot be edited here yet; only ${list} rows can. Its identity, engineering values and source stay visible below.`
    .replace(/^./u, (c) => c.toUpperCase());
}
