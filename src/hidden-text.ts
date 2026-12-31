/**
 * Finds the text to hide in a file, line by line, without knowing its language.
 * When a line is unclear, it hides more rather than less.
 */

import { findTokens, joinParts } from './find-tokens';
import { findQuote } from './find-quote';
import {
  findMatchingValue,
  getHeading,
  hasMatch,
  IFoundValue,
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
  /** Leave lines without a clear name visible, such as notes, unless a name that matches is near. */
  showUnclear?: boolean;
  /**
   * Every line stands alone, as in code and in `listen 80;`. Only a name without a value goes on
   * below it.
   */
  eachLine?: boolean;
  /** How many comment marks were taken off, as in `# # password: made-up`. */
  depth?: number;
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
const commentPattern = /^\s*(#(?!#*(?:define\s|vso\[))#*|\/\/(?!\S*\/:_?\w+\s*=)|;|--(?=\s|$))/;
const allCommentMarks = /^(?:\s*(?:#|\/\/|;|--(?=\s|$)))*/;
// A line with only words, which isn't a clear name such as `password:`
const label = /^\s*[a-z][\w.-]*(?:(?: [\w.()-]+){0,4}\s*|(?: [\w.()-]+){1,4}\s*[:?])$/i;
// One word or text in quotes, such as `- east` or `"east",`
const listItem = /^\s*(?:- +)?(?:"[^"]*"|'[^']*'|[\w./@+-]+)\s*,?\s*$/;
// Names on one line for a value on another: `"ParameterKey": "DB_PASSWORD"`, then
// `"ParameterValue": "made-up"`
const nameOfName = /(?:name|key|id|label|variable|parameter)$/i;
const nameOfValue =
  /(?:value|result|val|default|example|string|text|content|data|current|initial)s?$(?<!metadata)/i;
const onlyPunctuation = /^[\s{}[\](),;]*$/;
const opensPlainBlock = /^(?:[[(]|[|>][+-]?\d?[+-]?)?$/;
// A line of a certificate or an encrypted value
const encodedLine = /^\s*(?=\S*\d)[\w+/=]{16,}\s*$/;
// `function getToken(id) {` and `class TokenStore {`
const startOfCode =
  /^\s*(?:(?:export|default|public|private|protected|internal|abstract|final|static|sealed|partial|data|pub)\s+)*(?:class|interface|struct|enum|trait|impl|namespace)\s[^"'`=:]*[{:]\s*$|^[^"'`=]*\([^"'`=]*\)\s*(?:=>|->[^"'`=]*)?\s*[{:]\s*$/;
const opensBlock = /[{[(]\s*$/;
// A bracket at the end that isn't the last character of a password, or a list that goes on below
const opensBrackets = /(?:^|[\s{[(])[{[]$|^\($|^[{[(].*,$|(?:^|[\s.])[a-z_]\w*\($/i;
const keyBlockStart = /-{4,5} ?BEGIN /;
const keyBlockEnd = /-{4,5} ?END /;
// Lines that can't hold what belongs to a name above: `<a b="c">`, `</a>`, `<a>b</a>`, `web {`, `---`
const otherLine =
  /^\s*(?:<\/?[^<>]*>|<([\w:.-]+)(?:\s[^<>]*)?>[^<>]*<\/\1>|\w+(?:\s+"[^"]*")*\s*\{|---|\.\.\.)\s*$/;
const heredocClose = /(?<=\w)[\s;,)\]]+$/; // `EOT;`
// `= "`, `@"` and `r#"`, but not `don't`, `5"` or `ab$"`
const beforeQuote = /(?:^|[\s([{=:,+|&?!<>])[$@#\-r]{0,3}$/;
const windowsPath = /^(?:'.*|"(?:[a-z]:\\|\\\\).*)\\["'][\s;,)]*$/i;
const heredocPattern = /<<[-~<]?\s*["']?([A-Za-z_]\w*)/;
// Lines that can stand anywhere, so they don't end the block they are in: template tags and
// comments that end on the same line
const asidePattern =
  /^\s*(?:\/\*.*\*\/|<!--.*-->|(?:\{\{(?:(?!\}\}).)*\}\}\s*)+|\{%(?:(?!%\}).)*%\}|<%(?:(?!%>).)*%>)\s*$/;

/** For `nginx.conf` and other files with lines such as `listen 80;`, where a name needs no `:`. */
export function getHiddenConfParts(lines: string[], options: IHideOptions): IHiddenPart[] {
  const tokens = lines.flatMap((text, line) =>
    findTokens(text).map(([start, end]) => ({ line, start, end })),
  );
  const parts = getHiddenParts(lines, { ...options, showUnclear: true, eachLine: true });
  return joinParts([...parts, ...tokens]);
}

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
  let plainBlockAt = -1; // The column of `run: |` or `list:`, a clear name that doesn't match
  let blockHasText = false; // Below the name that matches
  let plainValueAt = -1; // The column of `region: east`, so deeper text can belong to a line above
  let mayGoOn = false; // Until a line that is clearly about something else
  let namedAt = -1; // The column of `name: API_KEY`, with `value: made-up` on a later line
  let namedBy = '';
  let hidesNextTag = false; // `<key>Password</key>`, with any tag below it
  let labelIsAbove = false; // `API token`, with its value on the next line
  let previous = '';

  /** A quote or a `\` can be a mistake, so a block that starts in the text after it still counts. */
  const noteBlock = (text: string) => {
    if (!keys) {
      return;
    }
    const heading = getHeading(text);
    const found = findValue(text);
    if (heading && matchesHeading(heading, keys)) {
      headingIndent = text.search(/\S/);
    } else if (opensNamedBlock(text) && hasMatch(text, keys)) {
      hideDeeperThan = getIndent(text); // `variable "db_password" {`
      countListMarks = true;
      mayGoOn = true;
    } else if (found?.hideFrom && /^[[{(|>]?$/.test(text.slice(found.valueStart).trim())) {
      if (hasMatch(text.slice(0, found.valueStart), keys)) {
        hideDeeperThan = getIndent(text);
        countListMarks = true;
        mayGoOn = true;
        scanBrackets(text.slice(found.valueStart), brackets);
      }
    } else if (hasMatch(splitLine(text).value, keys)) {
      namedAt = text.search(/\S/);
      namedBy = splitLine(text).name;
    }
  };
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
  /** The same for text whose name doesn't match, so that where it ends isn't taken for a start. */
  const followText = (text: string, line: number) => {
    const value = text.slice(findValue(text)?.valueStart ?? 0).trim();
    const quote = getOpenQuote(value);
    heredocEnd = getHereString(value, line);
    if (heredocEnd) {
      return;
    }
    if (quote && (quote.length > 1 || quote === '`' || /^[$@#\w]{0,3}["']/.test(value))) {
      closingQuote = lastLines().quote(quote) > line ? quote : '';
    }
  };
  /** `"value": "made-up"` can also come before `"name": "API_KEY"`. */
  const hideValuesAbove = (line: number) => {
    const indent = getIndent(lines[line]);
    let lineBelow = line; // The first line below that isn't part of a longer value
    for (let i = line; i > Math.max(0, line - 200) && !startsItem(lines[i], indent);) {
      i--;
      const above = lines[i];
      const column = getIndent(above);
      if (!above.trim() || column > indent || /^\s*[\])}]+,?\s*$/.test(above)) {
        continue;
      }
      if (column < indent || onlyPunctuation.test(above) || lineBelow < line - 100) {
        return;
      }
      if (nameOfValue.test(splitLine(above).name)) {
        hide(i, findValue(above)!.hideFrom);
        for (let below = i + 1; below < lineBelow; below++) {
          if (!onlyPunctuation.test(lines[below])) {
            hide(below, 0);
          }
        }
      }
      lineBelow = i;
    }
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
    | {
        text: Map<string, number>;
        tag: Map<string, number>;
        hereString: Map<string, number>;
        quote: (quote: string) => number;
      }
    | undefined;
  /** The last line with a text, and the last one that closes a tag. */
  const lastLines = () => {
    if (!last) {
      const quotes = new Map<string, number>();
      const quote = (mark: string) => {
        if (!quotes.has(mark)) {
          let i = lines.length - 1;
          while (i >= 0 && !lines[i].includes(mark)) {
            i--;
          }
          quotes.set(mark, i);
        }
        return quotes.get(mark)!;
      };
      last = { text: new Map(), tag: new Map(), hereString: new Map(), quote };
      for (const [i, text] of lines.entries()) {
        last.text.set(text.trim().replace(heredocClose, ''), i);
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
  let nextLine = -1; // The first line after the comments that is no comment
  let isInBlock = false;
  /** Reads comments that follow each other as text of their own: `# token:` and `#   made-up`. */
  const readComments = (from: number) => {
    const inside: string[] = [];
    const marks: number[] = [];
    const depth = (options.depth ?? 0) + 1;
    const pattern = depth < 4 ? commentPattern : allCommentMarks;
    for (let i = from; i < lines.length && commentPattern.test(lines[i]); i++) {
      marks.push(pattern.exec(lines[i])![0].length);
      inside.push(lines[i].slice(marks[i - from]));
    }
    getHiddenParts(inside, { ...options, depth, showUnclear: !options.hideComments }).forEach(
      (part) => commentStarts.set(from + part.line, part.start + marks[part.line]),
    );
    commentsReadTo = from + inside.length - 1;
    // Comments at the start of a line can stand in the middle of a block
    nextLine = Math.max(nextLine, commentsReadTo + 1);
    while (
      nextLine < lines.length &&
      (!lines[nextLine].trim() || commentPattern.test(lines[nextLine]))
    ) {
      nextLine++;
    }
    isInBlock =
      hideDeeperThan >= 0 && nextLine < lines.length && getIndent(lines[nextLine]) > hideDeeperThan;
  };

  const getCommentStart = (text: string, line: number) => {
    const mark = commentPattern.exec(text)![0];
    const inside = text.slice(mark.length);
    // Where the line began before an editor put `#` in front of it
    const before = mark.length - mark.trimStart().length + inside.search(/\S|$/);
    if (isInBlock || (hideDeeperThan >= 0 && before > Math.max(hideDeeperThan, 1))) {
      return mark.length;
    }
    const start = commentStarts.get(line);
    // `# value: made-up`, below `name: API_KEY`
    return namedAt >= 0 && nameOfValue.test(splitLine(inside).name)
      ? Math.min(start ?? text.length, mark.length + findValue(inside)!.hideFrom)
      : start;
  };
  const secretData = keys ? getSecretData(lines, keys) : new Set<number>();

  lines.forEach((text, line) => {
    if (!text.trim()) {
      previous = '';
      continues = false;
      return;
    }
    if (labelIsAbove) {
      hide(line, 0);
    }
    labelIsAbove =
      label.test(text) &&
      (!keys ||
        (hasMatch(text, keys) &&
          (!options.eachLine ||
            (isLabel(text, lines[line + 1]) && !findMatchingValue(text, keys)))));
    const above = previous;
    previous = text;
    if (heredocEnd) {
      if (text.trim().replace(heredocClose, '') === heredocEnd) {
        heredocEnd = '';
        labelIsAbove = false;
      } else if (/@$/.test(heredocEnd) && text.trimStart().startsWith(heredocEnd)) {
        hide(line, 0);
        heredocEnd = '';
      } else {
        hide(line, 0);
        noteBlock(text);
      }
      return;
    }
    if (closingQuote) {
      hide(line, 0);
      noteBlock(text);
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
      noteBlock(text);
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
      if (options.eachLine) {
        mayGoOn = false; // The block ends here
        hideDeeperThan = -1;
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
      blockHasText = true;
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

    if (keys && ((!isComment && indent <= plainBlockAt) || hasMatch(text, keys))) {
      plainBlockAt = -1; // Below a name that matches, even in a comment, unclear text is hidden again
    }
    if (keys && (isComment || asidePattern.test(text))) {
      if (isComment && line > commentsReadTo) {
        readComments(line);
      }
      const isNote = options.hideComments && /^\s*(?:\/\*|<!--)/.test(text);
      const asideStart = isNote ? 0 : findMatchingValue(text, keys)?.hideFrom;
      const start = isComment ? getCommentStart(text, line) : asideStart;
      if (start !== undefined) {
        // Right below `password:`, this can be a value that starts with `#`
        hide(line, mayGoOn && /^\s*(?:#|\/\/|;)[^\s#/;]/.test(text) ? 0 : start);
      }
      mayGoOn ||= isComment && hasMatch(text, keys) && (!options.eachLine || isLabel(text)); // `## Password`, with its value below it
      previous = above;
      return;
    }

    // A line stays visible only with a clear name. What follows a name that matches belongs to it,
    // until such a line
    let staysInBlock = false;
    if (keys) {
      if (heading || isOtherLine(text)) {
        mayGoOn = false;
        const value = text.slice(findValue(text)?.valueStart ?? text.length).trim();
        hasPlainList = onlyPunctuation.test(text) ? hasPlainList : /^[[{(]?$/.test(value);
        if (plainBlockAt < 0 && opensPlainBlock.test(value) && !hasMatch(text, keys)) {
          plainBlockAt = onlyPunctuation.test(text) || heading ? -1 : indent;
        }
        plainValueAt = opensPlainBlock.test(value) ? -1 : indent;
      } else {
        // The text below `run: |` is its value, just as in `run: npm test`
        const isInPlainBlock =
          plainBlockAt >= 0 &&
          (plainValueAt < 0 || indent <= plainValueAt) &&
          !encodedLine.test(text);
        const isInPlainList =
          (isInPlainBlock || (hasPlainList && listItem.test(text))) && !hasMatch(text, keys);
        staysInBlock = hideDeeperThan >= 0;
        if (mayGoOn) {
          follow(text, line);
        }
        if (options.eachLine && mayGoOn && blockHasText) {
          mayGoOn = false;
          staysInBlock = false;
        } else if (mayGoOn || !(options.showUnclear || isInPlainList)) {
          hide(line, 0);
          if (options.eachLine) {
            mayGoOn = hasMatch(text, keys); // The value was on this line
            staysInBlock = false;
          }
        }
      }
    }
    expectsBracket = false;
    if (!staysInBlock) {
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
    if (options.eachLine && startOfCode.test(text)) {
      return;
    }
    let found = keys ? findMatchingValue(text, keys) : findValue(text);
    if (keys) {
      const { name, value } = splitLine(text);
      if (listMark < namedAt || (listMark === namedAt && /^\s*(?:- |---)/.test(text))) {
        namedAt = -1;
      }
      if (hasMatch(text, keys)) {
        mayGoOn = !options.eachLine || (!found && isLabel(text, lines[line + 1]));
        blockHasText = false;
      }
      if (hidesNextTag) {
        hide(line, 0);
        found = { hideFrom: 0, valueStart: text.indexOf('>') + 1 };
      } else if ((namedAt >= 0 && nameOfValue.test(name)) || secretData.has(line)) {
        found = findValue(text);
        mayGoOn = true;
      } else if (hasMatch(value, keys)) {
        namedAt = namedAt < 0 ? listMark : Math.min(namedAt, listMark);
        namedBy = name;
        if (nameOfName.test(name)) {
          hideValuesAbove(line);
        }
      } else if (name === namedBy) {
        namedAt = -1;
      }
      hidesNextTag = /^\s*<key>/i.test(text) && hasMatch(value, keys);
    }
    const beginsKey = keyBlockStart.exec(text);
    if (beginsKey && !keyBlockEnd.test(text)) {
      hide(line, Math.min(beginsKey.index, found?.hideFrom ?? text.length));
      inKeyBlock = !getOpenQuote(text.slice(found?.valueStart ?? 0).trim());
      if (inKeyBlock) {
        return;
      }
    }
    const splitTag = keys && mayGoOn && /^\s*<([\w:.-]+)(?:\s[^<>]*)?$/.exec(text)?.[1];
    if (splitTag && lastLines().tag.get(splitTag)! > line) {
      openTag = { name: splitTag, depth: 1 }; // Its `>` is on a later line
      return;
    }
    if (!found) {
      if (keys && mayGoOn) {
        follow(text, line);
        hideDeeperThan = hideDeeperThan < 0 ? indent : Math.min(hideDeeperThan, indent);
        expectsBracket = true;
      } else if (keys) {
        followText(text, line);
      }
      return;
    }
    const { hideFrom, valueStart } = found;
    if (!onlyPunctuation.test(text.slice(hideFrom))) {
      hide(line, hideFrom);
    }

    // The value may go on below this line
    const value = text.slice(keys ? skipQuoted(text, valueStart) : valueStart).trim();
    if (options.eachLine && (!value || opensPlainBlock.test(value) || opensBlock.test(value))) {
      mayGoOn = true;
    }
    const isWholeTag = /^\s*<.*<\/[^<>]*>\s*$/.test(text);
    const quote = isWholeTag ? '' : getOpenQuote(value);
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
    } else if (options.eachLine ? mayGoOn : keys || (value && !opensBlock.test(value))) {
      // Text without a name can go on right below its list mark
      countListMarks = valueStart > 0;
      const column = countListMarks ? indent : listMark;
      hideDeeperThan = staysInBlock ? Math.min(hideDeeperThan, column) : column;
    }
    if (!keys) {
      return;
    }
    if (/^\s*</.test(text)) {
      const tag = getOpenTag(text, valueStart);
      openTag = tag && lastLines().tag.get(tag.name)! > line ? tag : undefined;
    } else if ([value, ...withoutComment(value)].some((part) => opensBrackets.test(part))) {
      scanBrackets(value, brackets);
    } else {
      expectsBracket = !/[;,]$/.test(value); // `class Secrets`, with `{` on the next line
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

/**
 * The lines with `data:` and `stringData:` of a Kubernetes Secret. `kubectl get -o yaml` writes
 * them before `kind: Secret`.
 */
function getSecretData(lines: string[], keys: RegExp) {
  const found = new Set<number>();
  lines.forEach((text, line) => {
    const kind = /^[\s-]*"?kind"?\s*:\s*(.*)$/.exec(text);
    if (!kind || !/secret/i.test(kind[1]) || !hasMatch(kind[1], keys)) {
      return;
    }
    const indent = getIndent(text);
    for (let i = line; i > 0 && !/^\s*- /.test(lines[i]);) {
      i--;
      if (!lines[i].trim() || /^\s*#/.test(lines[i])) {
        continue;
      }
      if (/^---/.test(lines[i]) || getIndent(lines[i]) < indent) {
        return;
      }
      if (getIndent(lines[i]) === indent) {
        if (/^\s*"?kind"?\s*:/.test(lines[i])) {
          return;
        }
        if (/^[\s-]*"?(?:data|stringData)"?\s*:/.test(lines[i])) {
          found.add(i);
        } else if (/^\s*- /.test(lines[i])) {
          return;
        }
      }
    }
  });
  return found;
}

/** The value without the comment after it. A `#` in open quotes can be either, so both ways count. */
function withoutComment(value: string) {
  const outsideQuotes = /^((?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^"'])*?)\s(?:#|\/\/)/.exec(
    value,
  );
  return [outsideQuotes?.[1] ?? value, value.replace(/\s(?:#|\/\/).*$/, '')].map((part) =>
    part.trim(),
  );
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
    (/[^\s]=$/.test(name) && endsEncodedValue(text, valueStart));
  return { hideFrom: isUnclear ? 0 : valueStart, valueStart };
}

/** The name and the value of a line, without quotes around the name. For XML, the tag and its text. */
function splitLine(text: string) {
  const tag = /^\s*<([\w:.-]+)[^<>]*>(.*)$/.exec(text);
  if (tag) {
    return { name: tag[1], value: tag[2] };
  }
  const start = findValue(text)?.valueStart ?? 0;
  const name = text.slice(getIndent(text), start).replace(/["'\s:=>]+$|^["']/g, '');
  return { name, value: text.slice(start) };
}

/** Whether a line has its own name, or can't hold a value at all. */
function isOtherLine(text: string) {
  return onlyPunctuation.test(text) || otherLine.test(text) || findValue(text)!.hideFrom > 0;
}

/** Whether a line with this indent is the first one of a list item. */
function startsItem(text: string, indent: number) {
  return /^\s*- /.test(text) && getIndent(text) === indent;
}

/** Whether a line can only be the name for the value below it, unlike `npm run token`. */
function isLabel(text: string, below?: string) {
  const goesOn =
    below === undefined || below.search(/\S/) > text.search(/\S/) || /^\s*[^\s;]+\s*$/.test(below);
  const words = text.trim().split(/\s+/).length;
  return /:\s*$/.test(text) || words === 1 || (words <= 5 && goesOn);
}

/** Whether a line that has `=` just before `from` can be the end of a long encoded value. */
function endsEncodedValue(text: string, from: number) {
  const rest = text.slice(from).trim();
  return /^(?:[,;]|=+(?:[\s,;].*)?)?$/.test(rest) || (/^\s*- /.test(text) && /^#/.test(rest));
}

/** Whether a line such as `variable "db_password" {` opens a block without a `:` or `=`. */
function opensNamedBlock(text: string) {
  const line = text.trimEnd();
  const afterValue = Math.max(line.lastIndexOf(':'), line.lastIndexOf('=')) + 1;
  return line.endsWith('{') && /\w/.test(line.slice(afterValue));
}

/** The quote that a value opens and doesn't close on the same line. */
function getOpenQuote(value: string): string {
  if (/^["']@/.test(value)) {
    return ''; // The end of PowerShell text
  }
  for (let i = 0; i < value.length; i++) {
    const quote = /^(?:"""|'''|["'`])/.exec(value.slice(i, i + 3))?.[0];
    if (/^\s(?:#|\/\/)/.test(value.slice(i, i + 3))) {
      return ''; // A quote in a comment doesn't count
    }
    // Not the one in `don't` or `5"`, but `b"""` is one
    if (quote && (quote.length > 1 || beforeQuote.test(value.slice(Math.max(0, i - 4), i)))) {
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
