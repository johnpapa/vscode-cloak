/** Finds the value of a name that matches `cloak.fileKeys`. */

import { findQuote } from './find-quote';

export interface IFoundValue {
  /** Where to start hiding. It can be before the value, when the line is unclear. */
  hideFrom: number;
  /** Where the value starts, to tell whether it goes on below. */
  valueStart: number;
}

interface IXmlLine {
  /** The first attribute with a value. */
  attribute: RegExpExecArray | null;
  isInTag: boolean;
}

interface IMatch {
  start: number;
  end: number;
}

// Text between a match and `:` or `=` that is still part of a name in quotes
const restOfName = /^[^"'`]*["'`]\s*$/;

// Text between a match and the `:` or `=` of a later name: `"password", "value":`
const laterName = /^["'`]\s*,\s*(?:"[\w .-]*"|'[\w .-]*')\s*$/;
// `name: API_KEY` or `<key>API_KEY</key>`, up to the match. The value has a name of its own
const nameOfValue =
  /^[\s"'{<-]*(?:name|key|id|variable|field|parameter)["'>]?\s*[:=]?\s*["']?[\w.$-]*$/i;

export function hasMatch(text: string, keys: RegExp) {
  return findMatches(text, keys).length > 0;
}

/** Whether a line only says which name a value on another line has. */
export function namesValueBelow(text: string, keys: RegExp) {
  return findMatches(text, keys).some(
    ({ start }) => start <= 100 && nameOfValue.test(text.slice(0, start)),
  );
}

/** The value of the first name that matches, if there is one. */
export function findMatchingValue(text: string, keys: RegExp): IFoundValue | undefined {
  let first: IFoundValue | undefined;
  const xml = /^\s*</.test(text)
    ? { attribute: /=\s*(?:"[^"]*"|'[^']*')/.exec(text), checked: 0, isInTag: false }
    : undefined;
  const separatorPattern = xml ? /[=:>]/g : /(?<!\w)=>|[=:]|\{\s*$/g;
  let separator: RegExpExecArray | null | undefined;
  let wordEnd = -1;
  for (const match of findMatches(text, keys)) {
    if (first && first.hideFrom <= (xml?.attribute?.index ?? match.start)) {
      break; // Nothing that comes later can start earlier
    }
    if (match.end <= wordEnd) {
      continue; // Another match in the same word finds the same value
    }
    wordEnd = match.end + /^[\w.-]*/.exec(text.slice(match.end))![0].length;
    if (xml) {
      const bracket = /[<>](?=[^<>]*$)/.exec(text.slice(xml.checked, match.start))?.[0];
      xml.isInTag = bracket ? bracket === '<' : xml.isInTag;
      xml.checked = match.start;
    }
    if (separator === undefined || (separator && separator.index < match.end)) {
      separatorPattern.lastIndex = match.end;
      separator = separatorPattern.exec(text);
    }
    const value = findValueAfter(text, { ...match, wordEnd }, separator, xml);
    if (value && (!first || value.hideFrom < first.hideFrom)) {
      first = value;
    }
  }
  return first;
}

/** The name inside a heading such as `[secrets]` or `[[secrets.db]]`, if the line is one. */
export function getHeading(text: string) {
  if (text.length > 1000) {
    return undefined;
  }
  return /^\s*\[{1,2}\s*([^\s[\],][^[\],]*?)\s*\]{1,2}\s*(?:[#;].*)?$/.exec(text)?.[1];
}

export function matchesHeading(heading: string, keys: RegExp) {
  return [heading, ...heading.split(/[\s."':/]+/)].some((name) => name && keys.test(name));
}

/**
 * Where the keys match. A pattern such as `^password$` is about a name, not about a whole line,
 * so this also tries each word and each quoted text on its own.
 */
function findMatches(text: string, keys: RegExp): IMatch[] {
  const matches: IMatch[] = [];
  const add = (part: string, offset: number) => {
    // Longer text is data, not a name, and slow to search on every key press
    const match = part.length <= 200 ? keys.exec(part) : undefined;
    if (match) {
      const start = offset + match.index;
      matches.push({ start, end: start + match[0].length });
    }
  };

  const everyMatch = new RegExp(keys.source, `${keys.flags.replace('g', '')}g`);
  // In parts, because a pattern such as `.*password` takes too long on a long line
  const [size, step] = text.length > 1000 ? [500, 300] : [1000, 1000];
  for (let from = 0; from < text.length; from += step) {
    for (const match of text.slice(from, from + size).matchAll(everyMatch)) {
      const start = from + match.index;
      matches.push({ start, end: start + match[0].length });
    }
  }
  for (const { 0: word, index } of text.matchAll(/[^\s"'`=:,;<>(){}[\]]+/g)) {
    add(word, index);
    const mark = /^[-@$%&*!/#.]+/.exec(word)?.[0].length; // `--password`, `$password`
    if (mark) {
      add(word.slice(mark), index + mark);
    }
  }
  const unclosed = new Set<string>();
  for (let i = 0; i < text.length; i++) {
    const quote = text[i];
    if ((quote === '"' || quote === "'") && !unclosed.has(quote)) {
      const end = findQuote(text, quote, i + 1);
      if (end < 0) {
        unclosed.add(quote);
      } else {
        add(text.slice(i + 1, end), i + 1);
        i = end;
      }
    }
  }
  // Names of several words, such as `db password: made-up`
  for (const { 0: part, index } of text.matchAll(/[^"'`=:,;<>(){}[\]]+/g)) {
    if (/[=:]/.test(text[index + part.length] ?? '')) {
      const name = part.trimEnd().replace(/^[\s#-]+/, '');
      add(name, index + part.trimEnd().length - name.length);
    }
  }
  return matches.sort((a, b) => a.start - b.start);
}

function findValueAfter(
  text: string,
  { start, end, wordEnd }: IMatch & { wordEnd: number },
  separator: RegExpExecArray | null,
  xml?: IXmlLine,
): IFoundValue | undefined {
  // A pattern such as `password.*` can match the value as well as the name
  const inMatch = /=>|[=:]/.exec(text.slice(start, end));
  if (inMatch) {
    const valueStart = start + inMatch.index + inMatch[0].length;
    return withEarlierValue(xml, start, valueStart) ?? { hideFrom: valueStart, valueStart };
  }

  const valueStart = separator
    ? separator.index + (separator[0].startsWith('{') ? 0 : separator[0].length)
    : -1;
  const earlier = withEarlierValue(xml, start, valueStart);
  if (earlier) {
    return earlier;
  }

  const isFlag = /(?:^|[\s"'])--?[\w-]*$/.test(text.slice(Math.max(0, start - 50), start));
  // At the end of the line, `:` or `{` still says that the value is below
  const isLast = separator && !text.slice(separator.index + separator[0].length).trim();
  const isName = !!separator && isPartOfName(text, end, separator, isFlag);
  if (!xml?.isInTag && !isName) {
    // `password made-up`, or `"--password", "made-up"` in a list of arguments
    const gap = (isFlag ? /^["']?\s*,?\s+(?=\S)|^["']\s*,\s*(?=\S)/ : /^["'`]?\s+(?=\S)/).exec(
      text.slice(wordEnd),
    );
    const from = wordEnd + (gap?.[0].length ?? 0);
    if (gap && /[^\s"'`{}[\](),;]/.test(text.slice(from))) {
      return { hideFrom: from, valueStart: isLast ? valueStart : from };
    }
    // `define('PASSWORD', 'made-up')` or `password|made-up`: unclear, so hide what comes after
    const rest = text.slice(wordEnd);
    if (/[^\s"'`{}[\](),;:=<>/]/.test(rest)) {
      const after = wordEnd + /^["'`]?\s*(?:,\s*)?/.exec(rest)![0].length;
      return { hideFrom: after, valueStart: isLast ? valueStart : after };
    }
  }
  return separator ? { hideFrom: valueStart, valueStart } : undefined;
}

/** In XML the value can come before its name: `<add value="made-up" key="password" />` */
function withEarlierValue(xml: IXmlLine | undefined, start: number, valueStart: number) {
  const earlier = xml?.attribute;
  return earlier && earlier.index + earlier[0].length <= start
    ? { hideFrom: earlier.index + 1, valueStart: Math.max(valueStart, earlier.index + 1) }
    : undefined;
}

/** Whether `:`, `=` or `{` ends the name, and isn't part of a value such as `made:up` or `ab==`. */
function isPartOfName(text: string, end: number, separator: RegExpExecArray, isFlag: boolean) {
  const between = text.slice(end, separator.index);
  const after = text.slice(separator.index + separator[0].length);
  if (/^[\w.-]*["'`\])}]*\s*$/.test(between)) {
    return true; // Right after the matching word
  }
  if (!isFlag && laterName.test(between)) {
    return true; // A later name on the same line: `"type": "password", "value": "made-up"`
  }
  // Only text in quotes can go on after the matching word: `"token for the app": "made-up"`
  return between.length <= 200 && restOfName.test(between) && isQuoted(text, end);
}

let quoted: { text: string; parts: [number, number][] } | undefined;

/** Whether a place in a line is inside quotes. Keeps the last line, for its next match. */
function isQuoted(text: string, at: number) {
  if (quoted?.text !== text) {
    quoted = { text, parts: [] };
    for (let i = 0; i < text.length; i++) {
      if (text[i] === '"' || text[i] === "'") {
        const end = findQuote(text, text[i], i + 1);
        if (end < 0) {
          break;
        }
        quoted.parts.push([i, end]);
        i = end;
      }
    }
  }
  let [low, high] = [0, quoted.parts.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (quoted.parts[middle][1] < at) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return low < quoted.parts.length && quoted.parts[low][0] < at;
}
