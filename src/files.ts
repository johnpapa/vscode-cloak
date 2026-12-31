import { homedir } from 'os';
import * as vscode from 'vscode';
import {
  envValuesAreHiddenInFull,
  getFileKeys,
  getFiles,
  getHideComments,
  getUserFiles,
  secretsAreHidden,
} from './configuration';
import { refreshHiddenSecrets } from './commands';
import { getHiddenEnvParts } from './env-text';
import { getHiddenConfParts, getHiddenParts, IHiddenPart, IHideOptions } from './hidden-text';
import { Logger } from './logging';
import { getHiddenMarkdownParts } from './markdown-text';
import { extensionShortName, Sections, Settings } from './models';
import { updateStatusBar } from './statusbar';
import { runWithLimit } from './time-limit';

/**
 * Hides values in `.env` files and in the files listed in `cloak.files`.
 *
 * TextMate rules apply to a whole language, so they can't be limited to some files.
 * Decorations belong to an editor, so they can. In `.env` files they cover what the rules
 * miss: selected text in high contrast themes, colored brackets, values over several lines,
 * and workspaces whose own rules replace Cloak's.
 */
const envFiles: vscode.DocumentSelector = [
  { language: 'dotenv' },
  { language: 'env' },
  { pattern: '**/{.env*,*.env,.dev.vars*}' },
  {
    pattern:
      '**/*.env.{local,example,sample,template,dev,development,test,staging,prod,production,bak}',
  },
  { pattern: '**/*.env.{dev,development,test,staging,prod,production}.local' },
];
// `.env-cmdrc.json` or `.env_loader.py`
const envCode = /\/\.env[-_][^/]*\.(?:json|jsonc|[cm]?[jt]s|py|rb|php|md)$/i;
const notes = /\.(?:md|mdx|markdown|txt|text|rst|adoc)$|\/readme$/i;
// `passwords.txt` can hold nothing but values
const secretNotes =
  /(?:secret|password|passwd|credential|token|api[-_ ]?key|(?:^|[^a-z])(?:key|login))s?(?:[^a-z/][^/]*)?\.te?xt$/i;
// Files where patterns such as `(\w+\s?)+$` took too long, which would leave the file visible
const slowKeys = new WeakMap<vscode.TextDocument, string>();
let hiddenDecoration: vscode.TextEditorDecorationType | undefined;

export function watchFiles(context: vscode.ExtensionContext) {
  hiddenDecoration = vscode.window.createTextEditorDecorationType({
    color: 'transparent',
    // Also hides what has a color of its own, such as brackets and the line under a link
    opacity: '0',
  });

  // Only in the window in use, because two windows that write the settings together can get stuck
  let needsRefresh = false;
  const refresh = () => {
    if (needsRefresh && vscode.window.state.focused) {
      needsRefresh = false;
      refreshHiddenSecrets().then(undefined, (err) =>
        Logger.info(`${extensionShortName}: Could not update the hidden colors. ${err}`),
      );
    }
  };

  context.subscriptions.push(
    hiddenDecoration,
    vscode.window.onDidChangeWindowState(refresh),
    vscode.window.onDidChangeVisibleTextEditors((editors) => editors.forEach(updateEditor)),
    // Also runs when the language of an open file changes
    vscode.workspace.onDidOpenTextDocument(updateEditorsOf),
    vscode.workspace.onDidChangeTextDocument(({ document }) => updateEditorsOf(document)),
    vscode.workspace.onDidChangeConfiguration((event) => {
      const scopes = [
        Settings.EnvironmentKeys,
        Settings.EnvironmentComments,
        Settings.HideComments,
      ];
      if (scopes.some((name) => event.affectsConfiguration(`${extensionShortName}.${name}`))) {
        needsRefresh = true;
        refresh();
      }
      if (
        event.affectsConfiguration(extensionShortName) ||
        event.affectsConfiguration(Sections.editorTokenColorCustomizationSection)
      ) {
        vscode.window.visibleTextEditors.forEach(updateEditor);
        updateStatusBar();
      }
    }),
  );
  vscode.window.visibleTextEditors.forEach(updateEditor);
}

function updateEditorsOf(document: vscode.TextDocument) {
  vscode.window.visibleTextEditors
    .filter((editor) => editor.document === document)
    .forEach(updateEditor);
}

function updateEditor(editor: vscode.TextEditor) {
  if (hiddenDecoration) {
    const ranges = getHiddenPartsOf(editor.document).map(
      ({ line, start, end }) => new vscode.Range(line, start, line, end),
    );
    editor.setDecorations(hiddenDecoration, ranges);
  }
}

