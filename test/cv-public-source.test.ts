import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';

// This repository is public. The CV source here holds only what the public CV
// prints; the SIUE CV's extra sections stay in a file outside the repository.
// Keep the pattern in step with NOT_PUBLIC in resume-cv/build_cv.py.
const NOT_PUBLIC =
  /INTERNAL-ONLY|INSERT BEFORE:|under review|in submission|work in progress|not (?:awarded|accepted|funded)|unfunded|declined|withdrawn|rejected|revise and resubmit|R&R|\(in review\)|submitted (?:to\b|\d{4})|^#.*\b(?:submitted|pending|in review)\b/im;

const dir = join(process.cwd(), 'resume-cv');
const files = readdirSync(dir, { recursive: true }).map(String);

describe('public CV source', () => {
  it.each(files.filter((f) => f.endsWith('.md')))('%s holds no internal section', (f) => {
    const lines = readFileSync(join(dir, f), 'utf8').split(/\r?\n/);
    const hits = lines.flatMap((l, i) => (NOT_PUBLIC.test(l) ? [`${f}:${i + 1}`] : []));
    expect(hits).toEqual([]);
  });

  it('has no internal CV file beside it', () => {
    expect(files.filter((f) => /internal/i.test(f))).toEqual([]);
  });

  it('leaves published work alone', () => {
    expect(NOT_PUBLIC.test('Author, A. (2025). Zoom fatigue in review: A meta-analytical examination.')).toBe(false);
  });

  it('recognizes the sections it guards against', () => {
    for (const text of [
      '### External Funding (Under Review)',
      '### External Funding (Submitted, Not Awarded)',
      '## Intellectual Contributions in Submission (Under Review)',
      '### Conference Papers in Submission',
      '### Submitted, Not Accepted',
      '### External Funding (Pending)',
      'Author, A. A title. *A Journal.* Submitted 2026-10-05.',
      'Author, A. A title (in review).',
      'Author, A. A title. *A Journal.* Desk-rejected 2026-08-31.',
    ]) {
      expect(NOT_PUBLIC.test(text)).toBe(true);
    }
  });
});
