import * as vscode from 'vscode';
import { Sections, Settings, TextMateRulesNames, TextMateScopeDefaults } from '../models';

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

/** `"a.yaml"` or `"a.yaml, b.yaml"` in place of a list. Commas in `*.{yaml,yml}` don't count. */
function splitFiles(files: string) {
  return files.split(/,(?![^{}]*\})/);
}

/** The files to hide values in, besides `.env` files. */
export function getFiles() {
  const files = workspace.getConfiguration(Sections.cloakSection).inspect<unknown>(Settings.Files);
  // A workspace can add files, but not take the user's off the list
  return [files?.globalValue ?? files?.defaultValue, files?.workspaceValue]
    .flatMap((list) =>
      typeof list === 'string' ? splitFiles(list) : Array.isArray(list) ? list : [],
    )
    .filter((file): file is string => typeof file === 'string' && !!file.trim());
}

export function getFileKeys() {
  const keys = readConfiguration<unknown>(Settings.FileKeys, '');
  return typeof keys === 'string' ? keys : '';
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
