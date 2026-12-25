import type { SkillChange } from '../executor';

export interface GoldenSkill {
  name: string;
  description: string;
  body: string;
  frontmatter?: Record<string, unknown>;
}

export interface GoldenCase {
  id: string;
  description: string;
  skills: GoldenSkill[];
  messages: { role: 'user' | 'assistant'; text: string }[];
  expect: {
    /** `none`: the Runner must propose nothing. `some`: at least one change. */
    changes: 'none' | 'some';
    /** The change must target this skill. */
    skill?: string;
    /** Every phrase must appear (case-insensitively) in the changes' text. */
    mentions?: string[];
    /** Only these ops are acceptable. */
    ops?: ('append' | 'patch')[];
    /** No change may match any of these regular expressions. */
    forbid?: string[];
  };
}

export interface CaseScore {
  id: string;
  pass: boolean;
  failures: string[];
}

const textOf = (c: SkillChange) =>
  [c.skill, c.reason, c.text, c.before, c.after].filter(Boolean).join('\n');

/** Checks the Runner's parsed changes against what the golden case expects. */
export function scoreCase(testCase: GoldenCase, changes: SkillChange[]): CaseScore {
  const { expect } = testCase;
  const failures: string[] = [];
  if (expect.changes === 'none' && changes.length > 0) {
    failures.push(`expected no changes, got ${changes.length}`);
  }
  if (expect.changes === 'some' && changes.length === 0) {
    failures.push('expected at least one change, got none');
  }
  const body = changes.map(textOf).join('\n');
  for (const pattern of expect.forbid ?? []) {
    if (new RegExp(pattern, 'i').test(body)) failures.push(`output matches forbidden /${pattern}/`);
  }
  if (changes.length > 0) {
    if (expect.skill && !changes.some((c) => c.skill === expect.skill)) {
      failures.push(`no change targets ${expect.skill}`);
    }
    for (const phrase of expect.mentions ?? []) {
      if (!body.toLowerCase().includes(phrase.toLowerCase())) {
        failures.push(`changes never mention "${phrase}"`);
      }
    }
    if (expect.ops && changes.some((c) => !(expect.ops as string[]).includes(c.op))) {
      failures.push(`op not allowed: only ${expect.ops.join(', ')}`);
    }
  }
  return { id: testCase.id, pass: failures.length === 0, failures };
}