/** What Cloak hides in a document right now, besides what its TextMate rules hide. */
export function getHiddenPartsOf(document: vscode.TextDocument): IHiddenPart[] {
  if (!secretsAreHidden()) {
    return [];
  }
  const lines = document.getText().split(/\r\n|\r|\n/);
  if (
    vscode.languages.match(envFiles, withLowerCasePath(document)) > 0 &&
    (/^(?:dotenv|env)$/.test(document.languageId) || !envCode.test(document.uri.path)) &&
    envValuesAreHiddenInFull()
  ) {
    return getHiddenEnvParts(lines, getHideComments(document.uri));
  }
  const isUserFile = isListed(document, getUserFiles());
  if (!isUserFile && !isListed(document, getFiles(document.uri))) {
    return [];
  }
  const hideComments = getHideComments(document.uri);
  const keys = getFileKeys(document.uri, isUserFile);
  const id = String(keys);
  if (keys && slowKeys.get(document) !== id) {
    const length = lines.reduce((sum, line) => sum + line.length, 0);
    const getParts = getReader(document.uri.path);
    const parts = runWithLimit(
      () => keys.flatMap((pattern) => getParts(lines, { keys: pattern, hideComments })),
      Math.round(1000 + length / 500),
    );
    if (parts) {
      return parts;
    }
    slowKeys.set(document, id);
    Logger.info(
      `${extensionShortName}: cloak.fileKeys is too slow for a file, so all of its values are hidden.`,
    );
  }
  // A comment can hold a value that the patterns would hide
  return getHiddenParts(lines, { hideComments: hideComments || !!keys });
}

/** How to read a file: most of a README is text, and in `nginx.conf` every line stands alone. */
function getReader(path: string) {
  const isNotes = notes.test(path) && !secretNotes.test(path);
  return (lines: string[], options: IHideOptions & { keys: RegExp }): IHiddenPart[] => {
    if (isNotes) {
      return getHiddenMarkdownParts(lines, options.keys);
    }
    if (!/\.conf$/i.test(path)) {
      return getHiddenParts(lines, options);
    }
    return getHiddenConfParts(lines, options);
  };
}

/**
 * Capitals don't matter, because on Windows and macOS they don't. VS Code itself writes `c:`
 * for a drive that people list as `C:`.
 */
function withLowerCasePath({ uri, languageId }: vscode.TextDocument) {
  return {
    uri: uri.with({ path: uri.path.normalize().toLowerCase() }),
    languageId,
  } as vscode.TextDocument;
}

function isListed(document: vscode.TextDocument, files: string[]) {
  const lowerCased = withLowerCasePath(document);
  return files
    .flatMap(toGlobs)
    .some((pattern) => vscode.languages.match({ pattern }, lowerCased) > 0);
}

/** The patterns for an entry in `cloak.files`: a name, path, pattern, folder or extension. */
function toGlobs(entry: string): string[] {
  if (/\\\./.test(entry) || /\.\*\S/.test(entry.replace(/\.\*$/, ''))) {
    // `secrets\.yaml` can be a Windows path or a regular expression
    const glob = entry
      .replace(/^\/(.*)\/i?$/, '$1')
      .replace(/\.[*+]/g, '*')
      .replace(/\\\./g, '.')
      .replace(/^\^|\$$/g, '');
    return [...toPathGlobs(entry), ...toPathGlobs(glob)];
  }
  return toPathGlobs(entry);
}

function toPathGlobs(entry: string) {
  const home = String.raw`~|%USERPROFILE%|\$\{userHome\}|\$\{env:(?:HOME|USERPROFILE)\}|\$(?:env:)?(?:HOME|USERPROFILE)|\$\{HOME\}`;
  const file = decode(entry)
    .replace(new RegExp(`^(?:${home})(?=[\\\\/])`, 'i'), homedir())
    .replace(/^(?:\$\{workspace(?:Folder|Root)(?::[^{}]*)?\}|\$PWD)/, '')
    .replace(/\\/g, '/')
    .replace(/\/(?:\.?\/)+/g, '/')
    .replace(/(.)\/$/, '$1')
    // `*.(yml|yaml)`, `*.@(yml|yaml)` and `*.{yml, yaml}`
    .replace(
      /[@+?*!]?\(([^()]*\|[^()]*)\)/g,
      (_, names: string) => `{${names.replace(/\|/g, ',')}}`,
    )
    .replace(/\{[^{}]*\}/g, (names) => names.replace(/\s*,\s*/g, ','))
    .replace(/(^|\/)\*\*(?=[^/])/g, '$1**/*')
    // `*.ya?ml`
    .replace(/(\w)\?(?=\w)/g, (all, letter: string) => `{,${letter}}`)
    .normalize()
    .toLowerCase();
  // A name or a relative path matches in any folder. `/config/a.json` can be a full path, or
  // start from the open folder
  const pattern = /^(?:\*\*|[a-z]:)/.test(file)
    ? file
    : `**/${file.replace(/^(?:\.{0,2}\/)+/, '')}`;
  if (pattern === '**/') {
    return [];
  }
  const extension = /^\.?(\w+)$/.exec(file)?.[1];
  return [
    pattern,
    `${pattern}/**`,
    ...(extension ? [`**/*.${extension}`] : []),
    // A folder can be called `[slug]`
    ...(/\[/.test(pattern) ? [pattern.replace(/[[\]]/g, (bracket) => `[${bracket}]`)] : []),
  ];
}

function decode(entry: string) {
  if (!entry.startsWith('file://')) {
    return entry;
  }
  try {
    return decodeURIComponent(entry.slice(7)).replace(/^\/(?=[a-z]:)/i, '');
  } catch {
    return entry.slice(7);
  }
}
