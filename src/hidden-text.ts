/**
 * Finds the text to hide in a file, line by line, without knowing its language.
 * When a line is unclear, it hides more rather than less.
 */

import { findQuote } from './find-quote';
import {
  findMatchingValue,
  getHeading,
  hasMatch,
  IFoundValue,
  matchesHeading,
  namesValueBelow,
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
  /** Leave lines without a clear name visible, such as notes, unless a name that matches is near. */
  showUnclear?: boolean;
}

// `"name":`, `name: ` or `name =`. A colon after a name without quotes needs a space or a quote
// after it, so that `https://` isn't taken for a name.
const namePattern =
  /^(?:"(?:\\.|[^"\\])*"\s*(?:=>|[:=])|'(?:\\.|[^'\\])*'\s*(?:=>|[:=])|[^\s"'`=:,{[(][^"'`=:]*(?:(?<=\s)=>|=|:(?=\s|$|["'])))/;
// The start of a comment, or XML text, can put a value in the name: `made-up # note: old`
const unclearName = /^[^"'].*(?:\s(?:#|\/\/|;|--)|[<>](?!$|=$))|^[<>]/;
// One word, such as `api.key`, also after words such as `export`. In `correct horse=made-up` or
// `login with made-up failed: timeout`, what comes first can be a value
const clearName =
  /^(?:(?:export|set|setx|env|arg|let|const|var|val|local|global|readonly|declare|typeset|static|final|public|private|protected|string|int|bool)\s+)*[^\s,;|&!%^()<>{}]+(?:\s*|[+?])(?:=>|[=:])$/i;
// A value of its own, such as `Server=a;Password=made-up`
const connectionString = /^[^;=:"']*=[^;=]*;\s*[\w ]+=/;
const xmlName = /^<[^\s<>]+\s+[^\s<>]+\s*=$/;
// Not `//registry.npmjs.org/:_authToken=` or `--password`, which hold values
const commentPattern = /^\s*(#+|\/\/(?!\S*\/:_?\w+\s*=)|;|--(?=\s|$))/;
// A line with only words, which isn't a clear name such as `password:`
const label = /^\s*[a-z][\w.-]*(?:(?: [\w.()-]+){0,4}\s*|(?: [\w.()-]+){1,4}\s*[:?])$/i;
// One word or text in quotes, such as `- east` or `"east",`
const listItem = /^\s*(?:- +)?(?:"[^"]*"|'[^']*'|[\w./@+-]+)\s*,?\s*$/;
// Where the value is when a line above has the name
const valueName = /^[\s"'{<,-]*(?:value|val|default|string|text|content|data)\b/i;
const onlyPunctuation = /^[\s{}[\](),;]*$/;
const opensBlock = /[{[(]\s*$/;
// A bracket at the end that isn't the last character of a password, or a list that goes on below
const opensBrackets = /(?:^|[\s{[(])[{[]$|^\($|^[{[(].*,$/;
const keyBlockStart = /-{4,5} ?BEGIN /;
const keyBlockEnd = /-{4,5} ?END /;
// Lines that can't hold what belongs to a name above: `<a b="c">`, `</a>`, `<a>b</a>`, `web {`, `---`
const otherLine =
  /^\s*(?:<\/?[^<>]*>|<([\w:.-]+)(?:\s[^<>]*)?>[^<>]*<\/\1>|\w+(?:\s+"[^"]*")*\s*\{|---|\.\.\.)\s*$/;
const windowsPath = /^(?:'.*|"(?:[a-z]:\\|\\\\).*)\\["'][\s;,)]*$/i;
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
  let inKeyBlock = false;
  let hideDeeperThan = -1;
  let countListMarks = true;
  // The rest is only for `keys`, where everything below a matching name is hidden
  const brackets: string[] = [];
  let openTag: { name: string; depth: number } | undefined;
  let headingIndent = -1;
  let expectsBracket = false;
  let hasPlainList = false; // The name above doesn't match, and its list goes on below
  let mayGoOn = false; // Until a line that is clearly about something else
  let valueIsBelow = false; // `name: API_KEY`, with `value: made-up` on a later line
  let labelIsAbove = false; // `API token`, with its value on the next line
  let previous = '';

  /** Looks for a value that goes on below, in a line that is hidden along with its name. */
  const follow = (text: string, line: number) => {
    const value = text.slice(findValue(text)?.valueStart ?? 0).trim();
    const heredoc = getHeredoc(value, line);
    const hereString = getHereString(value, line);
    closingQuote = hereString ? '' : getOpenQuote(value);
    if (hereString) {
      heredocEnd = hereString;
    } else if (!closingQuote && heredoc) {
      heredocEnd = heredoc;
    } else if (!closingQuote) {
      continues = value.endsWith('\\');
    }
    return value;
  };
  /** The word that ends a heredoc. Without a line for it, as in `1 << SHIFT`, it isn't one. */
  const getHeredoc = (value: string, line: number) => {
    const word = heredocPattern.exec(value)?.[1];
    return word && lastLines().text.get(word)! > line ? word : '';
  };
  /** The end of PowerShell text such as `@"`, when it has one. */
  const getHereString = (value: string, line: number) => {
    const quote = /@(["'])$/.exec(value)?.[1];
    return quote && lastLines().hereString.get(`${quote}@`)! > line ? `${quote}@` : '';
  };
  let last:
    | { text: Map<string, number>; tag: Map<string, number>; hereString: Map<string, number> }
    | undefined;
  /** The last line with a text, and the last one that closes a tag. */
  const lastLines = () => {
    if (!last) {
      last = { text: new Map(), tag: new Map(), hereString: new Map() };
      for (const [i, text] of lines.entries()) {
        last.text.set(text.trim(), i);
        last.hereString.set(text.trimStart().slice(0, 2), i);
        for (const [, tag] of text.matchAll(/<\/([^\s<>]+)/g)) {
          last.tag.set(tag, i);
        }
      }
    }
    return last;
  };

  const commentStarts = new Map<number, number>();
  let commentsReadTo = -1;
  /** Reads comments that follow each other as text of their own: `# token:` and `#   made-up`. */
  const readComments = (from: number) => {
    const inside: string[] = [];
    const marks: number[] = [];
    for (let i = from; i < lines.length && commentPattern.test(lines[i]); i++) {
      marks.push(commentPattern.exec(lines[i])![0].length);
      inside.push(lines[i].slice(marks[i - from]));
    }
    getHiddenParts(inside, { ...options, showUnclear: !options.hideComments }).forEach((part) =>
      commentStarts.set(from + part.line, part.start + marks[part.line]),
    );
    commentsReadTo = from + inside.length - 1;
  };

  lines.forEach((text, line) => {
    if (!text.trim()) {
      previous = '';
      return;
    }
    if (labelIsAbove) {
      hide(line, 0);
    }
    labelIsAbove = label.test(text) && (!keys || hasMatch(text, keys));
    const above = previous;
    previous = text;
    if (heredocEnd) {
      if (text.trim() === heredocEnd) {
        heredocEnd = '';
        labelIsAbove = false;
      } else if (/@$/.test(heredocEnd) && text.trimStart().startsWith(heredocEnd)) {
        hide(line, 0);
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

    if (inKeyBlock) {
      hide(line, 0);
      inKeyBlock = !keyBlockEnd.test(text);
      return;
    }

    const isComment = commentPattern.test(text);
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
      if (expectsBracket) {
        scanBrackets(text, brackets);
      }
      expectsBracket = false;
      return; // A bracket on its own line, which can open what belongs to the name above
    }

    if (keys && (isComment || asidePattern.test(text))) {
      if (isComment && line > commentsReadTo) {
        readComments(line);
      }
      const isNote = options.hideComments && /^\s*(?:\/\*|<!--)/.test(text);
      const asideStart = isNote ? 0 : findMatchingValue(text, keys)?.hideFrom;
      const start = isComment ? commentStarts.get(line) : asideStart;
      if (start !== undefined) {
        hide(line, start);
      }
      mayGoOn ||= isComment && hasMatch(text, keys); // `## Password`, with its value below it
      previous = above;
      return;
    }

    // A line stays visible only with a clear name. What follows a name that matches belongs to it,
    // until such a line
    if (keys) {
      if (heading || isOtherLine(text)) {
        mayGoOn = false;
        const value = text.slice(findValue(text)?.valueStart ?? text.length).trim();
        hasPlainList = onlyPunctuation.test(text) ? hasPlainList : /^[[{(]?$/.test(value);
      } else {
        const isInPlainList = hasPlainList && listItem.test(text) && !hasMatch(text, keys);
        if (mayGoOn) {
          follow(text, line);
        }
        if (mayGoOn || !(options.showUnclear || isInPlainList)) {
          hide(line, 0);
        }
      }
    }
    expectsBracket = false;
    hideDeeperThan = -1;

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
    let found = keys ? findMatchingValue(text, keys) : findValue(text);
    if (keys) {
      if (valueIsBelow && valueName.test(text)) {
        found = findValue(text);
        mayGoOn = true;
      } else if (hasMatch(text, keys)) {
        mayGoOn = true;
        valueIsBelow = namesValueBelow(text, keys);
      } else if (/^\s*(?:- |[}\]]|<\/|["'<]?(?:name|key)\b)/i.test(text)) {
        valueIsBelow = false;
      }
    }
    const beginsKey = keyBlockStart.exec(text);
    if (beginsKey && !keyBlockEnd.test(text)) {
      hide(line, Math.min(beginsKey.index, found?.hideFrom ?? text.length));
      inKeyBlock = !getOpenQuote(text.slice(found?.valueStart ?? 0).trim());
      if (inKeyBlock) {
        return;
      }
    }
    if (!found) {
      if (keys && mayGoOn) {
        follow(text, line);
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
    const heredoc = getHeredoc(value, line);
    const hereString = getHereString(value, line);
    if (hereString) {
      heredocEnd = hereString;
    } else if (quote) {
      closingQuote = quote;
    } else if (heredoc) {
      heredocEnd = heredoc;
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
      expectsBracket = true;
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
    connectionString.test(text) ||
    (!/^["']/.test(name) &&
      (unclearName.test(name) || !clearName.test(name)) &&
      !xmlName.test(name)) ||
    (name.endsWith('=') && endsEncodedValue(text, valueStart));
  return { hideFrom: isUnclear ? 0 : valueStart, valueStart };
}

/** Whether a line has its own name, or can't hold a value at all. */
function isOtherLine(text: string) {
  return onlyPunctuation.test(text) || otherLine.test(text) || findValue(text)!.hideFrom > 0;
}

/** Whether a line that has `=` just before `from` can be the end of a long encoded value. */
function endsEncodedValue(text: string, from: number) {
  const rest = text.slice(from).trim();
  return /^(?:[,;]|=+(?:[\s,;].*)?)?$/.test(rest) || (/^\s*- /.test(text) && /^#/.test(rest));
}

/** The quote that a value opens and doesn't close on the same line. */
function getOpenQuote(value: string): string {
  for (let i = 0; i < value.length; i++) {
    const quote = /^(?:"""|'''|["'`])/.exec(value.slice(i, i + 3))?.[0];
    if (/^\s(?:#|\/\/)/.test(value.slice(i, i + 3))) {
      return ''; // A quote in a comment doesn't count
    }
    // Not the one in `don't` or `5"`, but `b"""` is one
    if (quote && (quote.length > 1 || !/[\w\\]/.test(value[i - 1] ?? ''))) {
      const end = findQuote(value, quote, i + quote.length);
      if (end < 0) {
        // `'C:\temp\'` ends here
        return i === 0 && windowsPath.test(value) ? '' : quote;
      }
      i = end + quote.length - 1;
    }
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
