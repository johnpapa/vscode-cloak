import * as vscode from 'vscode';
import {
  envValuesAreHiddenInFull,
  getFileKeys,
  getFiles,
  getHideComments,
  secretsAreHidden,
} from './configuration';
import { getHiddenEnvParts } from './env-text';
import { getHiddenParts, IHiddenPart } from './hidden-text';
import { Logger } from './logging';
import { extensionShortName, Sections } from './models';
import { updateStatusBar } from './statusbar';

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
  { pattern: '**/{.env,.env.*,*.env}' },
];
let hiddenDecoration: vscode.TextEditorDecorationType | undefined;

export function watchFiles(context: vscode.ExtensionContext) {
  hiddenDecoration = vscode.window.createTextEditorDecorationType({
    color: 'transparent',
    // Also hides what has a color of its own, such as brackets and the line under a link
    opacity: '0',
  });

  context.subscriptions.push(
    hiddenDecoration,
    vscode.window.onDidChangeVisibleTextEditors((editors) => editors.forEach(updateEditor)),
    // Also runs when the language of an open file changes
    vscode.workspace.onDidOpenTextDocument(updateEditorsOf),
    vscode.workspace.onDidChangeTextDocument(({ document }) => updateEditorsOf(document)),
    vscode.workspace.onDidChangeConfiguration((event) => {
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
  if (vscode.languages.match(envFiles, document) > 0 && envValuesAreHiddenInFull()) {
    return getHiddenEnvParts(lines, getHideComments(document.uri));
  }
  if (!isListed(document)) {
    return [];
  }
  return getHiddenParts(lines, {
    keys: readKeys(document.uri),
    hideComments: getHideComments(document.uri),
  });
}

function isListed(document: vscode.TextDocument) {
  const { uri, languageId } = document;
  // Capitals don't matter, because on Windows and macOS they don't. VS Code itself writes `c:`
  // for a drive that people list as `C:`.
  const path = uri.path.toLowerCase();
  const lowerCased = { uri: uri.with({ path }), languageId } as vscode.TextDocument;
  return getFiles(uri).some((entry) => {
    const file = entry.trim().replace(/\\/g, '/').toLowerCase();
    // A name or a relative path matches in any folder
    const pattern = /^(?:\/|\*\*|[a-z]:)/.test(file) ? file : `**/${file.replace(/^\.\//, '')}`;
    return vscode.languages.match({ pattern }, lowerCased) > 0;
  });
}

function readKeys(scope?: vscode.ConfigurationScope) {
  const keys = getFileKeys(scope);
  if (!keys) {
    return undefined;
  }
  try {
    return new RegExp(keys, 'i');
  } catch (err) {
    // Hiding every value is the safe choice
    Logger.info(
      `${extensionShortName}: cloak.fileKeys is not valid, so every value is hidden. ${err}`,
    );
    return undefined;
  }
}
