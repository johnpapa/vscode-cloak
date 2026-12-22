import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { INITIAL, IRawTheme, parseRawGrammar, Registry } from 'vscode-textmate';
import { createOnigScanner, createOnigString, loadWASM } from 'vscode-oniguruma';
import { Commands, getExtension, TextMateScopeDefaults } from '../../models';
import { getTextMateRules } from '../../configuration';
import { executeCommand } from './lib/constants';

/**
 * Colors made-up .env text with the grammars people really use and Cloak's default scopes,
 * then checks which characters end up hidden. In the expected text, `*` is a hidden character.
 */
const hiddenColor = '#19354900';

// The rules most themes have for the text in a .env file. A more specific theme rule
// must not bring a hidden value back.
const themeRules: IRawTheme['settings'] = [
  { settings: { foreground: '#D4D4D4', background: '#1E1E1E' } },
  { scope: 'comment', settings: { foreground: '#6A9955' } },
  { scope: 'string', settings: { foreground: '#CE9178' } },
  { scope: 'constant.numeric', settings: { foreground: '#B5CEA8' } },
  { scope: 'constant.language', settings: { foreground: '#569CD6' } },
  { scope: 'constant.character.escape', settings: { foreground: '#D7BA7D' } },
  { scope: 'variable', settings: { foreground: '#9CDCFE' } },
  { scope: 'keyword', settings: { foreground: '#C586C0' } },
  { scope: 'keyword.operator', settings: { foreground: '#D4D4D4' } },
];

const grammars = {
  // VS Code 1.106 and later
  builtIn: {
    scopeName: 'source.dotenv',
    file: () => path.join(vscode.env.appRoot, 'extensions/dotenv/syntaxes/dotenv.tmLanguage.json'),
  },
  // The mikestead.dotenv extension
  mikestead: {
    scopeName: 'source.env',
    file: () =>
      path.join(getExtension()!.extensionPath, 'src/test/fixtures/mikestead-dotenv/env.tmLanguage'),
  },
};

async function hide(grammar: keyof typeof grammars, text: string, hideComments = true) {
  const { scopeName, file } = grammars[grammar];
  const settings = [
    ...themeRules,
    { scope: TextMateScopeDefaults.envKeys, settings: { foreground: hiddenColor } },
  ];
  if (hideComments) {
    settings.push({
      scope: TextMateScopeDefaults.envComments,
      settings: { foreground: hiddenColor },
    });
  }
  const registry = new Registry({
    onigLib: Promise.resolve({ createOnigScanner, createOnigString }),
    theme: { settings },
    loadGrammar: async () => parseRawGrammar(fs.readFileSync(file(), 'utf8'), file()),
  });
  const loaded = await registry.loadGrammar(scopeName);
  assert.ok(loaded, `${scopeName} did not load`);

  const colors = registry.getColorMap();
  let state = INITIAL;
  return text
    .split('\n')
    .map((line) => {
      const { tokens, ruleStack } = loaded.tokenizeLine2(line, state);
      state = ruleStack;
      let shown = '';
      for (let i = 0; i < tokens.length; i += 2) {
        const part = line.slice(tokens[i], tokens[i + 2]);
        // Bits 15 to 23 of the metadata hold the index of the foreground color
        const color = colors[(tokens[i + 1] >>> 15) & 0x1ff];
        shown += color === hiddenColor ? '*'.repeat(part.length) : part;
      }
      return shown;
    })
    .join('\n');
}

suite('Hidden text', () => {
  suiteSetup(async () => {
    await loadWASM(fs.readFileSync(require.resolve('vscode-oniguruma/release/onig.wasm')));
  });

  suite('VS Code built-in .env support', () => {
    const cases: [string, string, string][] = [
      ['unquoted value', 'API_KEY=madeup789', 'API_KEY=*********'],
      ['double-quoted value', 'API_KEY="madeup"', 'API_KEY=********'],
      ['single-quoted value', `API_KEY='madeup'`, 'API_KEY=********'],
      ['numeric value', 'PIN=8080', 'PIN=****'],
      ['exported value', 'export API_KEY=madeup', 'export API_KEY=******'],
      ['value with = padding', 'API_KEY=bWFkZXVw==', 'API_KEY=**********'],
      ['value with a # in it', 'API_KEY=ab#cd', 'API_KEY=*****'],
      ['value with a variable', 'URL="x://${HOST}/a"', 'URL=***************'],
      ['value with an escape', 'API_KEY="a\\nb"', 'API_KEY=******'],
      ['value over several lines', 'KEY="one\ntwo\nthree"', 'KEY=****\n***\n******'],
      ['comment', '# OLD=madeup', '************'],
    ];
    cases.forEach(([name, text, expected]) => {
      test(`${name}: hides the value and leaves the name`, async () => {
        assert.strictEqual(await hide('builtIn', text), expected);
      });
    });

    test('comments stay visible when hideComments is off', async () => {
      assert.strictEqual(await hide('builtIn', '# a note', false), '# a note');
    });

    test('a # inside a value stays hidden when hideComments is off', async () => {
      assert.strictEqual(await hide('builtIn', 'API_KEY=ab#cd', false), 'API_KEY=*****');
    });
  });

  suite('mikestead.dotenv extension', () => {
    // This grammar labels names and the end of a padded value the same way,
    // so names have to be hidden too.
    const cases: [string, string, string][] = [
      ['unquoted value', 'API_KEY=madeup789', '*******=*********'],
      ['double-quoted value', 'API_KEY="madeup"', '*******=********'],
      ['single-quoted value', `API_KEY='madeup'`, '*******=********'],
      ['numeric value', 'PIN=8080', '***=****'],
      ['true or false value', 'FLAG=true', '****=****'],
      ['value with = padding', 'API_KEY=bWFkZXVw=', '*******=********='],
      ['value that contains export', 'API_KEY=my export key', '*******=*************'],
      ['value with a variable', 'URL="x://${HOST}/a"', '***=***************'],
      ['value with an escape', 'API_KEY="a\\nb"', '*******=******'],
      ['value over several lines', 'KEY="one\ntwo\nthree"', '***=****\n***\n******'],
      ['comment', '# OLD=madeup', '************'],
    ];
    cases.forEach(([name, text, expected]) => {
      test(`${name}: hides the value`, async () => {
        assert.strictEqual(await hide('mikestead', text), expected);
      });
    });
  });

  suite('Commands', () => {
    const cloakRule = () => getTextMateRules().find((rule) => rule.name === 'envKeys');

    suiteTeardown(async () => await executeCommand(Commands.showSecrets));

    test('the default setting matches what Restore Default Scopes restores', () => {
      const { properties } = getExtension()!.packageJSON.contributes.configuration;
      assert.strictEqual(
        properties['cloak.environmentKeys'].default,
        TextMateScopeDefaults.envKeys,
      );
      assert.strictEqual(
        properties['cloak.environmentComments'].default,
        TextMateScopeDefaults.envComments,
      );
    });

    test('Hide Secrets adds the scopes and Show Secrets removes them', async () => {
      await executeCommand(Commands.hideSecrets);
      assert.strictEqual(cloakRule().scope, TextMateScopeDefaults.envKeys);
      assert.strictEqual(cloakRule().settings.foreground, hiddenColor);

      await executeCommand(Commands.showSecrets);
      assert.strictEqual(cloakRule(), undefined);
    });
  });
});
