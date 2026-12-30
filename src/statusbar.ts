import { StatusBarAlignment, window, StatusBarItem } from 'vscode';
import { secretsAreHidden } from './configuration';
import { Commands } from './models';

const _statusBarItem: StatusBarItem = window.createStatusBarItem(StatusBarAlignment.Left);

export const getStatusBarItem = () => {
  updateStatusBar();
  return _statusBarItem;
};

export function updateStatusBar() {
  const sb = _statusBarItem;
  const hidden = secretsAreHidden();
  sb.text = hidden ? '$(eye-closed) Cloak' : '$(eye) Cloak';
  sb.command = Commands.toggleSecrets;
  sb.tooltip = hidden
    ? 'Secrets are hidden. Click to show them'
    : 'Secrets are showing. Click to hide them';
  sb.show();
}
