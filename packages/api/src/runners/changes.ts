import type { IRunnerChange, IRunnerRun } from '@librechat/data-schemas';
import { redactSecrets, parseSkillChange } from './executor';

type SkillRef = {
  id: string;
  name: string;
  body: string;
  version: number;
  source?: string;
  frontmatter?: Record<string, unknown>;
};

export interface ChangeEngineDeps {
  getRunnerRunForOwner: (user: string, runId: string) => Promise<IRunnerRun | null>;
  getOwnSkillByName: (user: string, name: string) => Promise<SkillRef | null>;
  /** The skill write with optimistic concurrency (`updateSkill`, validated). */
  updateSkillBody: (
    skillId: string,
    expectedVersion: number,
    body: string,
  ) => Promise<'updated' | 'conflict' | 'not_found' | 'invalid'>;
  insertRunnerChange: (
    input: Omit<IRunnerChange, '_id' | 'id' | 'createdAt' | 'updatedAt'>,
  ) => Promise<{ change: IRunnerChange; created: boolean }>;
  discardRunnerChange: (id: string) => Promise<void>;
  getRunnerChangeForOwner: (user: string, id: string) => Promise<IRunnerChange | null>;
  markRunnerChangeUndone: (user: string, id: string, at: Date) => Promise<IRunnerChange | null>;
  decideRunnerProposal: (
    user: string,
    runId: string,
    decision: { index: number; state: 'applied' | 'rejected'; changeId?: string; at: Date },
  ) => Promise<IRunnerRun | null>;
  now?: () => number;
}

export type ApplyResult =
  | { status: 'applied'; change: IRunnerChange }
  | {
      status:
        | 'not_found'
        | 'already_decided'
        | 'invalid'
        | 'unsupported'
        | 'skill_missing'
        | 'skill_read_only'
        | 'note_only'
        | 'duplicate'
        | 'stale'
        | 'conflict';
    };

export type UndoResult =
  | { status: 'undone'; change: IRunnerChange }
  | { status: 'not_found' | 'already_undone' | 'modified_since' | 'skill_missing' | 'conflict' };

/** A skill whose frontmatter says so holds the user's own rules: Runners may only add a note. */
export function isNoteOnly(frontmatter: Record<string, unknown> | undefined): boolean {
  return frontmatter?.['note-only'] === true || frontmatter?.noteOnly === true;
}

function appendNote(body: string, note: string): string {
  return `${body.replace(/\s+$/, '')}\n\n${note.trim()}\n`;
}

/**
 * Applies a Runner's proposals to skills, with a journal of exact before and after text.
 * Code validates and applies; the Runner never writes. Every change is owner-scoped,
 * idempotent per proposal, and can be undone.
 */
