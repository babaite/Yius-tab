import {existsSync, readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';

const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8');
const logoUrl = new URL('../../docs/logo.svg', import.meta.url);

describe('README logo', () => {
  it('uses one cache-safe asset with black artwork in both themes', () => {
    expect(readme).toContain('src="docs/logo.svg"');
    expect(readme).not.toContain('prefers-color-scheme');
    expect(existsSync(logoUrl)).toBe(true);

    if (existsSync(logoUrl)) {
      const logo = readFileSync(logoUrl, 'utf8');
      expect(logo).toContain('fill="black"');
      expect(logo).not.toContain('fill="#e6edf3"');
    }
  });
});
