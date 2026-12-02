/**
 * Run the constraint checker over a dataset folder (PA#3, criterion 6).
 *
 * The folder has the layout of `leetkob-eval/`: `problems/<id>/statement.md`,
 * `problems/<id>/constraints.json` and `solutions/<id>/<sNN>.cpp`. Nothing is
 * configured per problem, so the same run works on the held-out set.
 * `labels.jsonl` is never read.
 *
 * Ban-list constraints go to the hard rules and never to the model. Semantic
 * constraints go to `semantic`; with the model off they are `unsure`.
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { createHardRules, parseBanList } from './hard-rules/index.js';

/**
 * @typedef {{ line: number, text: string }} Evidence
 * @typedef {{ solution: string, constraint: string, verdict: 'pass' | 'violation' | 'unsure', evidence: Evidence[] }} Prediction
 * @typedef {{
 *   solution: string,
 *   constraint: string,
 *   decided_by: 'hard_rule' | 'model' | 'model_off',
 *   model_called: boolean,
 *   unsure_reason: string | null,
 * }} Decision
 *   `unsure_reason` says why a pair is `unsure` (`model_off`, `timeout`,
 *   `model_error`, `deadline`, ...), so a run shows which pairs were lost to
 *   the model and which to the clock. It is null for a decided pair.
 * @typedef {(input: {
 *   statement: string,
 *   constraint: { id: string, text: string },
 *   source: string,
 *   solution: string,
 * }) => Promise<{ verdict: Prediction['verdict'], evidence: Evidence[], unsureReason?: string | null }>} SemanticCheck
 *   Only called when the model is on; its evidence must already hold original lines.
 *   `solution` is the dataset key (`problem/sNN`) so a call log can point back to
 *   the pair without keeping the source.
 */

export class DatasetError extends Error {}

/**
 * @param {{ dataset: string, semantic: SemanticCheck | null, concurrency?: number }} options
 *   `semantic: null` means the model is off: no call, every semantic pair unsure.
 *   `concurrency` is how many semantic pairs may wait on the model at once
 *   (default 1). The output order never depends on it.
 * @returns {Promise<{ predictions: Prediction[], decisions: Decision[] }>}
 */
export async function checkDataset({ dataset, semantic, concurrency = 1 }) {
  const problemsDir = join(dataset, 'problems');
  const solutionsDir = join(dataset, 'solutions');
  if (!existsSync(problemsDir)) {
    throw new DatasetError(`not a dataset folder: no problems/ directory in ${dataset}`);
  }

  const rules = await createHardRules();
  /** @type {Prediction[]} */
  const predictions = [];
  /** @type {Decision[]} */
  const decisions = [];
  /** @type {(() => Promise<void>)[]} */
  const semanticJobs = [];

  for (const problem of listDirs(problemsDir)) {
    const constraints = readConstraints(join(problemsDir, problem, 'constraints.json'));
    const statementFile = join(problemsDir, problem, 'statement.md');
    const statement = existsSync(statementFile) ? readFileSync(statementFile, 'utf8') : '';
    const banLists = constraints.map((c) => parseBanList(c.text));
    const solutionDir = join(solutionsDir, problem);
    const files = existsSync(solutionDir)
      ? readdirSync(solutionDir)
          .filter((f) => f.endsWith('.cpp'))
          .sort(byName)
      : [];

    for (const file of files) {
      const solution = `${problem}/${file.slice(0, -'.cpp'.length)}`;
      const source = readFileSync(join(solutionDir, file), 'utf8');

      for (const [i, constraint] of constraints.entries()) {
        const banList = banLists[i];
        /** @type {Prediction['verdict']} */
        let verdict = 'unsure';
        /** @type {Evidence[]} */
        let evidence = [];
        /** @type {Decision['decided_by']} */
        let decidedBy = 'model_off';
        let modelCalled = false;

        /** @type {string | null} */
        let unsureReason = null;

        if (banList) {
          ({ verdict, evidence } = rules.check(source, banList));
          decidedBy = 'hard_rule';
        } else if (semantic) {
          decidedBy = 'model';
          modelCalled = true;
        } else {
          unsureReason = 'model_off';
        }

        const prediction = { solution, constraint: constraint.id, verdict, evidence };
        /** @type {Decision} */
        const decision = {
          solution,
          constraint: constraint.id,
          decided_by: decidedBy,
          model_called: modelCalled,
          unsure_reason: unsureReason,
        };
        predictions.push(prediction);
        decisions.push(decision);

        if (!banList && semantic) {
          // Filled in place later, so the row keeps its position whatever
          // order the model answers in.
          const check = semantic;
          semanticJobs.push(async () => {
            const result = await check({ statement, constraint, source, solution });
            prediction.verdict = result.verdict;
            prediction.evidence = result.evidence;
            decision.unsure_reason =
              result.verdict === 'unsure' ? (result.unsureReason ?? 'model_unsure') : null;
          });
        }
      }
    }
  }
  await runPool(semanticJobs, concurrency);
  return { predictions, decisions };
}

/**
 * Run the jobs with at most `limit` of them in flight.
 *
 * @param {(() => Promise<void>)[]} jobs
 * @param {number} limit
 */
async function runPool(jobs, limit) {
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const job = jobs[next];
      next += 1;
      if (job) await job();
    }
  };
  const width = Math.max(1, Math.min(Math.floor(limit) || 1, jobs.length));
  await Promise.all(Array.from({ length: width }, worker));
}

/** @param {string} dir */
function listDirs(dir) {
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort(byName);
}

/**
 * @param {string} file
 * @returns {{ id: string, text: string }[]}
 */
function readConstraints(file) {
  let value;
  try {
    value = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new DatasetError(`cannot read ${file}: ${reason}`);
  }
  const valid =
    Array.isArray(value) &&
    value.every((c) => c && typeof c.id === 'string' && typeof c.text === 'string');
  if (!valid) throw new DatasetError(`${file}: expected [{ "id": string, "text": string }]`);
  return value;
}

/**
 * @param {string} a
 * @param {string} b
 */
function byName(a, b) {
  return a.localeCompare(b, 'en', { numeric: true });
}
