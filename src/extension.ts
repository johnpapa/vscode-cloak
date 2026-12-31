import * as vscode from 'vscode';
const { commands, window } = vscode;
import { Logger } from './logging';
import { Commands } from './models';
import {
  hideSecretsHandler,
  showSecretsHandler,
  toggleSecretsHandler,
  restoreDefaultScopesHandler,
} from './commands';
import { updateStatusBar } from './statusbar';
import { watchFiles } from './files';

export function activate(context: vscode.ExtensionContext) {
  Logger.info('Cloak is initialized.');

  registerCommands();
  updateStatusBar();
  watchFiles(context);
}

function registerCommands() {
  register(Commands.hideSecrets, hideSecretsHandler);
  register(Commands.showSecrets, showSecretsHandler);
  register(Commands.toggleSecrets, toggleSecretsHandler);
  register(Commands.restoreDefaultScopes, restoreDefaultScopesHandler);
}

function register(name: Commands, handler: () => Promise<void>) {
  commands.registerCommand(name, async () => {
    try {
      await handler();
    } catch (err) {
      // Such as a typing mistake in settings.json, or a file that can't be changed
      Logger.info(`Cloak could not change your settings. ${err}`);
      void window.showErrorMessage(
        `Cloak couldn't change your settings, so nothing was hidden or shown. ${(err as Error)?.message ?? err}`,
      );
    }
  });
}
