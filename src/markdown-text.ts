import { findTokens, joinParts, Range } from './find-tokens';
import { getHiddenParts, IHiddenPart } from './hidden-text';
import { hasMatch } from './matching-value';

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
const assignment = /([\w.-]+)["'`]?=(?!=|>)("[^"]*"?|'[^']*'?|[^\s"'`&)<>|]+)/g;
const flagWithValue = /(--?[\w-]+)\s+([^\s"'`-][^\s"'`]*|"[^"]*"|'[^']*')/g;
const isLink = /:\/\/|^<*[\w.+-]+@[\w-]+\.[\w.]+>*$|\]\(|^#[\w-]+$/;
const wordAfter = /^["'`*_]*(?:\s*(?:is|was|are|to|as)\b:?|\s*[-\u2013\u2014]+>?|\s*=>?)?\s+/i;
// `The token is required` is no value
const ordinary =
  /^(?:(?:not|now|also|always|never|only|then)\s+)*(?:is|are|was|were|a|an|the|your|required|optional|used|unused|needed|missing|invalid|valid|empty|wrong|correct|set|unset|stored|saved|sent|hidden|visible|expired|generated|created|encrypted|shown|supported|deprecated|public|private|secret|safe|unique|available|enabled|disabled|there|here|ok|yes|no|true|false|null|undefined|string|number|boolean)\b/i;
const settingsLanguage = /^\s*\{?\.?(?:ya?ml|jsonc?|json5|toml|xml|hcl|tf|terraform)\b/i;
const describes =
  /desc|type|required|optional|meaning|note|purpose|detail|explan|about|what|usage|use|comment|support|status/i;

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
  let valueIsNext = false; // Below `API key` or `The password is:`
  let columns: string[] | undefined;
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

    const [, mark, info] = fence.exec(text) ?? [];
    if (mark && !(mark[0] === '`' && info.includes('`'))) {
      let end = line + 1;
      const close = new RegExp(`^[\\s>]*\\${mark[0]}{${mark.length},}\\s*$`);
      while (end < lines.length && !close.test(lines[end])) {
        end++;
      }
      hideCode(line + 1, end, settingsLanguage.test(info));
      const code = lines.slice(line + 1, end).filter((inside) => inside.trim());
      if ((valueIsNext || sectionLevel) && code.length === 1 && !/\s/.test(code[0].trim())) {
        hide(lines.indexOf(code[0], line + 1), 0); // Only the value, on its own
      }
      valueIsNext = false;
      line = end;
      continue;
    }

    const heading = headingLine.exec(text);
    const isTitle = !heading && /\w/.test(text) && underline.test(lines[line + 1] ?? '');
    if (heading || isTitle) {
      const level = heading ? heading[1].length : /=/.test(lines[line + 1]) ? 1 : 2;
      const matches = hasMatch(text, keys);
      if (matches || level <= sectionLevel) {
        sectionLevel = matches && isShort(trimMarks(heading ? heading[2] : text)) ? level : 0;
      }
      valueIsNext = false;
      columns = undefined;
      findValues(text, keys, true).forEach(([start, end]) => hide(line, start, end));
      continue;
    }

    if (text.includes('|') && (columns || tableRule.test(lines[line + 1] ?? ''))) {
      if (!columns) {
        columns = splitCells(text).map(([start, end]) => trimMarks(text.slice(start, end)));
        line++; // The line below the names of the columns
      } else {
        findCells(text, columns, keys).forEach(([start, end]) => hide(line, start, end));
      }
      continue;
    }
    columns = undefined;

    const found = findValues(text, keys, false);
    found.forEach(([start, end]) => hide(line, start, end));
    const content = trimMarks(text);
    const words = content.split(/\s+/);
    if (valueIsNext && words.length <= 3 && !isLink.test(content)) {
      hide(line, 0);
    } else if (sectionLevel) {
      findInSection(text, content).forEach(([start, end]) => hide(line, start, end));
    }
    const isLabel = words.length <= 6 ? /:$/.test(content) : /\b(?:is|are)\s*:$/i.test(content);
    valueIsNext =
      !found.length && hasMatch(content, keys) && (isLabel || isShortLabel(text, content));
  }
  return joinParts(hidden);
}

function trimMarks(text: string) {
  return text.replace(marksAround, '');
}

/** `API key` on a line of its own, which isn't a sentence or a list item. */
function isShortLabel(text: string, content: string) {
  return !/^\s*(?:[-+*]|\d+[.)])\s/.test(text) && /^[\w-]+(?:\s[\w-]+){0,2}$/.test(content);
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
  for (const match of text.matchAll(assignment)) {
    if (hasMatch(match[1], keys)) {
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
  for (const { index } of text.matchAll(/:(?=[\s"'`*_]|$)/g)) {
    const before = text.slice(0, index);
    const label = trimMarks(before.slice(before.search(/[^.;,!?(|]*$/)));
    if (label.split(/\s+/).length <= 4 && hasMatch(label, keys)) {
      const end = text.trimEnd().length;
      const start = index + 1 + /^[\s*_]*/.exec(text.slice(index + 1))![0].length;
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
  const isShort = trimMarks(text).split(/\s+/).length <= 3;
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
      (isShort && isLastWord && !ordinary.test(rest) && !hasMatch(next, keys) && !isLink.test(next))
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
function findCells(text: string, columns: string[], keys: RegExp): Range[] {
  const found: Range[] = [];
  let nameIsLeft = false;
  splitCells(text).forEach(([start, end], i) => {
    const cell = text.slice(start, end);
    const content = trimMarks(cell);
    const column = columns[i] ?? '';
    const isFirst = !text.slice(0, start).replace(/[|>\s]/g, '');
    const isBelowName = !isFirst && isShort(column) && hasMatch(column, keys);
    if (content && ((nameIsLeft && !describes.test(column)) || isBelowName)) {
      found.push([start, start + cell.trimEnd().length]);
    } else {
      findValues(cell, keys, false).forEach(([from, to]) => found.push([start + from, start + to]));
    }
    nameIsLeft ||= isShort(content) && hasMatch(content, keys);
  });
  return found;
}

function isShort(text: string) {
  return text.split(/\s+/).length <= 3;
}
