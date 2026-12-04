// The app's bundled masters, by key, for a project file (next-5 step 2).
// A project file names a bundled master by its source hash and the hash of
// its accepted (normalised) rows; on Open those rows are rebuilt from the
// app's own copy and must give the same hash.
import {
  BUNDLED_MAT_MAP_MASTER,
  BUNDLED_WEIGHT_MASTER,
  PIPING_CLASS_MASTER_DESCRIPTOR,
} from '../../master-data/bundled-master-data.js';

const BUNDLED = Object.freeze({
  pipingClass: { words: 'piping class', ...PIPING_CLASS_MASTER_DESCRIPTOR },
  weight: { words: 'weight', ...BUNDLED_WEIGHT_MASTER },
  materialMap: { words: 'material map', ...BUNDLED_MAT_MAP_MASTER },
});

export function bundledMasterFor(key) {
  const bundled = BUNDLED[key];
  if (!bundled) throw new RangeError(`No bundled master for ${key}.`);
  return bundled;
}

/** The bundled master's source rows. The piping class (2.4 MB) is fetched. */
export async function bundledMasterRawRows(key, { fetchFn = globalThis.fetch, baseUrl = '/' } = {}) {
  const bundled = bundledMasterFor(key);
  if (bundled.rawRows) return bundled.rawRows;
  const root = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const response = await fetchFn(`${root}${bundled.publicPath}`);
  if (!response?.ok) throw new Error(`The bundled ${bundled.words} master could not be read (${response?.status ?? 'no response'}).`);
  const rows = await response.json();
  if (!Array.isArray(rows) || !rows.length) throw new Error(`The bundled ${bundled.words} master is empty.`);
  return rows;
}
