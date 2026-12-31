import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { getHiddenPartsOf } from '../../files';
import { getStatusBarItem } from '../../statusbar';
import { Commands, getExtension, ISettings, Settings, TextMateScopeDefaults } from '../../models';
import {
  envValuesAreHiddenInFull,
  getEnvironmentKeys,
  updateEnvironmentKeys,
  updateFileKeys,
  updateFiles,
  updateHideComments,
} from '../../configuration';
import { executeCommand } from './lib/constants';
import { show } from './lib/show';
import { setupTestSuite, teardownTestSuite } from './lib/setup-teardown-test-suite';

const colors = 'editor.tokenColorCustomizations';
const { Global, Workspace } = vscode.ConfigurationTarget;
const config = () => vscode.workspace.getConfiguration();
const userColors = () => config().inspect<any>(colors)?.globalValue;
const names = () => (userColors()?.textMateRules ?? []).map((rule: any) => rule?.name);

suite('Settings', () => {
  const originalValues = {} as ISettings;
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'cloak-settings-'));
  const settingsFile = path.join(getExtension()!.extensionPath, '.vscode/settings.json');
  const originalSettings = fs.readFileSync(settingsFile, 'utf8');

  async function look(file: string, text: string) {
    // A new folder each time, because VS Code keeps the old text of a file it has open
    const fullPath = path.join(fs.mkdtempSync(path.join(folder, 'a-')), file);
    fs.writeFileSync(fullPath, text);
    const document = await vscode.workspace.openTextDocument(fullPath);
    return show(document.getText(), getHiddenPartsOf(document));
  }

  async function clearWorkspaceSettings() {
    for (const setting of Object.values(Settings)) {
      await config().update(`cloak.${setting}`, undefined, Workspace);
    }
  }

  suiteSetup(async () => await setupTestSuite(originalValues));
  setup(async () => {
    await config().update(colors, undefined, Global);
    await clearWorkspaceSettings();
    await updateFiles(undefined);
    await updateFileKeys(undefined);
    await updateHideComments(false);
    await updateEnvironmentKeys(TextMateScopeDefaults.envKeys);
  });
  teardown(async () => {
    await config().update(colors, undefined, Workspace);
    await clearWorkspaceSettings();
  });
  suiteTeardown(async () => {
    await config().update(colors, undefined, Global);
    await teardownTestSuite(originalValues);
    fs.writeFileSync(settingsFile, originalSettings);
    fs.rmSync(folder, { recursive: true, force: true });
  });

  suite('Your own colors', () => {
    const mine = {
      comments: '#ff0000',
      '[Monokai]': { keywords: '#0000ff', textMateRules: [{ scope: 'string', settings: {} }] },
      textMateRules: [{ scope: 'keyword', settings: { fontStyle: 'bold' } }],
    };

    test('stay when secrets are hidden, shown and toggled', async () => {
      await config().update(colors, mine, Global);
      await executeCommand(Commands.hideSecrets);
      const { textMateRules, ...others } = userColors();
      assert.deepStrictEqual({ ...others, textMateRules: [textMateRules[0]] }, mine);
      assert.ok(names().includes('envKeys'));

      await executeCommand(Commands.showSecrets);
      assert.deepStrictEqual(userColors(), mine);
      await executeCommand(Commands.toggleSecrets);
      await executeCommand(Commands.toggleSecrets);
      assert.deepStrictEqual(userColors(), mine);
    });

    test('Show Secrets leaves nothing behind when there were none', async () => {
      await executeCommand(Commands.hideSecrets);
      await executeCommand(Commands.showSecrets);
      assert.strictEqual(userColors(), undefined);
    });

    test('hiding twice adds the rules once', async () => {
      await executeCommand(Commands.hideSecrets);
      await executeCommand(Commands.hideSecrets);
      assert.strictEqual(names().filter((name: string) => name === 'envKeys').length, 1);
    });

    test('damaged settings do not stop Hide Secrets', async () => {
      for (const damaged of ['text', [1], { textMateRules: 'x' }, { textMateRules: [null, 5] }]) {
        await config().update(colors, damaged, Global);
        await executeCommand(Commands.hideSecrets);
        assert.ok(names().includes('envKeys'), JSON.stringify(damaged));
        await executeCommand(Commands.showSecrets);
        assert.ok(!names().includes('envKeys'), JSON.stringify(damaged));
      }
    });
  });

  suite('A workspace with its own rules', () => {
    const workspaceRule = { scope: 'comment', settings: { fontStyle: 'italic' } };
    setup(async () => {
      await config().update(colors, { textMateRules: [workspaceRule] }, Workspace);
    });

    test('Hide, Show and Toggle Secrets still work', async () => {
      await executeCommand(Commands.hideSecrets);
      assert.strictEqual(await look('.env', 'KEY=x'), 'KEY=*');
      assert.strictEqual(await look('local.settings.json', '"a": "x"'), '"a": ***');
      await executeCommand(Commands.toggleSecrets);
      assert.strictEqual(await look('.env', 'KEY=x'), 'KEY=x');
      assert.strictEqual(await look('local.settings.json', '"a": "x"'), '"a": "x"');
      await executeCommand(Commands.toggleSecrets);
      assert.strictEqual(await look('.env', 'KEY=x'), 'KEY=*');
    });

    test('its rules are not copied to the user settings', async () => {
      await executeCommand(Commands.hideSecrets);
      assert.deepStrictEqual(
        userColors().textMateRules.filter((rule: any) => rule.scope === 'comment'),
        [],
      );
    });
  });

  suite('A workspace cannot show values your settings hide', () => {
    test('cloak.fileKeys cannot narrow a user pattern that is empty', async () => {
      await updateFiles(['local.settings.json']);
      await updateFileKeys('');
      await config().update('cloak.fileKeys', 'user', Workspace);
      await executeCommand(Commands.hideSecrets);
      assert.strictEqual(
        await look('local.settings.json', 'password: made-up'),
        'password: *******',
      );
    });

    test('cloak.fileKeys patterns from the user and the workspace both apply', async () => {
      await updateFiles(['local.settings.json']);
      await updateFileKeys('password');
      await config().update('cloak.fileKeys', 'token', Workspace);
      await executeCommand(Commands.hideSecrets);
      assert.strictEqual(
        await look('local.settings.json', 'password: a\ntoken: b'),
        'password: *\ntoken: *',
      );
    });

    test('cloak.hideComments cannot turn user comment hiding off', async () => {
      await updateFiles(['local.settings.json']);
      await updateHideComments(true);
      await config().update('cloak.hideComments', false, Workspace);
      await executeCommand(Commands.hideSecrets);
      const shown = await look('local.settings.json', '# a secret: x\npassword: made-up');
      assert.ok(!shown.includes('a secret'), shown);
      assert.ok(shown.endsWith('password: *******'), shown);
    });

    test('cloak.environmentKeys cannot take user scopes away', async () => {
      await config().update('cloak.environmentKeys', 'source.env', Workspace);
      const scopes = getEnvironmentKeys().split(',');
      assert.ok(scopes.includes('source.dotenv'));
      assert.ok(scopes.includes('source.env'));
      assert.strictEqual(envValuesAreHiddenInFull(), true);
    });
  });

  suite('.env files', () => {
    test('every value is hidden, whatever the file is called', async () => {
      await executeCommand(Commands.hideSecrets);
      for (const file of ['.env', '.env.local', 'prod.env']) {
        assert.strictEqual(await look(file, 'A="b\nc="\nD=(e)'), 'A=**\n***\nD=***', file);
      }
      assert.strictEqual(await look('notes.txt', 'A=b'), 'A=b');
    });

    test('nothing is hidden after Show Secrets', async () => {
      await executeCommand(Commands.hideSecrets);
      await executeCommand(Commands.showSecrets);
      assert.strictEqual(await look('.env', 'A=b'), 'A=b');
    });

    test('cloak.fileKeys does not narrow them, even when they are listed', async () => {
      await updateFiles(['.env']);
      await updateFileKeys('token');
      await executeCommand(Commands.hideSecrets);
      assert.strictEqual(await look('.env', 'A=b'), 'A=*');
    });

    test('values someone chose to keep visible stay visible', async () => {
      await updateEnvironmentKeys('string.quoted.double.dotenv');
      await executeCommand(Commands.hideSecrets);
      assert.strictEqual(await look('.env', 'A=b'), 'A=b');
    });

    test('scopes from before VS Code had .env support still hide everything', async () => {
      await updateEnvironmentKeys('string.quoted.double.env,source.env');
      await executeCommand(Commands.hideSecrets);
      assert.strictEqual(await look('.env', 'A=b'), 'A=*');
    });

    test('added scopes still hide everything', async () => {
      await updateEnvironmentKeys(`${TextMateScopeDefaults.envKeys}, my.scope`);
      await executeCommand(Commands.hideSecrets);
      assert.strictEqual(await look('.env', 'A=b'), 'A=*');
    });
  });

  test('a workspace can add to cloak.files but not take files off', async () => {
    await updateFiles(['mine.json']);
    await config().update('cloak.files', ['theirs.json'], Workspace);
    await executeCommand(Commands.hideSecrets);
    assert.strictEqual(await look('mine.json', '"a": 1'), '"a": *');
    assert.strictEqual(await look('theirs.json', '"a": 1'), '"a": *');
    assert.strictEqual(await look('local.settings.json', '"a": 1'), '"a": 1');
  });

  test('the status bar says whether secrets are hidden', async () => {
    await executeCommand(Commands.hideSecrets);
    assert.strictEqual(getStatusBarItem().text, '$(eye-closed) Cloak');
    assert.match(String(getStatusBarItem().tooltip), /are hidden/);
    await executeCommand(Commands.showSecrets);
    assert.strictEqual(getStatusBarItem().text, '$(eye) Cloak');
    assert.match(String(getStatusBarItem().tooltip), /are showing/);
  });

  test('Cloak runs in Restricted Mode, where a folder cannot change its settings', () => {
    const { capabilities, contributes } = getExtension()!.packageJSON;
    const { supported, restrictedConfigurations } = capabilities.untrustedWorkspaces;
    assert.strictEqual(supported, 'limited');
    assert.deepStrictEqual(
      [...restrictedConfigurations].sort(),
      Object.keys(contributes.configuration.properties).sort(),
    );
  });

  test('VS Code does not suggest words from .env files', () => {
    const { contributes } = getExtension()!.packageJSON;
    assert.strictEqual(
      contributes.configurationDefaults['[dotenv]']['editor.wordBasedSuggestions'],
      'off',
    );
  });
});
