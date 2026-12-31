import * as vscode from 'vscode';
import { Logger } from '../logging';
import {
  extensionShortName,
  Sections,
  Settings,
  TextMateRulesNames,
  TextMateScopeDefaults,
} from '../models';

const { workspace } = vscode;

export function getColorCustomizationConfig() {
  return workspace.getConfiguration(Sections.editorTokenColorCustomizationSection);
}

/** The rules VS Code uses now. A workspace's list replaces the one in the user settings. */
export function getTextMateRules() {
  return toRules(getColorCustomizationConfig().get<unknown>('textMateRules'));
}

/** The user's own `editor.tokenColorCustomizations`, without what a workspace adds. */
export function getUserColorCustomizations(): Record<string, unknown> {
  const value = workspace
    .getConfiguration()
    .inspect<unknown>(Sections.editorTokenColorCustomizationSection)?.globalValue;
  return isObject(value) ? value : {};
}

export function toRules(value: unknown): any[] {
  return Array.isArray(value) ? value : [];
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function getEnvironmentKeys() {
  return readConfiguration<string>(Settings.EnvironmentKeys, '');
}

export function getEnvironmentComments() {
  return readConfiguration<string>(Settings.EnvironmentComments, '');
}

export function getHideComments() {
  return readConfiguration<boolean>(Settings.HideComments, false);
}

/** The files to hide values in, besides `.env` files. */
export function getFiles() {
  const files = workspace.getConfiguration(Sections.cloakSection).inspect<unknown>(Settings.Files);
  // A workspace can add files, but not take the user's off the list
  return [files?.globalValue ?? files?.defaultValue, files?.workspaceValue].flatMap(toFiles);
}

/** Also reads `"a.yaml, b.yaml"` and `{ "a.yaml": true }`, which people type in place of a list. */
function toFiles(value: unknown): string[] {
  if (typeof value === 'string') {
    // The whole text too, for a name with a comma in it. Commas in `*.{yaml,yml}` don't count
    return [value, ...value.split(/[,;](?![^{}]*\})/)].map((file) => file.trim()).filter(Boolean);
  }
  if (Array.isArray(value)) {
    return value.filter((file) => typeof file === 'string').flatMap(toFiles);
  }
  return isObject(value) ? Object.keys(value).filter((file) => value[file]) : [];
}

/** The names to look for. Without it, every value is hidden. */
export function getFileKeys(): RegExp | undefined {
  const value = readConfiguration<unknown>(Settings.FileKeys, '');
  if (typeof value !== 'string' || !value.trim()) {
    return undefined;
  }
  // `/password/i`, `password, token` and `password | token` are what people type too
  let keys = value.trim().replace(/^\/(.*)\/[a-z]*$/, '$1');
  keys = keys
    .split(/\s*\|\s*|\s*[,;]\s*(?![^{[(]*[}\])])/)
    .filter(Boolean)
    .join('|');
  if (/^[\w\s|-]+$/.test(keys) && /\s/.test(keys)) {
    keys += `|${keys
      .trim()
      .split(/[\s|]+/)
      .join('|')}`;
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

const hasCloakRule = (rules: any[]) =>
  rules.some((rule) => rule?.name === TextMateRulesNames.envKeys);

export function secretsAreHidden() {
  return (
    hasCloakRule(toRules(getUserColorCustomizations().textMateRules)) ||
    hasCloakRule(getTextMateRules())
  );
}

/**
 * Whether every value in a `.env` file is hidden. False only when someone took VS Code's
 * dotenv scopes out of `cloak.environmentKeys` to keep some values visible.
 */
export function envValuesAreHiddenInFull() {
  if (!hasCloakRule(getTextMateRules())) {
    return true; // A workspace's rules replaced Cloak's, so nothing else hides the values
  }
  const toScopes = (scopes: string) => scopes.split(',').map((scope) => scope.trim());
  const scopes = toScopes(String(getEnvironmentKeys()));
  const dotenvDefaults = toScopes(TextMateScopeDefaults.envKeys).filter((scope) =>
    /dotenv/.test(scope),
  );
  // Older settings have no dotenv scopes at all, which was never a choice
  return (
    !scopes.some((scope) => /dotenv/.test(scope)) ||
    dotenvDefaults.every((scope) => scopes.includes(scope))
  );
}

export function readConfiguration<T>(setting: Settings, defaultValue?: T | undefined) {
  const value: T | undefined = workspace
    .getConfiguration(Sections.cloakSection)
    .get<T | undefined>(setting, defaultValue);
  return value as T;
}
