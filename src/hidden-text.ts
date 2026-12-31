/**
 * Finds the text to hide in a file, line by line, without knowing its language.
 * When a line is unclear, it hides more rather than less.
 */

import { findQuote } from './find-quote';
import {
  findMatchingValue,
  getHeading,
  IFoundValue,
  isBareName,
  matchesHeading,
} from './matching-value';

/** The part of a line to hide, from `start` up to but not including `end`. */
export interface IHiddenPart {
  line: number;
  start: number;
  end: number;
}

export interface IHideOptions {
  /** Hide only the values of names that match. Without it, every value is hidden. */
  keys?: RegExp;
  hideComments: boolean;
}

// `"name":`, `name: ` or `name =`. A colon after a name without quotes needs a space or a quote
// after it, so that `https://` isn't taken for a name.
const namePattern =
  /^(?:"(?:\\.|[^"\\])*"\s*(?:=>|[:=])|'(?:\\.|[^'\\])*'\s*(?:=>|[:=])|[^\s"'`=:,{[(][^"'`=:]*(?:=>|=|:(?=\s|$|["'])))/;
// The start of a comment, or XML text, can put a value in the name: `made-up # note: old`
const unclearName = /^[^"'].*(?:\s(?:#|\/\/|;|--)|[<>](?!$|=$))|^[<>]/;
// `correct horse=made-up` is more likely a value than a name, unless it starts like a command
const unclearWords =
  /^(?!(?:export|set|setx|env|arg|let|const|var|local|readonly|declare|typeset|static|final|public|private)\s)[^"'\s]+\s[^=]*[^\s=+?:!]=$|^[^"'].*[!%^&;|].*[^\s=]=$/i;
const xmlName = /^<[^\s<>]+\s+[^\s<>]+\s*=$/;
// Not `//registry.npmjs.org/:_authToken=` or `--password=made-up`, which hold values
const commentPattern = /^\s*(?:#|\/\/(?!\S*\/:_?\w+\s*=)|;|--(?!-|[\w-]+=\S*\s*$))/;
const onlyPunctuation = /^[\s{}[\](),;]*$/;
const opensBlock = /[{[(]\s*$/;
// A bracket at the end that isn't the last character of a password, or a list that goes on below
const opensBrackets = /(?:^|[\s{[(])[{[]$|^\($|^[{[(].*,$/;
const heredocPattern = /<<[-~]?\s*["']?([A-Za-z_]\w*)/;
// Lines that can stand anywhere, so they don't end the block they are in: template tags and
// comments that end on the same line
const asidePattern =
  /^\s*(?:\/\*.*\*\/|<!--.*-->|(?:\{\{(?:(?!\}\}).)*\}\}\s*)+|\{%(?:(?!%\}).)*%\}|<%(?:(?!%>).)*%>)\s*$/;

export function getHiddenParts(lines: string[], options: IHideOptions): IHiddenPart[] {
  const { keys } = options;
  const hiddenFrom = new Map<number, number>();
  const hide = (line: number, start: number) =>
    hiddenFrom.set(line, Math.min(start, hiddenFrom.get(line) ?? start));

  // What the lines above say about the next line
  let closingQuote = '';
  let heredocEnd = '';
  let continues = false;
  let hideDeeperThan = -1;
  let countListMarks = true;
  // The rest is only for `keys`, where everything below a matching name is hidden
  const brackets: string[] = [];
  let openTag: { name: string; depth: number } | undefined;
  let headingIndent = -1;
  let expects: '' | 'bracket' | 'text' | 'more text' | 'one line of text' = '';
  let previous = '';
  let commentGoesOn = ''; // The quote, or the `\`, that a value in a comment needs to end

  /** Looks for a value that goes on below, in a line that is hidden along with its name. */
  const follow = (text: string, line: number) => {
    const value = text.slice(findValue(text)?.valueStart ?? 0).trim();
    const heredoc = heredocPattern.exec(value)?.[1];
    closingQuote = getOpenQuote(value);
    if (!closingQuote && heredoc && lastLines().text.get(heredoc)! > line) {
      heredocEnd = heredoc;
    } else if (!closingQuote) {
      continues = value.endsWith('\\');
    }
    return value;
  };
  let last: { text: Map<string, number>; tag: Map<string, number> } | undefined;
  /** The last line with a text, and the last one that closes a tag. */
  const lastLines = () => {
    if (!last) {
      last = { text: new Map(), tag: new Map() };
      for (const [i, text] of lines.entries()) {
        last.text.set(text.trim(), i);
        for (const [, tag] of text.matchAll(/<\/([^\s<>]+)/g)) {
          last.tag.set(tag, i);
        }
      }
    }
    return last;
  };

  lines.forEach((text, line) => {
    if (!text.trim()) {
      expects = expects === 'more text' ? '' : expects;
      previous = '';
      return;
    }
    const above = previous;
    previous = text;
    if (heredocEnd) {
      if (text.trim() === heredocEnd) {
        heredocEnd = '';
      } else {
        hide(line, 0);
      }
      return;
    }
    if (closingQuote) {
      hide(line, 0);
      const end = findQuote(text, closingQuote, 0);
      if (end >= 0) {
        const rest = text.slice(end + closingQuote.length);
        closingQuote = '';
        if (brackets.length) {
          scanBrackets(rest, brackets);
        }
      }
      return;
    }
    if (continues) {
      hide(line, 0);
      continues = text.trimEnd().endsWith('\\');
      return;
    }

    // With `keys`, `--set token=made-up` is an argument that holds a value
    const isComment = commentPattern.test(text) && !(keys && /^\s*--\S/.test(text));
    if (commentGoesOn && isComment) {
      hide(line, 0);
      const goesOn =
        commentGoesOn === '\\'
          ? text.trimEnd().endsWith('\\')
          : findQuote(text, commentGoesOn, 0) < 0;
      commentGoesOn = goesOn ? commentGoesOn : '';
      return;
    }
    commentGoesOn = '';
    if (brackets.length) {
      if (!isComment) {
        scanBrackets(text, brackets);
      }
      if (brackets.length) {
        hide(line, 0);
        if (!isComment) {
          follow(text, line);
        }
        return;
      }
      if (!onlyPunctuation.test(text)) {
        hide(line, 0);
      }
    }
    if (openTag) {
      openTag.depth += countTags(text, openTag.name);
      if (openTag.depth > 0) {
        hide(line, 0);
        return;
      }
      if (!/^\s*<\/[^<]*$/.test(text)) {
        hide(line, 0);
      }
      openTag = undefined;
    }
    const listMark = text.search(/\S/);
    const indent = getIndent(text);
    const heading = keys && getHeading(text);
    if (headingIndent >= 0) {
      if (listMark > headingIndent || (listMark === headingIndent && !heading)) {
        hide(line, 0);
        const value = isComment ? '' : follow(text, line);
        if (opensBrackets.test(value)) {
          scanBrackets(value, brackets); // What looks like a heading can be part of a list
        }
        return;
      }
      headingIndent = -1;
    }

    if (hideDeeperThan >= 0 && (countListMarks ? indent : listMark) > hideDeeperThan) {
      hide(line, 0);
      if (keys && !isComment) {
        follow(text, line);
      }
      return;
    }
    if (hideDeeperThan >= 0 && indent === hideDeeperThan && onlyPunctuation.test(text)) {
      if (expects === 'bracket' || expects === 'text') {
        scanBrackets(text, brackets);
      }
      expects = '';
      return; // A bracket on its own line, which can open what belongs to the name above
    }

    if (keys && (isComment || asidePattern.test(text))) {
      const mention = findMatchingValue(text, keys);
      if (mention) {
        hide(line, mention.hideFrom);
        const value = text.slice(skipQuoted(text, mention.valueStart)).trim();
        commentGoesOn = getOpenQuote(value) || (value.endsWith('\\') ? '\\' : '');
      }
      previous = above;
      return; // It says nothing about the lines below, unless they are the same comment
    }

    // `password:` with its value right below it, without spaces before it
    const isText =
      expects.endsWith('text') &&
      !heading &&
      !onlyPunctuation.test(text) &&
      !/^\s*---/.test(text) &&
      findValue(text)?.hideFrom === 0;
    const isLast = expects === 'one line of text';
    expects = isText && !isLast ? 'more text' : '';
    if (isText) {
      hide(line, 0);
    } else {
      hideDeeperThan = -1;
    }

    if (isComment) {
      if (options.hideComments) {
        hide(line, 0);
      }
      return;
    }

    if (keys && heading && matchesHeading(heading, keys)) {
      // A list in a list looks the same: `["token"]`
      const isInList = /[[{(,:]\s*$/.test(above) && (listMark > 0 || /^["']/.test(heading));
      headingIndent = isInList ? -1 : listMark;
    }
    const found = keys ? findMatchingValue(text, keys) : findValue(text);
    if (!found) {
      if (isText) {
        follow(text, line);
      }
      if (keys && isBareName(text, keys)) {
        expects = 'one line of text'; // `"--password",` in a list with one argument on each line
      }
      return;
    }
    const { hideFrom, valueStart } = found;
    if (!onlyPunctuation.test(text.slice(hideFrom))) {
      hide(line, hideFrom);
    }

    // The value may go on below this line
    const value = text.slice(keys ? skipQuoted(text, valueStart) : valueStart).trim();
    const quote = getOpenQuote(value);
    const heredoc = heredocPattern.exec(value);
    if (quote) {
      closingQuote = quote;
    } else if (heredoc) {
      heredocEnd = heredoc[1];
    } else if (value.endsWith('\\')) {
      continues = true;
    } else if (keys || (value && !opensBlock.test(value))) {
      // Text without a name can go on right below its list mark
      countListMarks = valueStart > 0;
      hideDeeperThan = countListMarks ? indent : listMark;
    }
    if (!keys) {
      return;
    }
    if (/^\s*</.test(text)) {
      const tag = getOpenTag(text, valueStart);
      openTag = tag && lastLines().tag.get(tag.name)! > line ? tag : undefined;
    } else if (opensBrackets.test(value)) {
      scanBrackets(value, brackets);
    } else if (!value) {
      expects = /:["'`\s]*$/.test(text) ? 'text' : 'bracket';
    }
  });

  return [...hiddenFrom]
    .map(([line, from]) => ({
      line,
      start: from + lines[line].slice(from).search(/\S|$/),
      end: lines[line].trimEnd().length,
    }))
    .filter(({ start, end }) => start < end);
}

/** The value when every value is hidden, if there is one. */
function findValue(text: string): IFoundValue | undefined {
  if (onlyPunctuation.test(text)) {
    return undefined;
  }
  const indent = getIndent(text);
  const name = namePattern.exec(text.slice(indent))?.[0];
  if (!name) {
    return { hideFrom: 0, valueStart: 0 };
  }
  const valueStart = indent + name.length;
  const isUnclear =
    ((unclearName.test(name) || unclearWords.test(name)) && !xmlName.test(name)) ||
    (name.endsWith('=') && endsEncodedValue(text, valueStart));
  return { hideFrom: isUnclear ? 0 : valueStart, valueStart };
}

/** Whether a line that has `=` just before `from` can be the end of a long encoded value. */
function endsEncodedValue(text: string, from: number) {
  const rest = text.slice(from).trim();
  return /^(?:[,;]|=+(?:[\s,;].*)?)?$/.test(rest) || (/^\s*- /.test(text) && /^#/.test(rest));
}

/** The quote that a value opens and doesn't close on the same line. */
function getOpenQuote(value: string): string {
  // The letters are for `b"""` and the like
  const start = /^(?:[\w@$]{0,3}(?:"""|''')|["'`])/.exec(value)?.[0];
  if (start) {
    const quote = /"""|'''|["'`]$/.exec(start)![0];
    return findQuote(value, quote, start.length) < 0 ? quote : '';
  }
  // `dedent("""`
  const inside = /"""|'''/.exec(value);
  if (inside) {
    const from = inside.index + 3;
    const end = findQuote(value, inside[0], from);
    return end < 0 ? inside[0] : getOpenQuote(value.slice(end + 3));
  }
  return '';
}

/** Moves past the quoted text that `from` is in, such as in `"Enter token:"`. */
function skipQuoted(text: string, from: number) {
  for (let i = 0; i < from; i++) {
    if (/["`]/.test(text[i]) || (text[i] === "'" && !/\w/.test(text[i - 1] ?? ''))) {
      const end = findQuote(text, text[i], i + 1);
      if (end < 0) {
        return from;
      }
      if (end >= from) {
        return end + 1;
      }
      i = end;
    }
  }
  return from;
}

const closers: Record<string, string> = { '{': '}', '[': ']', '(': ')' };

/** Adds the brackets that a line opens to `open`, and takes off the ones it closes. */
function scanBrackets(text: string, open: string[]) {
  const unclosed = new Set<string>();
  for (let i = 0; i < text.length; i++) {
    const character = text[i];
    if (/["'`]/.test(character)) {
      if (unclosed.has(character)) {
        continue;
      }
      const quote = /^(?:"""|''')/.exec(text.slice(i, i + 3))?.[0] ?? character;
      const end = findQuote(text, quote, i + quote.length);
      if (end >= 0) {
        i = end + quote.length - 1;
      } else if (quote.length > 1) {
        return;
      } else {
        unclosed.add(quote);
      }
    } else if (text.startsWith('/*', i)) {
      const end = text.indexOf('*/', i + 2);
      i = end < 0 ? text.length : end + 1;
    } else if (/^\s(?:#|\/\/)/.test(text.slice(i, i + 3))) {
      return; // A bracket in a comment doesn't count
    } else if (closers[character]) {
      open.push(closers[character]);
    } else if (character === open[open.length - 1]) {
      open.pop();
    }
  }
}

/** The tag around a value, when it closes on a later line. */
function getOpenTag(text: string, valueStart: number) {
  const name = /^<([^\s<>/!?]+)/.exec(text.slice(text.lastIndexOf('<', valueStart - 1)))?.[1];
  // These HTML tags are never closed
  const isEmpty = /^(?:br|hr|img|input|link|meta)$/i.test(name ?? '');
  const depth = name && !isEmpty ? countTags(text, name) : 0;
  return name && depth > 0 ? { name, depth } : undefined;
}

/** How many tags with this name a line opens, less the ones it closes. */
function countTags(text: string, name: string) {
  let depth = 0;
  for (const [, slash, tag, end] of text.matchAll(/<(\/?)([^\s<>/]+)[^<>]*?(\/?)>/g)) {
    if (tag === name && !end) {
      depth += slash ? -1 : 1;
    }
  }
  return depth;
}

/** The column where the text starts, after any `- ` that marks a list item. */
function getIndent(text: string) {
  return /^\s*(?:- +)*/.exec(text)![0].length;
}
