import * as vscode from 'vscode';
import { getFileKeys, getFiles, getHideComments, secretsAreHidden } from './configuration';
import { getHiddenParts, IHiddenPart } from './hidden-text';
import { Logger } from './logging';
import { extensionShortName, Sections } from './models';

/**
 * Hides values in the files listed in `cloak.files`.
 *
 * TextMate rules apply to a whole language, so they can't be limited to some files.
 * Decorations belong to an editor, so they can.
 */
let hiddenDecoration: vscode.TextEditorDecorationType | undefined;

export function watchFiles(context: vscode.ExtensionContext) {
  hiddenDecoration = vscode.window.createTextEditorDecorationType({
    color: 'transparent',
    // Also hides what has a color of its own, such as brackets and the line under a link
    opacity: '0',
  });

  context.subscriptions.push(
    hiddenDecoration,
    vscode.window.onDidChangeVisibleTextEditors(editors => editors.forEach(updateEditor)),
    vscode.workspace.onDidChangeTextDocument(({ document }) =>
      vscode.window.visibleTextEditors
        .filter(editor => editor.document === document)
        .forEach(updateEditor),
    ),
    vscode.workspace.onDidChangeConfiguration(event => {
      if (
        event.affectsConfiguration(extensionShortName) ||
        event.affectsConfiguration(Sections.editorTokenColorCustomizationSection)
      ) {
        vscode.window.visibleTextEditors.forEach(updateEditor);
      }
    }),
  );
  vscode.window.visibleTextEditors.forEach(updateEditor);
}

function updateEditor(editor: vscode.TextEditor) {
  if (hiddenDecoration) {
    const ranges = getHiddenPartsOf(editor.document).map(
      ({ line, start, end }) => new vscode.Range(line, start, line, end),
    );
    editor.setDecorations(hiddenDecoration, ranges);
  }
}

/** What Cloak hides in a document right now because of `cloak.files`. */
export function getHiddenPartsOf(document: vscode.TextDocument): IHiddenPart[] {
  if (!secretsAreHidden() || !isListed(document)) {
    return [];
  }
  return getHiddenParts(document.getText().split(/\r\n|\r|\n/), {
    keys: readKeys(),
    hideComments: getHideComments(),
  });
}

function isListed(document: vscode.TextDocument) {
  return getFiles().some(file => {
    // A name or a relative path matches in any folder
    const pattern = /^(?:\/|\*\*|[A-Za-z]:)/.test(file) ? file : `**/${file.replace(/^\.\//, '')}`;
    return vscode.languages.match({ pattern }, document) > 0;
  });
}

function readKeys() {
  const keys = getFileKeys();
  if (!keys) {
    return undefined;
  }
  try {
    return new RegExp(keys, 'i');
  } catch (err) {
    // Hiding every value is the safe choice
    Logger.info(`${extensionShortName}: cloak.fileKeys is not valid, so every value is hidden. ${err}`);
    return undefined;
  }
}
