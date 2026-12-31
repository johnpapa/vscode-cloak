import { findTokens, joinParts, Range } from './find-tokens';
import { getHiddenParts, IHiddenPart } from './hidden-text';
import { hasMatch as matches } from './matching-value';

/**
 * Finds the values to hide in Markdown when `cloak.fileKeys` is set. Most of it is text to read, so
 * the opposite of other files counts here: a line stays visible unless it looks like it has a value.
 */

const fence = /^[\s>]*(?:(?:[-*+]|\d+[.)])\s+)?(`{3,}|~{3,})(.*)$/;
const headingLine = /^[\s>]*(#{1,6})\s+(.*)$/;
const underline = /^[\s>]*(?:=+|-{2,})\s*$/;
const tableRule = /^[\s>]*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;
// What stands around a name or value: list marks, quotes, bold text and code
const marksAround = /^(?:[\s>*_`"'~]|[-+]\s|\[[ x]\]|\d+[.)]\s)+|[\s*_`"'~]+$/gi;
const nameBeforeValue = /([\w.-]+)["'`]?=(?![=>])/g;
const assignedValue = /^(?:"[^"]*"?|'[^']*'?|[^\s"`<>|]+)/;
const formatTags =
  /^(?:[\s*_]|<\/?(?:b|strong|i|em|u|code|kbd|samp|pre|span|p|br|td|th|dt|dd|li)\s*\/?>)*/i;
const pairWithoutSpace = /([\w-]+):(?![/:\s*_])([^\s"'`)<>|,;:]+)/g;
// Where a label can end, or where the text before it stops
const delimiter = /:(?=[\s"'`*_<]|$)|\s=(?=\s)|[;!?(|]|[.,](?=\s)/g;
const keyBlockStart = /-{4,5} ?BEGIN /;
const keyBlockEnd = /-{4,5} ?END /;
// Words with `key` in them that aren't about a secret, for a pattern that has `key`
const otherKeys =
  /\bkey(?:board|word|stroke|frame|note|pad)s?\b|\bkey[\s-]+(?:features?|points?|concepts?|ideas?|benefits?|differences?|takeaways?|terms?|changes?|highlights?|bindings?|components?|principles?|files?|commands?|combinations?|press(?:es)?)\b/gi;
const maxLength = 5000; // Of a line of text. Reading a longer one word by word takes too long
const command =
  /^\s*(?:[$>#%]|(?:npm|npx|yarn|pnpm|bun|pip3?|python3?|node|git|cd|docker|curl|wget|brew|go|cargo|make|sudo|apt|apt-get|openssl|aws|az|gcloud|gh|kubectl|helm|export|source|cp|mv|mkdir|cat|echo|dotnet|php|composer|ruby|bundle|gem|terraform|ssh|ssh-keygen)\b)/i;
const flagWithValue = /(--?[\w-]+)\s+([^\s"'`-][^\s"'`]*|"[^"]*"|'[^']*')/g;
const isLink = /:\/\/|^<*[\w.+-]+@[\w-]+\.[\w.]+>*$|\]\(|^#[\w-]+$/;
const wordAfter = /^["'`*_]*(?:\s*(?:is|was|are|to|as)\b:?|\s*[-\u2013\u2014]+>?|\s*=>?)?\s+/i;
// `The token is required` is no value
const ordinary =
  /^(?:(?:not|now|also|always|never|only|then)\s+)*(?:is|are|was|were|a|an|the|your|required|optional|used|unused|needed|missing|invalid|valid|empty|wrong|correct|set|unset|stored|saved|sent|hidden|visible|expired|generated|created|encrypted|shown|supported|deprecated|public|private|secret|safe|unique|available|enabled|disabled|there|here|ok|yes|no|true|false|null|undefined|string|number|boolean)\b/i;
// A longer heading about what to do: `## How to get an API key`
const isTask =
  /^(?:how|why|what|when|where|get|creat|set|generat|add|us[ei]|manag|rotat|configur|obtain|chang|reset|enabl|working|with|about|find|stor)/i;
const settingsLanguage = /^\s*\{?\.?(?:ya?ml|jsonc?|json5|toml|xml|hcl|tf|terraform)\b/i;
const describes =
  /desc|\b(?:types?|required|optional|meaning|notes?|purpose|details?|explan\w*|about|what|usage|uses?|used|comments?|supports?|supported|status)\b/i;
// `| Key | Default |` names the columns, `| Password | hunter |` doesn't
const namesColumn =
  /^(?:names?|values?|default|example|settings?|options?|actions?|keys?|envs?|variables?|scopes?|where|source|link|url|path|method|endpoint|file|command)\b/i;

export function getHiddenMarkdownParts(lines: string[], keys: RegExp): IHiddenPart[] {
  const hidden: IHiddenPart[] = [];
  const hide = (line: number, from: number, to = lines[line].trimEnd().length) => {
    const start = from + lines[line].slice(from).search(/\S|$/);
    if (start < to) {
      hidden.push({ line, start, end: to });
    }
  };
  const hideCode = (from: number, to: number, isSettings: boolean) => {
    const code = lines.slice(from, to);
    getHiddenParts(code, {
      keys,
      hideComments: false,
      showUnclear: true,
      eachLine: !isSettings,
    }).forEach((part) => hidden.push({ ...part, line: part.line + from }));
    code.forEach((text, i) =>
      findTokens(text).forEach(([start, end]) => hide(from + i, start, end)),
    );
  };

  let sectionLevel = 0; // Of the heading above that matches, such as `## Passwords`
  let sectionHasValues = false; // Its heading names what is below it, such as `## Passwords`
  let valueIsNext = false; // Below `API key` or `The password is:`
  let columns: string[] | undefined;
  let valueIsClear = false; // Below `Password:`, where a passphrase can follow
  let line = 0;

  if (/^---\s*$/.test(lines[0] ?? '')) {
    const end = lines.findIndex((text, i) => i > 0 && /^(?:---|\.\.\.)\s*$/.test(text));
    if (end > 0) {
      hideCode(1, end, true);
      line = end + 1;
    }
  }
  for (; line < lines.length; line++) {
    const text = lines[line];
    if (!text.trim()) {
      columns = undefined;
      continue;
    }

    if (keyBlockStart.test(text)) {
      const size = lines.slice(line, line + 500).findIndex((inside) => keyBlockEnd.test(inside));
      let end = line + Math.max(size, 0);
      while (size < 0 && /^[\s>]*(?:[-*+]\s+)?[^\s:]*$/.test(lines[end + 1] ?? 'the end')) {
        end++; // Until there is text again, below a key without an end
      }
      hide(line, text.search(keyBlockStart));
      for (line++; line <= end; line++) {
        hide(line, 0);
      }
      line = end;
      valueIsNext = false;
      continue;
    }

    const [, mark, info] = fence.exec(text) ?? [];
    if (mark && !(mark[0] === '`' && info.includes('`'))) {
      let end = line + 1;
      const close = new RegExp(`^[\\s>]*\\${mark[0]}{${mark.length},}\\s*$`);
      while (end < lines.length && !close.test(lines[end])) {
        end++;
      }
      hideCode(line + 1, end, settingsLanguage.test(info));
      const code = lines.slice(line + 1, end).filter((inside) => inside.trim());
      const isPlain = !info.trim() && !code.some((inside) => command.test(inside));
      const mostWords = !isPlain ? 1 : valueIsClear ? 6 : sectionHasValues ? 2 : 1;
      if (
        valueIsNext
          ? code.length === 1
          : sectionLevel && ((isPlain && sectionHasValues) || code.length === 1)
      ) {
        for (let i = line + 1; i < end; i++) {
          if (countWords(lines[i]) <= mostWords) {
            hide(i, 0); // Only the value, on its own
          }
        }
      }
      valueIsNext = false;
      line = end;
      continue;
    }

    if (text.length > maxLength) {
      findValues(text, keys, false).forEach(([start, end]) => hide(line, start, end));
      if ((valueIsNext || sectionLevel) && countWords(text) === 1) {
        hide(line, 0);
      }
      valueIsNext = false;
      continue;
    }

    const heading = headingLine.exec(text);
    const isTitle = !heading && /\w/.test(text) && underline.test(lines[line + 1] ?? '');
    if (heading || isTitle) {
      const level = heading ? heading[1].length : /=/.test(lines[line + 1]) ? 1 : 2;
      const isAboutSecrets = hasMatch(text, keys);
      if (isAboutSecrets || level <= sectionLevel) {
        const title = trimMarks(heading ? heading[2] : text);
        const words = countWords(title);
        // `API keys and tokens`, but not `Password hashing`
        sectionHasValues =
          words <= 5 &&
          /^[\w\s&,'-]+:?$/.test(title) &&
          !isTask.test(title) &&
          hasMatch(/\S*$/.exec(title)![0], keys);
        sectionLevel = isAboutSecrets && (words <= 3 || sectionHasValues) ? level : 0;
      }
      valueIsNext = false;
      columns = undefined;
      findValues(text, keys, true).forEach(([start, end]) => hide(line, start, end));
      continue;
    }

    if (text.includes('|') && (columns || tableRule.test(lines[line + 1] ?? ''))) {
      if (!columns) {
        columns = splitCells(text).map(([start, end]) => trimMarks(text.slice(start, end)));
        findCells(text, [], keys, false)
          .filter(([start, end]) => looksLikeCell(text.slice(start, end)))
          .forEach(([start, end]) => hide(line, start, end));
        line++; // The line below the names of the columns
      } else {
        const inSection = sectionLevel > 0 && sectionHasValues;
        findCells(text, columns, keys, inSection).forEach(([start, end]) => hide(line, start, end));
      }
      continue;
    }
    columns = undefined;

    const found = findValues(text, keys, false);
    found.forEach(([start, end]) => hide(line, start, end));
    const content = trimMarks(text);
    const words = countWords(content);
    const isItem = /^\s*(?:[-+*]|\d+[.)])\s/.test(text);
    const mostWords = valueIsClear && !isItem && !/[.:]$/.test(text.trim()) ? 6 : 3;
    if (valueIsNext && words <= mostWords && !isLink.test(content)) {
      hide(line, 0);
    } else if (sectionLevel) {
      findInSection(text, content).forEach(([start, end]) => hide(line, start, end));
    }
    const isLabel = words <= 6 ? /:$/.test(content) : /\b(?:is|are)\s*:$/i.test(content);
    valueIsNext =
      !found.length &&
      hasMatch(content, keys) &&
      (isLabel || isShortLabel(content, isItem, text, lines[line + 1]));
    valueIsClear = valueIsNext && words <= 2 && /:$/.test(content);
  }
  return joinParts(hidden);
}

function trimMarks(text: string) {
  return text.replace(marksAround, '');
}

function countWords(text: string) {
  return text.trim().split(/\s+/).length;
}

/** Whether a name matches, apart from words such as `keyboard` and `key features`. */
function hasMatch(text: string, keys: RegExp) {
  if (!matches(text, keys)) {
    return false;
  }
  const rest = text.replace(otherKeys, ' ');
  return rest === text || !matches('key', keys) || matches(rest, keys);
}

/** `API key` on a line of its own, or a list item with deeper text below it. */
function isShortLabel(content: string, isItem: boolean, text: string, below = '') {
  const hasTextBelow = below.search(/\S/) > text.search(/\S/);
  return (!isItem || hasTextBelow) && /^[\w-]+(?:\s[\w-]+){0,2}$/.test(content);
}

/** Whether a cell in the first row of a table is a value and not the name of a column. */
function looksLikeCell(cell: string) {
  const content = trimMarks(cell);
  return looksLikeValue(content) || (/^[a-z]\S*$/.test(content) && !namesColumn.test(content));
}

/** Whether a word next to a name that matches can be its value: `hunter2`, `s3cret!`, not `reset`. */
function looksLikeValue(word: string) {
  if (isLink.test(word) || /^[(<#[]|^v?\d+(?:\.[\dx]+)*[a-z]?$/i.test(word)) {
    return false; // A link, or a number such as `v1.2`
  }
  return /[a-z]/i.test(word) ? /\d|[!@#$%^&+=~]/i.test(word) : /\d{4}/.test(word);
}

/** The values in a line of text that belong to a name that matches. */
function findValues(text: string, keys: RegExp, isHeading: boolean): Range[] {
  const found = findTokens(text);
  if (!hasMatch(text, keys)) {
    return found;
  }
  if (text.length > maxLength) {
    return [[0, text.length]];
  }
  for (const match of text.matchAll(nameBeforeValue)) {
    if (hasMatch(match[1], keys)) {
      const start = match.index + match[0].length;
      const assigned = assignedValue.exec(text.slice(start))?.[0] ?? '';
      // In a link, `&` starts the next name. Elsewhere it's part of the value
      const isInLink = /(?:[?&]|:\/\/\S*)$/.test(text.slice(0, match.index));
      const value = isInLink ? /^[^&)]*/.exec(assigned)![0] : assigned;
      found.push([start, start + value.length]);
    }
  }
  for (const match of text.matchAll(pairWithoutSpace)) {
    // `Password:made-up`, but not `php artisan key:generate`
    const isAlone = trimMarks(text) === trimMarks(match[0]);
    if ((isAlone || looksLikeValue(match[2])) && hasMatch(match[1], keys)) {
      const end = match.index + match[0].length;
      found.push([end - match[2].length, end]);
    }
  }
  for (const code of text.matchAll(/`+([^`]+)`+/g)) {
    for (const match of code[1].matchAll(flagWithValue)) {
      if (hasMatch(match[1], keys)) {
        const end = code.index + code[0].indexOf(code[1]) + match.index + match[0].length;
        found.push([end - match[2].length, end]);
      }
    }
  }
  // `**Password**: made-up`. Longer text before the colon is a sentence
  let labelStart = 0;
  for (const { 0: mark, index } of text.matchAll(delimiter)) {
    const markEnd = index + mark.length;
    if (!/[:=]/.test(mark)) {
      labelStart = markEnd;
      continue;
    }
    if (index - labelStart > 200) {
      continue;
    }
    const label = trimMarks(text.slice(labelStart, index).replace(/<[^<>]*>/g, ' '));
    if (!hasMatch(label, keys)) {
      continue;
    }
    const end = text.trimEnd().length;
    const start = markEnd + formatTags.exec(text.slice(markEnd))![0].length;
    const value = text.slice(start, end);
    const isWholeLabel = countWords(label) <= 4;
    if (mark !== ':' && !isWholeLabel) {
      // `Set DB_PASSWORD = made-up in the file`
      if (hasMatch(/\S*$/.exec(label)![0], keys) && value) {
        found.push([start, start + /^(?:"[^"]*"|'[^']*'|\S+)/.exec(value)![0].length]);
      }
    } else if (isWholeLabel || (countWords(value) <= 2 && !ordinary.test(value))) {
      if (start < end) {
        found.push([start, end]);
      }
      break;
    }
  }
  if (!isHeading) {
    found.push(...findNextWords(text, keys));
  }
  return found;
}

/** ``The password is `made-up` ``, `password made-up` and `token abc123`. */
function findNextWords(text: string, keys: RegExp): Range[] {
  const found: Range[] = [];
  const isShortLine = countWords(trimMarks(text)) <= 3;
  for (const { 0: word, index } of text.matchAll(/[\w.-]+/g)) {
    const wordEnd = index + word.length;
    const gap = wordAfter.exec(text.slice(wordEnd));
    if (!gap || !hasMatch(word, keys)) {
      continue;
    }
    const start = wordEnd + gap[0].length;
    const rest = text.slice(start);
    const quoted = !isLink.test(rest.split(/\s/, 1)[0]) && /^(\*{0,2})(["'`]+)(.+?)\2/.exec(rest);
    const hasVerb = /\w|[=>\u2013\u2014-]/.test(gap[0]);
    const next =
      (quoted ? quoted[3] : undefined) ?? /^\S+/.exec(rest)?.[0].replace(/[.,;:!?)*_]+$/, '') ?? '';
    const isLastWord = /^\S+(?:\s\S+)?\s*[.!]?\s*$/.test(rest);
    if (
      (quoted && hasVerb) ||
      looksLikeValue(next) ||
      (/\b(?:is|was)\b/i.test(gap[0]) && isLastWord && !ordinary.test(rest)) ||
      (isShortLine &&
        isLastWord &&
        !ordinary.test(rest) &&
        !hasMatch(next, keys) &&
        !isLink.test(next))
    ) {
      found.push([
        start,
        quoted ? start + quoted[0].length : isLastWord ? text.length : start + next.length,
      ]);
    }
  }
  return found;
}

/** Below a heading such as `## Passwords`, short lines and what looks like a value are hidden. */
function findInSection(text: string, content: string): Range[] {
  if (isLink.test(content)) {
    return [];
  }
  if (!/\s/.test(content)) {
    return [[0, text.length]];
  }
  const pair = /^(.*?(?::|\s[-\u2013\u2014/=]))\s+(\S+(?:\s\S+)?)\s*$/.exec(text);
  if (pair) {
    return [[text.trimEnd().length - pair[2].length, text.length]];
  }
  return [...text.matchAll(/[^\s()[\]<>]+/g)]
    .filter(({ 0: word }) => !/:\/\/|^[/.]|\/.*\//.test(word) && looksLikeValue(word))
    .map(({ 0: word, index }) => [index, index + word.length]);
}

function splitCells(text: string): Range[] {
  const cells: Range[] = [];
  let start = 0;
  for (const { index } of text.matchAll(/(?<!\\)\|/g)) {
    cells.push([start, index]);
    start = index + 1;
  }
  cells.push([start, text.length]);
  return cells;
}

/** What to hide in a row: the cells after a name that matches, and those below such a name. */
function findCells(text: string, columns: string[], keys: RegExp, inSection: boolean): Range[] {
  const found: Range[] = [];
  let nameIsLeft = false;
  const columnsAreNamed = columns.some((name) => describes.test(name) || namesColumn.test(name));
  splitCells(text).forEach(([start, end], i) => {
    const cell = text.slice(start, end);
    const content = trimMarks(cell);
    const column = columns[i] ?? '';
    const isFirst = i === 0 || (i === 1 && !/[^>\s]/.test(text.slice(0, start - 1)));
    // Below `| Key | Description |`, the first cell is a name. Below `| Password | User |` it isn't
    const isBelowName =
      isShort(column) &&
      hasMatch(column, keys) &&
      !(isFirst && (columnsAreNamed || hasMatch(content, keys)));
    const isInSection =
      inSection &&
      !columnsAreNamed &&
      !isFirst &&
      !/\s/.test(content) &&
      !describes.test(column) &&
      !isLink.test(content) &&
      !ordinary.test(content);
    if (content && ((nameIsLeft && !describes.test(column)) || isBelowName || isInSection)) {
      found.push([start, start + cell.trimEnd().length]);
    } else {
      findValues(cell, keys, false).forEach(([from, to]) => found.push([start + from, start + to]));
    }
    nameIsLeft ||= isShort(content) && hasMatch(content, keys);
  });
  return found;
}

function isShort(text: string) {
  return countWords(text) <= 3;
}