export function createChangeEngine(deps: ChangeEngineDeps): ChangeEngine {
  const now = () => new Date(deps.now ? deps.now() : Date.now());

  async function applyProposal(
    user: string,
    runId: string,
    index: number,
    edit?: { text?: string; after?: string },
  ): Promise<ApplyResult> {
    const run = await deps.getRunnerRunForOwner(user, runId);
    if (!run || !Number.isInteger(index) || index < 0 || index >= run.proposals.length) {
      return { status: 'not_found' };
    }
    if (run.decisions?.some((d) => d.index === index)) return { status: 'already_decided' };

    const proposal = parseSkillChange(run.proposals[index]);
    if (!proposal) return { status: 'invalid' };
    if (proposal.op === 'create') return { status: 'unsupported' };

    const skill = await deps.getOwnSkillByName(user, proposal.skill);
    if (!skill) return { status: 'skill_missing' };
    if (skill.source != null && skill.source !== 'inline') return { status: 'skill_read_only' };
    if (proposal.op === 'patch' && isNoteOnly(skill.frontmatter)) return { status: 'note_only' };

    const edited = edit?.text !== undefined || edit?.after !== undefined;
    let afterBody: string;
    if (proposal.op === 'append') {
      const text = edit?.text ?? proposal.text;
      if (!text?.trim() || redactSecrets(text) !== text) return { status: 'invalid' };
      if (skill.body.includes(text.trim())) return { status: 'duplicate' };
      afterBody = appendNote(skill.body, text);
    } else {
      const before = proposal.before;
      const after = edit?.after ?? proposal.after;
      if (!before || after === undefined || redactSecrets(after) !== after) {
        return { status: 'invalid' };
      }
      /* The proposal was written against an earlier body: it applies only if its anchor
         is still there exactly once, so a changed skill is never overwritten blindly. */
      const first = skill.body.indexOf(before);
      if (first === -1 || skill.body.indexOf(before, first + 1) !== -1) return { status: 'stale' };
      afterBody = skill.body.replace(before, () => after);
    }

    const claimed = await deps.insertRunnerChange({
      user: run.user,
      runnerId: run.runnerId,
      runId,
      proposalIndex: index,
      skillId: skill.id,
      skillName: skill.name,
      op: proposal.op,
      beforeBody: skill.body,
      afterBody,
      reason: proposal.reason,
      edited: edited || undefined,
      appliedAt: now(),
    });
    if (!claimed.created) return { status: 'already_decided' };

    const written = await deps.updateSkillBody(skill.id, skill.version, afterBody);
    if (written !== 'updated') {
      await deps.discardRunnerChange(claimed.change.id);
      if (written === 'conflict') return { status: 'conflict' };
      return { status: written === 'invalid' ? 'invalid' : 'skill_missing' };
    }
    await deps.decideRunnerProposal(user, runId, {
      index,
      state: 'applied',
      changeId: claimed.change.id,
      at: now(),
    });
    return { status: 'applied', change: claimed.change };
  }

  async function rejectProposal(user: string, runId: string, index: number) {
    const run = await deps.getRunnerRunForOwner(user, runId);
    if (!run || !Number.isInteger(index) || index < 0 || index >= run.proposals.length) {
      return { status: 'not_found' as const };
    }
    const decided = await deps.decideRunnerProposal(user, runId, {
      index,
      state: 'rejected',
      at: now(),
    });
    return { status: decided ? ('rejected' as const) : ('already_decided' as const) };
  }

  /** Restores the exact earlier text, unless the skill has changed since the Runner's edit. */
  async function undoChange(user: string, changeId: string, force = false): Promise<UndoResult> {
    const change = await deps.getRunnerChangeForOwner(user, changeId);
    if (!change) return { status: 'not_found' };
    if (change.undoneAt) return { status: 'already_undone' };
    const skill = await deps.getOwnSkillByName(user, change.skillName);
    if (!skill) return { status: 'skill_missing' };
    if (skill.body !== change.afterBody && !force) return { status: 'modified_since' };
    const written = await deps.updateSkillBody(skill.id, skill.version, change.beforeBody);
    if (written !== 'updated')
      return { status: written === 'conflict' ? 'conflict' : 'skill_missing' };
    const marked = await deps.markRunnerChangeUndone(user, changeId, now());
    return marked ? { status: 'undone', change: marked } : { status: 'already_undone' };
  }

  /** `auto-with-undo`: applies every proposal of a run; each is journaled and undoable. */
  async function applyAll(user: string, runId: string, count: number) {
    const results: ApplyResult[] = [];
    for (let i = 0; i < count; i++) results.push(await applyProposal(user, runId, i));
    return results;
  }

  return {
    applyProposal: applyProposal,
    rejectProposal: rejectProposal,
    undoChange: undoChange,
    applyAll: applyAll,
  };
}

export interface ChangeEngine {
  applyProposal(
    user: string,
    runId: string,
    index: number,
    edit?: { text?: string; after?: string },
  ): Promise<ApplyResult>;
  rejectProposal(
    user: string,
    runId: string,
    index: number,
  ): Promise<{ status: 'not_found' | 'rejected' | 'already_decided' }>;
  undoChange(user: string, changeId: string, force?: boolean): Promise<UndoResult>;
  applyAll(user: string, runId: string, count: number): Promise<ApplyResult[]>;
}
