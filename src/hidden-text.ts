/**
 * Finds the text to hide in a file, line by line, without knowing its language.
 * When a line is unclear, it hides more rather than less.
 */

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
const xmlName = /^<[^\s<>]+\s+[^\s<>]+\s*=$/;
// Not `//registry.npmjs.org/:_authToken=` or `--password=made-up`, which hold values
const commentPattern = /^\s*(?:#|\/\/(?!\S*\/:_?\w+\s*=)|;|--(?!-|[\w-]+=\S*\s*$))/;
const onlyPunctuation = /^[\s{}[\](),;]*$/;
const opensBlock = /[{[(]\s*$/;
const quotePattern = /^(?:"""|'''|["'`])/;
const heredocPattern = /<<[-~]?\s*["']?([A-Za-z_]\w*)/;

export function getHiddenParts(lines: string[], options: IHideOptions): IHiddenPart[] {
  const hidden: IHiddenPart[] = [];
  const hide = (line: number, start: number) => {
    const end = lines[line].trimEnd().length;
    start += lines[line].slice(start).search(/\S|$/);
    if (start < end) {
      hidden.push({ line, start, end });
    }
  };

  // What the lines above say about the next line
  let closingQuote = '';
  let heredocEnd = '';
  let continues = false;
  let hideDeeperThan = -1;
  let countListMarks = true;

  lines.forEach((text, line) => {
    if (!text.trim()) {
      return;
    }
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
      if (findQuote(text, closingQuote, 0) >= 0) {
        closingQuote = '';
      }
      return;
    }
    if (continues) {
      hide(line, 0);
      continues = text.trimEnd().endsWith('\\');
      return;
    }

    const listMark = text.search(/\S/);
    const indent = getIndent(text);
    if (hideDeeperThan >= 0 && (countListMarks ? indent : listMark) > hideDeeperThan) {
      hide(line, 0);
      return;
    }
    if (hideDeeperThan >= 0 && indent === hideDeeperThan && onlyPunctuation.test(text)) {
      return; // A bracket on its own line, which can open what belongs to the name above
    }
    hideDeeperThan = -1;

    if (!options.keys && commentPattern.test(text)) {
      if (options.hideComments) {
        hide(line, 0);
      }
      return;
    }

    const found = options.keys ? findMatchingValue(text, options.keys) : findValue(text);
    if (!found) {
      return;
    }
    const { hideFrom, valueStart } = found;
    const value = text.slice(valueStart).trim();
    const isBlock = opensBlock.test(value);
    if (!onlyPunctuation.test(text.slice(hideFrom))) {
      hide(line, hideFrom);
    }

    // The value may go on below this line
    const quote = quotePattern.exec(value)?.[0] ?? '';
    const heredoc = heredocPattern.exec(value);
    if (quote && findQuote(value, quote, quote.length) < 0) {
      closingQuote = quote;
    } else if (heredoc) {
      heredocEnd = heredoc[1];
    } else if (value.endsWith('\\')) {
      continues = true;
    } else if (options.keys || (value && !isBlock)) {
      // Text without a name can go on right below its list mark
      countListMarks = valueStart > 0;
      hideDeeperThan = countListMarks ? indent : listMark;
    }
  });

  return hidden;
}

interface IFoundValue {
  /** Where to start hiding. It can be before the value, when the line is unclear. */
  hideFrom: number;
  /** Where the value starts, to tell whether it goes on below. */
  valueStart: number;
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
    (unclearName.test(name) && !xmlName.test(name)) ||
    (name.endsWith('=') && endsEncodedValue(text, valueStart));
  return { hideFrom: isUnclear ? 0 : valueStart, valueStart };
}

/** Whether a line that has `=` just before `from` can be the end of a long encoded value. */
function endsEncodedValue(text: string, from: number) {
  const rest = text.slice(from).trim();
  return /^(?:[,;]|=+(?:[\s,;].*)?)?$/.test(rest) || (/^\s*- /.test(text) && /^#/.test(rest));
}

/** The value of the first name that matches, if there is one. */
function findMatchingValue(text: string, keys: RegExp): IFoundValue | undefined {
  const match = keys.exec(text);
  if (!match) {
    return undefined;
  }
  const isXml = /^\s*</.test(text);
  const from = match.index + match[0].length;
  const separator = (isXml ? /[=:>]/ : /=>|[=:]/).exec(text.slice(from));
  const valueStart = separator ? from + separator.index + separator[0].length : -1;
  // In XML the value can come first: `<add value="made-up" key="password" />`
  const earlier = isXml && /=\s*(?:"[^"]*"|'[^']*')/.exec(text.slice(0, match.index));
  if (earlier) {
    return { hideFrom: earlier.index + 1, valueStart: Math.max(valueStart, earlier.index + 1) };
  }
  return separator ? { hideFrom: valueStart, valueStart } : undefined;
}

function findQuote(text: string, quote: string, from: number) {
  for (let i = from; i < text.length; i++) {
    if (text[i] === '\\') {
      i++;
    } else if (text.startsWith(quote, i)) {
      return i;
    }
  }
  return -1;
}

/** The column where the text starts, after any `- ` that marks a list item. */
function getIndent(text: string) {
  return /^\s*(?:- +)*/.exec(text)![0].length;
}
