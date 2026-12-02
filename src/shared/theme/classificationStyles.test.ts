import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CLASSIFICATIONS } from '@/domain';
import { CLASSIFICATION_STYLES } from './classificationStyles';

describe('classification palette', () => {
  it('matches §2.2 and stays in sync with the Tailwind theme tokens', () => {
    const css = readFileSync(
      new URL('../../styles/index.css', import.meta.url),
      'utf8',
    ).toLowerCase();
    for (const c of CLASSIFICATIONS) {
      expect(css).toContain(
        `--color-classification-${c}: ${CLASSIFICATION_STYLES[c].color.toLowerCase()};`,
      );
    }
  });
});
