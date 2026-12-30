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
import { TextMateRulesNames, TextMateScopeDefaults } from './models';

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
  await updateEnvironmentKeys(TextMateScopeDefaults.envKeys);
  await updateEnvironmentComments(TextMateScopeDefaults.envComments);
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
  await updateEditorTokenColorCustomization(Object.keys(value).length ? value : undefined);
}
