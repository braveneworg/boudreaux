/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/** A single node in a MongoDB explain plan tree. */
interface PlanStage {
  stage: string;
  indexName?: string;
  keyPattern?: Record<string, number>;
}

/** Minimal shape of the `explain` command's queryPlanner output we read. */
export interface ExplainResult {
  queryPlanner?: {
    winningPlan?: unknown;
    rejectedPlans?: unknown[];
  };
}

/**
 * Walk a plan tree and collect every node that has a `stage`. Recurses through
 * all object values so it is robust to classic and slot-based-execution (SBE)
 * explain shapes and to nesting under inputStage/inputStages/queryPlan/shards.
 */
export const collectStages = (node: unknown): PlanStage[] => {
  const out: PlanStage[] = [];
  const visit = (n: unknown): void => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) {
      n.forEach(visit);
      return;
    }
    // Safe: a non-null object that is no array; each value is checked before use.
    const record = n as Record<string, unknown>;
    if (typeof record.stage === 'string') {
      out.push({
        stage: record.stage,
        indexName: typeof record.indexName === 'string' ? record.indexName : undefined,
        keyPattern:
          record.keyPattern && typeof record.keyPattern === 'object'
            ? // Safe: MongoDB writes an index's key pattern as field names with a direction.
              (record.keyPattern as Record<string, number>)
            : undefined,
      });
    }
    Object.values(record).forEach(visit);
  };
  visit(node);
  return out;
};

/** The verdict for one analyzed query. */
export interface PlanVerdict {
  /** An IXSCAN keyed on an acceptable leading field is in the plan set. */
  usesAcceptableIndex: boolean;
  /** The winning plan reads via a full collection scan. */
  winningIsCollscan: boolean;
  /** The winning plan has a blocking in-memory SORT stage. */
  winningHasBlockingSort: boolean;
  /** Index names of every considered IXSCAN (winning + rejected). */
  consideredIndexes: string[];
  /** keyPattern of every considered IXSCAN (winning + rejected). */
  consideredKeyPatterns: Record<string, number>[];
}

/**
 * Decide whether an explain result proves the query is index-served.
 * `acceptableLeadingFields` are the index leading fields that satisfy the query
 * (e.g. an existing `releasedOn` index that already provides the sort).
 */
export const analyzePlan = (
  explain: ExplainResult,
  acceptableLeadingFields: string[]
): PlanVerdict => {
  const winningStages = collectStages(explain.queryPlanner?.winningPlan);
  const rejectedStages = (explain.queryPlanner?.rejectedPlans ?? []).flatMap(collectStages);
  const allStages = [...winningStages, ...rejectedStages];

  const leadingField = (keyPattern?: Record<string, number>): string | undefined =>
    keyPattern ? Object.keys(keyPattern)[0] : undefined;

  const ixscans = allStages.filter((s) => s.stage === 'IXSCAN');
  const usesAcceptableIndex = ixscans.some((s) =>
    acceptableLeadingFields.includes(leadingField(s.keyPattern) ?? '')
  );

  return {
    usesAcceptableIndex,
    winningIsCollscan: winningStages.some((s) => s.stage === 'COLLSCAN'),
    winningHasBlockingSort: winningStages.some((s) => s.stage === 'SORT'),
    consideredIndexes: [
      ...new Set(ixscans.map((s) => s.indexName).filter((n): n is string => Boolean(n))),
    ],
    consideredKeyPatterns: ixscans
      .map((s) => s.keyPattern)
      .filter((kp): kp is Record<string, number> => Boolean(kp)),
  };
};

/**
 * True when at least one considered index's keyPattern begins with exactly the
 * given field sequence, in order. Proves the SPECIFIC covering index — not just
 * something that shares the leading field — is applicable to the query shape.
 */
export const matchesKeyPrefix = (
  keyPatterns: Record<string, number>[],
  requiredPrefix: string[]
): boolean =>
  keyPatterns.some((keyPattern) => {
    const keys = Object.keys(keyPattern);
    return requiredPrefix.every((field, index) => keys.at(index) === field);
  });

/** The PASS/SKIP/FAIL outcome of analyzing one target query. */
export interface TargetResult {
  status: 'PASS' | 'FAIL' | 'SKIP';
  note: string;
  /** True only when the target is a hard FAIL (counts toward the exit code). */
  failed: boolean;
}

/** Build the human-readable note for a PASS verdict. */
const passNote = (verdict: PlanVerdict): string => {
  const scaleSuffix = verdict.winningIsCollscan
    ? ' (collscan wins at this data size; index applies at scale)'
    : '';
  const sortSuffix = verdict.winningHasBlockingSort ? ' [blocking SORT]' : '';
  return `index: ${verdict.consideredIndexes.join(', ') || 'n/a'}${scaleSuffix}${sortSuffix}`;
};

/**
 * Turn an explain verdict into a PASS/SKIP/FAIL result. Pure (no IO) so it is
 * unit-tested directly. A target with `requiredKeyPrefix` must additionally have
 * the specific compound index considered — a shared leading field is not enough.
 */
export const classifyPlan = ({
  verdict,
  docCount,
  indexNames,
  requiredKeyPrefix,
}: {
  verdict: PlanVerdict;
  docCount: number;
  indexNames: string[];
  requiredKeyPrefix?: string[];
}): TargetResult => {
  const prefixConsidered =
    !requiredKeyPrefix || matchesKeyPrefix(verdict.consideredKeyPatterns, requiredKeyPrefix);

  if (verdict.usesAcceptableIndex && prefixConsidered) {
    return { status: 'PASS', note: passNote(verdict), failed: false };
  }
  if (docCount === 0) {
    return {
      status: 'SKIP',
      note: 'collection empty — cannot plan; seed data to verify applicability',
      failed: false,
    };
  }
  if (verdict.usesAcceptableIndex && !prefixConsidered) {
    return {
      status: 'FAIL',
      note: `leading-field index present but no considered index covers [${(requiredKeyPrefix ?? []).join(', ')}] (${docCount} docs). indexes present: ${indexNames.join(', ')}`,
      failed: true,
    };
  }
  return {
    status: 'FAIL',
    note: `no applicable index scan considered (${docCount} docs). indexes present: ${indexNames.join(', ')}`,
    failed: true,
  };
};
