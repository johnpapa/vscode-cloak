import { runInNewContext } from 'vm';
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
  return getScopes(Settings.EnvironmentKeys);
}

export function getEnvironmentComments() {
  return getScopes(Settings.EnvironmentComments);
}

/** The user's scopes and the ones a workspace adds. A workspace can't take the user's away. */
function getScopes(setting: Settings) {
  const scopes = [getUserValue(setting), readConfiguration<unknown>(setting)]
    .flatMap((value) => String(value ?? '').split(','))
    .map((scope) => scope.trim());
  return [...new Set(scopes)].filter(Boolean).join(',');
}

export function getHideComments() {
  // A workspace can hide comments, but not show the ones the user hides
  return !!getUserValue(Settings.HideComments) || !!readConfiguration(Settings.HideComments);
}

/** What the user chose, or the default, without what a workspace says. */
function getUserValue(setting: Settings) {
  const values = workspace.getConfiguration(Sections.cloakSection).inspect<unknown>(setting);
  return values?.globalValue ?? values?.defaultValue;
}

/** The files to hide values in, besides `.env` files. A folder can have a list of its own. */
export function getFiles(scope?: vscode.Uri) {
  const files = workspace
    .getConfiguration(Sections.cloakSection, scope)
    .inspect<unknown>(Settings.Files);
  // A workspace or folder can add files, but not take the user's off the list
  return [getUserValue(Settings.Files), files?.workspaceValue, files?.workspaceFolderValue].flatMap(
    toFiles,
  );
}

export function getUserFiles() {
  return toFiles(getUserValue(Settings.Files));
}

/** Also reads what people type in place of a list, such as `"a.yaml, b.yaml"`. */
function toFiles(value: unknown): string[] {
  if (typeof value === 'string') {
    const isBetweenNames = /\s+(?=\S*[.*/])/; // `a.yaml b.yaml`
    // The whole text too, for a name with a comma or a space in it. Commas in `*.{yaml,yml}`
    // don't count
    return [value, ...value.split(/[,;|\n](?![^{}()]*[})])/), ...value.split(isBetweenNames)]
      .map((file) => file.replace(/^(?:\s|\[(?=\s*["'])|["'`])+|(?:\s|["'`]\s*\]|["'`])+$/g, ''))
      .filter(Boolean);
  }
  if (Array.isArray(value)) {
    return value.flatMap(toFiles);
  }
  // `{ "a.yaml": true }`, or `{ "pattern": "a.yaml" }`
  return isObject(value)
    ? Object.entries(value).flatMap(([key, setting]) =>
        setting ? [...toFiles(key), ...toFiles(setting)] : [],
      )
    : [];
}

/**
 * The names to look for. Without it, every value is hidden. When there is a pattern in the user
 * settings and in a workspace, both count, so a workspace can't show what the user hides. In a file
 * on the user's own list, no pattern in the user settings means that every value is hidden.
 */
export function getFileKeys(scope?: vscode.Uri, isUserFile = false): RegExp | undefined {
  const setting = workspace
    .getConfiguration(Sections.cloakSection, scope)
    .inspect<unknown>(Settings.FileKeys);
  const values = [
    setting?.globalValue ?? (isUserFile ? '' : undefined),
    setting?.workspaceValue,
    setting?.workspaceFolderValue,
  ].filter((value) => value !== undefined);
  const patterns = values.map(toPattern);
  if (!patterns.length || patterns.includes('')) {
    return undefined;
  }
  try {
    patterns.forEach((pattern) => new RegExp(pattern));
    const all = patterns.join('|');
    checkSpeed(all);
    return new RegExp(all, 'i');
  } catch (err) {
    // Hiding every value is the safe choice
    Logger.info(
      `${extensionShortName}: cloak.fileKeys is not valid, so every value is hidden. ${err}`,
    );
    return undefined;
  }
}

const isQuick = new Map<string, boolean>();

/** Throws for a pattern such as `(\w+\s?)+$`, which can take forever and leave a file visible. */
function checkSpeed(pattern: string) {
  if (isQuick.get(pattern)) {
    return;
  }
  if (isQuick.has(pattern)) {
    throw new Error('It is too slow.');
  }
  isQuick.set(pattern, false);
  const texts = ['a', 'A', 'a_', 'a-', 'a.', 'a ', '1', ' ', '_', 'aB1'].flatMap((part) =>
    ['!', '"', 'é'].map((end) => part.repeat(60) + end),
  );
  runInNewContext(
    'const all = new RegExp(pattern, "i"); texts.forEach((text) => all.test(text));',
    { pattern, texts },
    { timeout: 250 },
  );
  isQuick.set(pattern, true);
}

/** Also reads `/password/i`, `password, token` and `password | token`, which people type too. */
function toPattern(value: unknown) {
  if (typeof value !== 'string') {
    return '';
  }
  const pattern = value
    .replace(/\\\|/g, '|') // As in grep
    .replace(/^\s*\{([^{}]*)\}\s*$/, '$1')
    .split(/\s*[|\n•、]\s*|\s+-?>\s+|:\s+(?=[\w-]+:?(?:\s|$))|\s*[,;]\s*(?![^{[(]*[}\])])/)
    .map((part) =>
      part
        .trim()
        .replace(/^\/(.*)\/[a-z]*$/, '$1')
        .replace(/^["'`\s]+|["'`\s=:]+$/g, '')
        .replace(/[=:]+(?:\.[*+])?$/, '')
        // `$password`, `%password%`, `<password>` and `.password` are names, not patterns
        .replace(/^(?:[$%<!]|--|\.(?=\w+$))+(?=\w)/, '')
        .replace(/(?<=\w)[%>]$/, ''),
    )
    .filter(Boolean)
    .join('|');
  // `password token` can be one name or two
  return /[\s/&+]/.test(pattern) && /^[\w\s|."'/&+-]+$/.test(pattern)
    ? [pattern, ...pattern.split(/[\s|"'/&+]+/).map((word) => word.replace(/^\./, ''))]
        .filter((word) => word && !/^(?:and|or)$/i.test(word))
        .join('|')
    : pattern;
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
