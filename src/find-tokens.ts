import { IHiddenPart } from './hidden-text';

/** Where a line starts and stops being hidden. */
export type Range = [start: number, end: number];

// Tokens of well-known services, and the start of a private key or a JSON web token
const knownToken =
  /\b(?:gh[a-z]_[A-Za-z\d]{16,}|github_pat_\w{16,}|glpat-[\w-]{16,}|(?:sk|pk|rk)[-_][\w-]{16,}|xox[a-z]-[\w-]{10,}|A[KS]IA[A-Z0-9]{12,}|AIza[\w-]{20,}|npm_[A-Za-z\d]{20,}|eyJ[\w-]{8,}\.[\w.-]+)/g;
const login = /:\/\/[^\s/:@]*:([^\s/<>"]+)@/g;

/** Text that is a token by the look of it, with any name. */
export function findTokens(text: string): Range[] {
  const found: Range[] = [...text.matchAll(knownToken)].map(({ 0: token, index }) => [
    index,
    index + token.length,
  ]);
  for (const match of text.matchAll(login)) {
    const start = match.index + match[0].length - 1 - match[1].length;
    found.push([start, start + match[1].length]);
  }
  for (const { 0: word, index } of text.matchAll(/[^\s"'`()<>[\]|,;]+/g)) {
    const token = word.replace(/^[*_]+|[*_.:!?]+$/g, '');
    if (/^[\w+=/-]{24,}$/.test(token) && /\d/.test(token) && looksRandom(token)) {
      found.push([index, index + word.length]);
    }
  }
  return found;
}

/** Capitals, small letters and digits that change often, unlike in `getUserById2OrThrowAnError`. */
function looksRandom(token: string) {
  const changes = token.match(/[a-z](?=[A-Z\d])|[A-Z](?=\d)|\d(?=[A-Za-z])/g)?.length ?? 0;
  return /[a-z]/.test(token) && /[A-Z]/.test(token) && changes >= token.length / 5;
}

/** Joins parts of a line that overlap. */
export function joinParts(parts: IHiddenPart[]): IHiddenPart[] {
  const joined: IHiddenPart[] = [];
  for (const part of [...parts].sort((a, b) => a.line - b.line || a.start - b.start)) {
    const last = joined[joined.length - 1];
    if (last?.line === part.line && part.start <= last.end) {
      last.end = Math.max(last.end, part.end);
    } else {
      joined.push({ ...part });
    }
  }
  return joined;
}
