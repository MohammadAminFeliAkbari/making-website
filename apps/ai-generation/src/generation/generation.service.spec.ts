import { extractTokensUsed } from './generation.service';

describe('extractTokensUsed', () => {
  it('extracts comma-formatted GapCode output', () => {
    expect(extractTokensUsed('changes complete\ntokens used\n21,279')).toBe(21279);
  });

  it('extracts colon-formatted GapCode output', () => {
    expect(extractTokensUsed('tokens used: 9,379')).toBe(9379);
  });

  it('returns null when GapCode does not report usage', () => {
    expect(extractTokensUsed('changes complete')).toBeNull();
  });
});
