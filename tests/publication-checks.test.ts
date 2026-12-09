import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  doiYear,
  extractDoi,
  findDuplicates,
  similarTitles,
  staleStatus,
  yearError,
  yearWarnings,
} from '../src/lib/admin/publication-checks';

const now = new Date('2026-12-08T12:00:00Z');

test('a paper re-added after publication is recognised despite a retitled ending', () => {
  const peers = [
    {
      id: 'legacy-33',
      title:
        'Reversible Site-Selective Editing of Atomically Precise Au6 Nanoclusters through Controlled Oxidation/Reduction',
      year: '2026',
      doi: '10.26434/chemrxiv.15008276/v1',
      status: 'Under review',
    },
    {
      id: '12',
      title:
        'Controlling Optical and Catalytic Properties through Systematic Cu Doping',
      year: '2026',
      doi: '',
      status: 'Under review',
    },
  ];
  const matches = findDuplicates(
    {
      title:
        'Reversible Site-Selective Editing of Atomically Precise Au6 Nanoclusters through Controlled Oxidative Addition/Reductive Elimination',
      year: '2026',
      doi: 'https://doi.org/10.1021/acsnano.6c11276',
    },
    peers,
  );
  assert.deepEqual(
    matches.map((m) => [m.id, m.reason]),
    [['legacy-33', 'title']],
  );
});

test('the same DOI is a duplicate whatever the title says', () => {
  const matches = findDuplicates(
    {
      title: 'Something else entirely',
      year: '2024',
      doi: '',
      link: 'https://doi.org/10.1021/JACS.4C01234',
    },
    [
      {
        id: '5',
        title: 'Original title',
        year: '2024',
        doi: '10.1021/jacs.4c01234',
        status: 'Published',
      },
    ],
  );
  assert.deepEqual(
    matches.map((m) => m.reason),
    ['doi'],
  );
});

test('different papers on the same topic are not flagged', () => {
  assert.equal(
    similarTitles(
      'Atomically Precise Au11 Nanoclusters for Electrocatalysis',
      'Atomically Precise Ag25 Nanoclusters for Photoluminescence',
    ),
    false,
  );
  assert.equal(similarTitles('Gold', 'Gold Nanoclusters Review'), false);
  // The closest pair of different papers in the group's own bibliography.
  assert.equal(
    similarTitles(
      'Crystal Structure and Electronic Properties of a Thiolate-Protected Au24 Nanocluster',
      'Total Structure and Optical Properties of a Phosphine/Thiolate-Protected Au24 Nanocluster',
    ),
    false,
  );
  assert.equal(
    similarTitles(
      'Total Structure and Optical Properties of a Thiolate-Protected Au24 Nanocluster',
      'Total Structure and Optical Properties of a Thiolate-Protected Au25 Nanocluster',
    ),
    false,
  );
  assert.equal(
    similarTitles(
      '“Total Structure of a Au24 Nanocluster”',
      'Total structure of a Au24 nanocluster.',
    ),
    true,
  );
});

test('DOIs are read from links and text and normalised', () => {
  assert.equal(
    extractDoi('See https://doi.org/10.1021/acsnano.6c11276.'),
    '10.1021/acsnano.6c11276',
  );
  assert.equal(
    extractDoi('https://doi.org/10.1002%2Fanie.202412345'),
    '10.1002/anie.202412345',
  );
  assert.equal(extractDoi('no doi here'), '');
});

test('publisher DOIs give their year', () => {
  assert.equal(doiYear('10.1021/acsnano.6c11276'), 2026);
  assert.equal(doiYear('10.1002/anie.202412345'), 2024);
  assert.equal(doiYear('10.1039/D4SC01234A'), 2024);
  assert.equal(doiYear('10.1039/C9NR01234A'), 2019);
  assert.equal(doiYear('10.1038/s41586-024-07123-4'), 2024);
  assert.equal(doiYear('10.26434/chemrxiv-2024-abcde'), 2024);
  assert.equal(doiYear('10.1126/science.adk1234'), 0);
});

test('a year that disagrees with the DOI is flagged', () => {
  const warnings = yearWarnings(
    {
      title: 'x',
      year: '2013',
      doi: '10.1021/acsnano.6c11276',
      status: 'Published',
    },
    now,
  );
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /issued in 2026, but the year says 2013/);
  assert.deepEqual(
    yearWarnings(
      {
        title: 'x',
        year: '2025',
        doi: '10.1021/acsnano.6c11276',
        status: 'Published',
      },
      now,
    ),
    [],
  );
});

test('future and very early years are flagged; an old in-progress year is only a reminder', () => {
  assert.match(
    yearWarnings({ title: 'x', year: '2029', doi: '' }, now)[0],
    /future/,
  );
  assert.match(
    yearWarnings(
      { title: 'x', year: '2027', doi: '', status: 'Published' },
      now,
    )[0],
    /next year/,
  );
  assert.deepEqual(
    yearWarnings(
      { title: 'x', year: '2027', doi: '', status: 'Accepted' },
      now,
    ),
    [],
  );
  assert.match(
    yearWarnings({ title: 'x', year: '1913', doi: '' }, now)[0],
    /too early/,
  );
  assert.deepEqual(
    yearWarnings(
      { title: 'x', year: '2022', doi: '', status: 'Under review' },
      now,
    ),
    [],
  );
  assert.match(
    staleStatus(
      { title: 'x', year: '2022', doi: '', status: 'Under review' },
      now,
    ),
    /since 2022/,
  );
  assert.equal(
    staleStatus(
      { title: 'x', year: '2025', doi: '', status: 'Under review' },
      now,
    ),
    '',
  );
  assert.equal(
    staleStatus(
      { title: 'x', year: '2020', doi: '', status: 'Published' },
      now,
    ),
    '',
  );
  assert.deepEqual(
    yearWarnings(
      { title: 'x', year: '2026', doi: '', status: 'Published' },
      now,
    ),
    [],
  );
});

test('only a malformed year stops the save', () => {
  assert.equal(yearError(''), '');
  assert.equal(yearError('2026'), '');
  assert.match(yearError('20266'), /four digits/);
  assert.match(yearError('2O26'), /four digits/);
});
