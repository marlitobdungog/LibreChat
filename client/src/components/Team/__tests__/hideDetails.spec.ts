import { ContentTypes } from 'librechat-data-provider';
import type { StoredContentPart } from 'librechat-data-provider';
import { hideTechnicalParts } from '../hideDetails';

const text = { type: ContentTypes.TEXT, text: 'hi' } as StoredContentPart;
const think = { type: ContentTypes.THINK, think: 'hmm' } as StoredContentPart;
const tool = {
  type: ContentTypes.TOOL_CALL,
  tool_call: { id: 't', name: 'x', args: '{}', output: '[]', progress: 1 },
} as unknown as StoredContentPart;

describe('hideTechnicalParts', () => {
  it('blanks thinking and tool calls but keeps every position', () => {
    expect(hideTechnicalParts([think, tool, text])).toEqual([undefined, undefined, text]);
  });

  it('returns the same array when nothing is technical', () => {
    const content = [text, undefined];
    expect(hideTechnicalParts(content)).toBe(content);
  });
});
