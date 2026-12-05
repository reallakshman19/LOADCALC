// The exact bytes of the model file last loaded (next-5 step 2).
//
// The dataset keeps the source hash but not the source bytes, and a project
// file must hold the model exactly as it was read so its hash can be checked
// on Open. Only the latest load is kept, in memory; a page reload forgets it
// (the model is then loaded again, which remembers it again).

let latest = null;

/** Called by the dataset controller after a model loads. */
export function rememberDatasetSource(dataset, sourceBytes) {
  if (!dataset?.datasetId || !(sourceBytes instanceof Uint8Array) || !sourceBytes.length) {
    latest = null;
    return;
  }
  latest = Object.freeze({
    datasetId: dataset.datasetId,
    sourceName: String(dataset.sourceName || dataset.sourceSnapshot?.sourceName || ''),
    sourceSha256: String(dataset.sourceSha256 || ''),
    bytes: sourceBytes.slice(),
  });
}

/** The remembered source for this dataset, or null when it was not kept. */
export function datasetSourceFor(dataset) {
  if (!latest || !dataset?.datasetId || latest.datasetId !== dataset.datasetId) return null;
  return { ...latest, bytes: latest.bytes.slice() };
}

/** For tests. */
export function forgetDatasetSource() {
  latest = null;
}
