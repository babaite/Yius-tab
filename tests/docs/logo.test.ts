import {readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';

const darkLogo = readFileSync(new URL('../../docs/logo-dark.svg', import.meta.url), 'utf8');

describe('dark-mode logo', () => {
  it('keeps the wordmark and orbit black', () => {
    expect(darkLogo).toContain('fill="black"');
    expect(darkLogo).not.toContain('fill="#e6edf3"');
  });
});
