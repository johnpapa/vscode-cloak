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
const commentPattern = /^\s*(?:#|\/\/|;|--(?!-))/;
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

    const valueStart = options.keys ? findMatchingValue(text, options.keys) : findValue(text);
    if (valueStart < 0) {
      return;
    }
    const value = text.slice(valueStart).trim();
    const isBlock = opensBlock.test(value);
    if (!onlyPunctuation.test(value)) {
      hide(line, valueStart);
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

/** Where the value starts when every value is hidden, or -1 if there is nothing to hide. */
function findValue(text: string) {
  if (onlyPunctuation.test(text)) {
    return -1;
  }
  const indent = getIndent(text);
  const name = namePattern.exec(text.slice(indent))?.[0];
  if (!name) {
    return 0;
  }
  const end = indent + name.length;
  // A line that ends in = can be the end of a long encoded value
  return name.endsWith('=') && /^=*$/.test(text.slice(end).trim()) ? 0 : end;
}

/** Where the value of the first matching name starts, or -1 if no name matches. */
function findMatchingValue(text: string, keys: RegExp) {
  const match = keys.exec(text);
  if (!match) {
    return -1;
  }
  const from = match.index + match[0].length;
  const separator = (/^\s*</.test(text) ? /[=:>]/ : /=>|[=:]/).exec(text.slice(from));
  return separator ? from + separator.index + separator[0].length : -1;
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
