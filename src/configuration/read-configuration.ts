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

/**
 * Reads a user setting together with the workspace and folder values that can add to it.
 * A workspace can hide more, but never take away what the user's own settings hide.
 */
function inspectSetting(setting: Settings, scope?: vscode.ConfigurationScope) {
  const inspected = workspace
    .getConfiguration(Sections.cloakSection, scope)
    .inspect<unknown>(setting);
  const extra: unknown[] = [inspected?.workspaceValue];
  if (scope) {
    extra.push(inspected?.workspaceFolderValue);
  } else {
    for (const folder of workspace.workspaceFolders ?? []) {
      extra.push(
        workspace.getConfiguration(Sections.cloakSection, folder.uri).inspect<unknown>(setting)
          ?.workspaceFolderValue,
      );
    }
  }
  return { base: inspected?.globalValue ?? inspected?.defaultValue, extra };
}

function mergeScopes(setting: Settings, scope?: vscode.ConfigurationScope) {
  const { base, extra } = inspectSetting(setting, scope);
  const scopes = new Set<string>();
  for (const value of [base, ...extra]) {
    if (typeof value !== 'string') {
      continue;
    }
    for (const part of value.split(',')) {
      const trimmed = part.trim();
      if (trimmed) {
        scopes.add(trimmed);
      }
    }
  }
  return [...scopes].join(',');
}

export function getEnvironmentKeys(scope?: vscode.ConfigurationScope) {
  return mergeScopes(Settings.EnvironmentKeys, scope);
}

export function getEnvironmentComments(scope?: vscode.ConfigurationScope) {
  return mergeScopes(Settings.EnvironmentComments, scope);
}

export function getHideComments(scope?: vscode.ConfigurationScope) {
  const { base, extra } = inspectSetting(Settings.HideComments, scope);
  return base === true || extra.some((value) => value === true);
}

/** The files to hide values in, besides `.env` files. */
export function getFiles(scope?: vscode.ConfigurationScope) {
  const { base, extra } = inspectSetting(Settings.Files, scope);
  const files = new Set<string>();
  for (const list of [base, ...extra]) {
    if (!Array.isArray(list)) {
      continue;
    }
    for (const file of list) {
      if (typeof file === 'string' && file.trim()) {
        files.add(file);
      }
    }
  }
  return [...files];
}

export function getFileKeys(scope?: vscode.ConfigurationScope) {
  const { base, extra } = inspectSetting(Settings.FileKeys, scope);
  if (typeof base !== 'string' || !base.trim()) {
    return '';
  }
  const patterns = [base];
  for (const value of extra) {
    if (typeof value === 'string' && value.trim() && !patterns.includes(value)) {
      patterns.push(value);
    }
  }
  return patterns.length === 1
    ? patterns[0]
    : patterns.map((pattern) => `(?:${pattern})`).join('|');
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
