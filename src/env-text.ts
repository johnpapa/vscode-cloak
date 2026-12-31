import { findQuote } from './find-quote';
import { IHiddenPart } from './hidden-text';

/**
 * Finds the text to hide in a `.env` file, line by line.
 * When a line is unclear, it hides more rather than less.
 */

const namePattern = /^\s*(?:export\s+)?[\w.:[\]-]+\s*=/;
const keyBlockStart = /-----BEGIN /;
const keyBlockEnd = /-----END /;

export function getHiddenEnvParts(lines: string[], hideComments: boolean): IHiddenPart[] {
  const hidden: IHiddenPart[] = [];
  let closingQuote = '';
  let inKeyBlock = false;
  let continues = false;
  const closesBelow = findLastLines(lines);

  lines.forEach((text, line) => {
    let start = 0;
    if (closingQuote) {
      if (hasQuote(text, closingQuote)) {
        closingQuote = '';
      }
    } else if (continues) {
      continues = text.trimEnd().endsWith('\\');
    } else if (inKeyBlock) {
      inKeyBlock = !keyBlockEnd.test(text);
    } else if (/^\s*#/.test(text)) {
      if (!hideComments) {
        return;
      }
    } else {
      start = findValue(text);
      const value = text.slice(start).trim();
      const opening = /^\$?("{3}|'{3}|["'`])/.exec(value);
      const quote = opening?.[1];
      // `'C:\dir\'` ends here. In double quotes, \" ends the value only if nothing below does
      const endsInQuote = !!quote && value.length > opening![0].length && value.endsWith(quote);
      const isOpen =
        !!quote &&
        !hasQuote(value.slice(opening![0].length), quote) &&
        !(endsInQuote && (quote === "'" || closesBelow(quote) <= line));
      if (quote && isOpen) {
        closingQuote = quote;
      } else {
        inKeyBlock = keyBlockStart.test(value) && !keyBlockEnd.test(value);
        continues = !quote && value.endsWith('\\');
      }
    }

    const end = text.trimEnd().length;
    start += text.slice(start).search(/\S|$/);
    if (start < end) {
      hidden.push({ line, start, end });
    }
  });

  return hidden;
}

/** Where the value starts, or 0 when the line has no clear name. */
function findValue(text: string) {
  const name = namePattern.exec(text)?.[0] ?? '';
  // Only = after the name: the end of a long encoded value
  return /^=+(?:\s.*)?$/.test(text.slice(name.length).trim()) ? 0 : name.length;
}

/** Finds the last line that can close a value in some quotes. Looks once for each kind. */
function findLastLines(lines: string[]) {
  const found: Record<string, number> = {};
  return (quote: string) => {
    if (!(quote in found)) {
      let line = lines.length - 1;
      while (line >= 0 && !hasQuote(lines[line], quote)) {
        line--;
      }
      found[quote] = line;
    }
    return found[quote];
  };
}

function hasQuote(text: string, quote: string) {
  return findQuote(text, quote, 0) >= 0;
}
