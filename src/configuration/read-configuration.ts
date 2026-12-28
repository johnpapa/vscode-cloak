import * as vscode from 'vscode';
import { Sections, Settings, TextMateRulesNames } from '../models';

const { workspace } = vscode;

export function getColorCustomizationConfig() {
  return workspace.getConfiguration(Sections.editorTokenColorCustomizationSection);
}

export function getTextMateRules() {
  const editorTokensSection = getColorCustomizationConfig();
  const textMateRules = editorTokensSection.get<any[] | undefined>('textMateRules');
  return textMateRules || [];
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
  const files = readConfiguration<unknown>(Settings.Files, []);
  return Array.isArray(files)
    ? files.filter((file): file is string => typeof file === 'string' && !!file.trim())
    : [];
}

export function getFileKeys() {
  const keys = readConfiguration<unknown>(Settings.FileKeys, '');
  return typeof keys === 'string' ? keys : '';
}

export function secretsAreHidden() {
  const rules: unknown = getTextMateRules();
  return Array.isArray(rules) && rules.some(rule => rule?.name === TextMateRulesNames.envKeys);
}

export function readConfiguration<T>(setting: Settings, defaultValue?: T | undefined) {
  const value: T | undefined = workspace
    .getConfiguration(Sections.cloakSection)
    .get<T | undefined>(setting, defaultValue);
  return value as T;
}
