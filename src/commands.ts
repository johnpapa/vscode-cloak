import {
  updateEditorTokenColorCustomization,
  getEnvironmentKeys,
  getEnvironmentComments,
  getUserColorCustomizations,
  updateEnvironmentKeys,
  updateEnvironmentComments,
  getHideComments,
  secretsAreHidden,
  toRules,
} from './configuration';
import { TextMateRulesNames } from './models';

const hiddenColor = '#19354900';

interface ITextMateRule {
  name?: string;
  scope?: string | string[];
  settings?: Record<string, unknown>;
}

function hasRuleName(rule: unknown): rule is ITextMateRule & { name: string } {
  return (
    typeof rule === 'object' && rule !== null && typeof (rule as ITextMateRule).name === 'string'
  );
}

function isCloakRuleName(name: string) {
  return name === TextMateRulesNames.envKeys || name === TextMateRulesNames.envComments;
}

export async function restoreDefaultScopesHandler() {
  // Without a value, the settings follow the defaults, also when a later version changes them
  await updateEnvironmentKeys(undefined);
  await updateEnvironmentComments(undefined);
}

export async function toggleSecretsHandler() {
  if (secretsAreHidden()) {
    await showSecretsHandler();
  } else {
    await hideSecretsHandler();
  }
}

export async function hideSecretsHandler() {
  const rules: ITextMateRule[] = [
    {
      name: TextMateRulesNames.envKeys,
      scope: getEnvironmentKeys(),
      settings: { foreground: hiddenColor },
    },
  ];
  if (getHideComments()) {
    rules.push({
      name: TextMateRulesNames.envComments,
      scope: getEnvironmentComments(),
      settings: { foreground: hiddenColor },
    });
  }
  await replaceCloakRules(rules);
}

/** Brings the hidden colors in line with settings that changed while secrets are hidden. */
export async function refreshHiddenSecrets() {
  const isHiddenByUser = toRules(getUserColorCustomizations().textMateRules).some(
    (rule) => rule?.name === TextMateRulesNames.envKeys,
  );
  if (isHiddenByUser) {
    await hideSecretsHandler();
  }
}

export async function showSecretsHandler() {
  await replaceCloakRules([]);
}

/** Changes Cloak's own rules in the user settings and leaves everything else there as it is. */
async function replaceCloakRules(cloakRules: ITextMateRule[]) {
  const { textMateRules, ...others } = getUserColorCustomizations();
  const rules = toRules(textMateRules)
    .filter((rule) => !(hasRuleName(rule) && isCloakRuleName(rule.name)))
    .concat(cloakRules);
  const value = rules.length ? { ...others, textMateRules: rules } : others;
  if (JSON.stringify(rules) !== JSON.stringify(toRules(textMateRules))) {
    await updateEditorTokenColorCustomization(Object.keys(value).length ? value : undefined);
  }
}
