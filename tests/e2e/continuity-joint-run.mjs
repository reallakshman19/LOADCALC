// One 1885S Run with the continuity joins ON, for the joint equivalence test.
//   node tests/e2e/continuity-joint-run.mjs original   the sample as it is
//   node tests/e2e/continuity-joint-run.mjs merged     6" S8811951 B2 and B7 as one branch
// Prints @@RESULT@@ and the support reactions per case.
import { setContinuityRunJoins } from '../../src/workspace/routes/continuity-run-joins.js';
import { runHeadless1885S } from './headless-1885s-run.mjs';

const B2 = '/ASIM-1885-6"-S8811951-91261M7-HC-01/B2';
const B7 = '/ASIM-1885-6"-S8811951-91261M7-HC-01/B7';

// B7 continues B2 at B2's tail: put B7's parts at the end of B2 and drop B7.
function mergeB2AndB7(raw) {
  const b2 = raw.find((branch) => branch.attributes?.NAME === B2);
  const b7 = raw.find((branch) => branch.attributes?.NAME === B7);
  if (!b2 || !b7) throw new Error('B2 or B7 not found in Sjson.json');
  b2.children = [...b2.children, ...b7.children];
  b2.attributes.TPOS = b7.attributes.TPOS;
  b2.attributes.TREF = b7.attributes.TREF;
  return raw.filter((branch) => branch !== b7);
}

setContinuityRunJoins(true);
const merged = process.argv[2] === 'merged';
const result = await runHeadless1885S({ transformModel: merged ? mergeB2AndB7 : null });
const cases = Object.fromEntries(result.distribution.loadCases.map((loadCase) => [
  loadCase.loadCaseId,
  Object.fromEntries(loadCase.supportResults.map((row) => [row.supportSiteId, row.verticalForceN])),
]));
process.stdout.write(`\n@@RESULT@@${JSON.stringify({
  sealedRoutes: result.routePartitionModel.routes.length,
  continuity: result.runtime.supportExecution.continuity,
  cases,
})}\n`);
