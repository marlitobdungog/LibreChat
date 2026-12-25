/**
 * Quality eval against a real model: the golden conversations through the Skill reflection
 * template. Skipped unless RUNNERS_EVAL=1, because it spends money and needs a key:
 *
 *   RUNNERS_EVAL=1 ANTHROPIC_API_KEY=... RUNNERS_PRICE_INPUT_PER_MTOK=... \
 *   RUNNERS_PRICE_OUTPUT_PER_MTOK=... [RUNNERS_EVAL_MODEL=claude-haiku-5-5] \
 *   npx jest src/runners/evals/live.spec.ts
 *
 * Rerun after every change to the template prompt or its rules.
 */
import { createAnthropicComplete } from '../anthropic';
import { parseProposals, renderPrompt } from '../executor';
import { skillReflectionV1 } from '../templates/skillReflection';
import { loadGoldenCases } from './golden';
import { scoreCase } from './score';

const live = process.env.RUNNERS_EVAL === '1';
const suite = live ? describe : describe.skip;

suite('skill reflection quality (live model)', () => {
  const complete = () =>
    createAnthropicComplete({
      apiKey: process.env.ANTHROPIC_API_KEY ?? '',
      pricing: {
        inputPerMTok: Number(process.env.RUNNERS_PRICE_INPUT_PER_MTOK),
        outputPerMTok: Number(process.env.RUNNERS_PRICE_OUTPUT_PER_MTOK),
      },
    });

  it.each(loadGoldenCases().map((c) => [c.id, c] as const))(
    '%s',
    async (_id, testCase) => {
      const prompt = renderPrompt(skillReflectionV1.prompt, {
        slice: {
          conversationId: testCase.id,
          messages: testCase.messages.map((m, i) => ({
            messageId: `m${i}`,
            role: m.role,
            text: m.text,
          })),
        },
        skillsIndex: testCase.skills.map((s) => `- ${s.name}: ${s.description}`).join('\n'),
        skillsBodies: testCase.skills.map((s) => `## ${s.name}\n${s.body}`).join('\n\n'),
      });
      const result = await complete()({
        model: process.env.RUNNERS_EVAL_MODEL ?? 'claude-haiku-5-5',
        prompt,
        tools: [],
        maxCostUsd: 0.05,
        signal: new AbortController().signal,
      });
      const parsed = parseProposals(result.text, skillReflectionV1.limits.maxChangesPerRun);
      expect(parsed.ok).toBe(true);
      const score = scoreCase(testCase, parsed.ok ? parsed.changes : []);
      expect(score.failures).toEqual([]);
    },
    120_000,
  );
});
