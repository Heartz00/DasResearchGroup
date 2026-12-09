// Checks that run while a publication is edited, in the browser for instant
// warnings and again on save. Keep this file free of server-only imports.

export type PublicationPeer = {
  id: string;
  title: string;
  year: string;
  doi: string;
  status: string;
};

export type PublicationDraft = {
  title: string;
  year: string;
  doi: string;
  link?: string;
  status?: string;
};

export type DuplicateMatch = PublicationPeer & { reason: 'doi' | 'title' };

const IN_PROGRESS = ['Submitted', 'Under review', 'Accepted'];

/** The bare DOI ("10.1021/…") from a DOI, a doi.org link or any text. */
export function extractDoi(value: string): string {
  const match = decodeURIComponent(
    value.replace(/%(?![0-9a-f]{2})/gi, '%25'),
  ).match(/\b10\.\d{4,9}\/[^\s"'<>]+/i)?.[0];
  return match ? match.replace(/[.,;:)\]]+$/, '').toLowerCase() : '';
}

const STOP = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'into',
  'onto',
  'via',
  'its',
  'their',
  'through',
  'using',
  'based',
  'toward',
  'towards',
  'between',
  'by',
  'of',
  'in',
  'on',
  'to',
  'a',
  'an',
  'as',
  'at',
  'or',
]);

function titleWords(title: string): string[] {
  return title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/<[^>]*>/g, ' ')
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !STOP.has(w));
}

/**
 * Titles count as the same paper when nearly all the words of the shorter
 * one appear in the longer one and both open the same way. Journals often
 * adjust the end of a title between the preprint and the published article,
 * so an exact match is too strict; the opening words and any formulas
 * (Au24, Ag25) keep papers on the same topic apart.
 */
export function similarTitles(a: string, b: string): boolean {
  const first = titleWords(a);
  const second = titleWords(b);
  const x = new Set(first);
  const y = new Set(second);
  const smaller = Math.min(x.size, y.size);
  if (!smaller) return false;
  const formulas = (words: Set<string>) =>
    [...words]
      .filter((w) => /\d/.test(w) && /[a-z]/.test(w))
      .sort()
      .join();
  if (formulas(x) !== formulas(y)) return false;
  let shared = 0;
  for (const w of x) if (y.has(w)) shared++;
  if (smaller < 4) return shared === x.size && shared === y.size;
  const opening = Math.min(3, smaller);
  const sameOpening = first.slice(0, opening).every((w, i) => w === second[i]);
  return shared / smaller >= (sameOpening ? 0.8 : 0.9);
}

export function findDuplicates(
  draft: PublicationDraft,
  peers: PublicationPeer[],
): DuplicateMatch[] {
  const doi = extractDoi(draft.doi) || extractDoi(draft.link || '');
  return peers.flatMap((peer): DuplicateMatch[] =>
    doi && peer.doi && peer.doi === doi
      ? [{ ...peer, reason: 'doi' }]
      : draft.title.trim() && similarTitles(draft.title, peer.title)
        ? [{ ...peer, reason: 'title' }]
        : [],
  );
}

/**
 * The year a DOI was registered in, for publishers whose DOIs record it.
 * Returns 0 when the DOI does not say.
 */
export function doiYear(value: string): number {
  const doi = extractDoi(value);
  if (!doi) return 0;
  let m;
  // ACS since 2020: 10.1021/jacs.4c01234, 10.1021/acsnano.6c11276
  if ((m = doi.match(/^10\.1021\/[a-z]+\.(\d)c\d{4,}/)))
    return 2020 + Number(m[1]);
  // Wiley: 10.1002/anie.202412345
  if ((m = doi.match(/^10\.1002\/[a-z]+\.(20\d{2})\d{4,}/)))
    return Number(m[1]);
  // RSC: 10.1039/D4SC01234A (C = 2010s, D = 2020s)
  if ((m = doi.match(/^10\.1039\/([cd])(\d)[a-z]{2}\d{4,}/)))
    return (m[1] === 'c' ? 2010 : 2020) + Number(m[2]);
  // Springer Nature: 10.1038/s41586-024-07123-4
  if ((m = doi.match(/^10\.1038\/s\d{5}-(0[1-9]\d)-/)))
    return 2000 + Number(m[1]);
  // ChemRxiv: 10.26434/chemrxiv-2024-abcde
  if ((m = doi.match(/^10\.26434\/chemrxiv-(20\d{2})-/))) return Number(m[1]);
  return 0;
}

/** A reason to stop the save outright, or '' when the year is usable. */
export function yearError(year: string): string {
  const value = year.trim();
  if (!value) return '';
  if (!/^\d{4}$/.test(value))
    return 'Enter the year as four digits, for example 2026.';
  return '';
}

/** Things about the year worth a second look before saving. */
export function yearWarnings(
  draft: PublicationDraft,
  now = new Date(),
): string[] {
  const value = draft.year.trim();
  if (!/^\d{4}$/.test(value)) return [];
  const year = Number(value);
  const current = now.getFullYear();
  const warnings: string[] = [];
  if (year > current + 1)
    warnings.push(`${year} is in the future. Check the year.`);
  else if (year === current + 1 && draft.status === 'Published')
    warnings.push(
      `${year} is next year. Use it only if the journal issue is dated ${year}.`,
    );
  if (year < 1950) warnings.push(`${year} looks too early. Check the year.`);
  const registered = doiYear(draft.doi) || doiYear(draft.link || '');
  if (registered && Math.abs(registered - year) > 1)
    warnings.push(
      `The DOI was issued in ${registered}, but the year says ${year}. Check which one is right.`,
    );
  return warnings;
}

/** A gentle reminder, never a reason to stop the save. */
export function staleStatus(draft: PublicationDraft, now = new Date()): string {
  const year = Number(draft.year.trim());
  return draft.status &&
    IN_PROGRESS.includes(draft.status) &&
    /^\d{4}$/.test(draft.year.trim()) &&
    year < now.getFullYear() - 1
    ? `It has been listed as “${draft.status}” since ${year}. If it has been published since, mark it as published.`
    : '';
}

export function isInProgress(status: string) {
  return IN_PROGRESS.includes(status);
}
