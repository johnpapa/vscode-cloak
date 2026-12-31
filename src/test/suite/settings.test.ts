import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { getHiddenPartsOf } from '../../files';
import { getStatusBarItem } from '../../statusbar';
import { Commands, getExtension, ISettings, TextMateScopeDefaults } from '../../models';
import {
  getEnvironmentKeys,
  getHideComments,
  getTextMateRules,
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

  suiteSetup(async () => await setupTestSuite(originalValues));
  setup(async () => {
    await config().update(colors, undefined, Global);
    await updateFiles(undefined);
    await updateFileKeys(undefined);
    await updateEnvironmentKeys(TextMateScopeDefaults.envKeys);
  });
  teardown(async () => {
    await config().update(colors, undefined, Workspace);
    await config().update('cloak.files', undefined, Workspace);
    await config().update('cloak.fileKeys', undefined, Workspace);
    await config().update('cloak.environmentKeys', undefined, Workspace);
    await config().update('cloak.hideComments', undefined, Workspace);
    await updateHideComments(false);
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

  suite('.env files', () => {
    test('every value is hidden, whatever the file is called', async () => {
      await executeCommand(Commands.hideSecrets);
      for (const file of [
        '.env',
        '.env.local',
        'prod.env',
        '.envrc',
        '.env-local',
        '.ENV.x',
        '.dev.vars',
        'a.env.prod',
      ]) {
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

  test('a workspace can add to cloak.fileKeys but not show what the user hides', async () => {
    const text = '"a": 1\n"b": 2\n"c": 3';
    await updateFiles(['mine.json']);
    await updateFileKeys('^a$');
    await config().update('cloak.fileKeys', '^b$', Workspace);
    await executeCommand(Commands.hideSecrets);
    assert.strictEqual(await look('mine.json', text), '"a": *\n"b": *\n"c": 3');
    await updateFileKeys('');
    assert.strictEqual(await look('mine.json', text), '"a": *\n"b": *\n"c": *');
  });

  test('a workspace cannot narrow a file on your list when you have no cloak.fileKeys', async () => {
    const text = '"a": 1\n"b": 2';
    await updateFiles(['mine.json']);
    await config().update('cloak.files', ['theirs.json'], Workspace);
    await config().update('cloak.fileKeys', '^b$', Workspace);
    await executeCommand(Commands.hideSecrets);
    assert.strictEqual(await look('mine.json', text), '"a": *\n"b": *');
    assert.strictEqual(await look('theirs.json', text), '"a": 1\n"b": *');
  });

  test('a workspace cannot take scopes away or show comments', async () => {
    await updateEnvironmentKeys('mine.a, mine.b');
    await updateHideComments(true);
    await config().update('cloak.environmentKeys', 'mine.b,theirs', Workspace);
    await config().update('cloak.hideComments', false, Workspace);
    assert.strictEqual(getEnvironmentKeys(), 'mine.a,mine.b,theirs');
    assert.strictEqual(getHideComments(), true);
    await updateHideComments(false);
    assert.strictEqual(getHideComments(), false);
    await config().update('cloak.hideComments', true, Workspace);
    assert.strictEqual(getHideComments(), true);
  });

  test('code with a name such as .env-config.ts stays code', async () => {
    const file = path.join(folder, '.env-config.json');
    fs.writeFileSync(file, '{ "a": 1 }');
    const document = await vscode.workspace.openTextDocument(file);
    assert.strictEqual(document.languageId, 'json');
    await executeCommand(Commands.hideSecrets);
    assert.deepStrictEqual(getHiddenPartsOf(document), []);
  });

  test('a listed file stays hidden after another one takes too long', async () => {
    await updateFiles(['*.yaml']);
    await updateFileKeys('(\\w+\\s?)+$|password');
    await updateHideComments(false);
    await executeCommand(Commands.hideSecrets);
    const before = await look('a.yaml', '# password: ZQ\nregion: east');
    assert.ok(!before.includes('ZQ'), before);
    const slow = await look('b.yaml', `${'a'.repeat(60)}!: ZQ\n# password: ZQ`);
    assert.ok(!slow.includes('ZQ'), slow);
    assert.strictEqual(await look('a.yaml', '# password: ZQ\nregion: east'), before);
  });

  test('a README is hidden only when it is in cloak.files', async () => {
    const text = 'Run it first.\npassword: ZQ';
    await updateFiles(['mine.yaml']);
    await updateFileKeys('password');
    await executeCommand(Commands.hideSecrets);
    assert.strictEqual(await look('README.md', text), text);
    await updateFiles(['*.md', '*.txt', '*.conf']);
    const hidden = 'Run it first.\npassword: **';
    assert.strictEqual(await look('README.md', text), hidden);
    assert.strictEqual(await look('notes.txt', text), hidden);
    assert.strictEqual(await look('app.conf', text), hidden);
    assert.strictEqual(await look('passwords.txt', text), `${'*'.repeat(13)}\npassword: **`);
  });

  test('a file set to Dotenv is hidden, whatever its name', async () => {
    const file = path.join(folder, '.env-local.json');
    fs.writeFileSync(file, 'API_KEY=ZQ');
    const opened = await vscode.workspace.openTextDocument(file);
    await executeCommand(Commands.hideSecrets);
    assert.deepStrictEqual(getHiddenPartsOf(opened), []);
    const document = await vscode.languages.setTextDocumentLanguage(opened, 'dotenv');
    assert.strictEqual(getHiddenPartsOf(document).length, 1);
  });

  test('a wide pattern in a workspace does not show what yours hides', async () => {
    const text = '<add value="Server=a;Password=b;User=c" key="MainSecret" />';
    await updateFiles(['web.config']);
    await executeCommand(Commands.hideSecrets);
    await updateFileKeys('secret|token');
    const hidden = await look('web.config', text);
    assert.ok(!hidden.includes('Password'), hidden);
    await config().update('cloak.fileKeys', 'user.*', Workspace);
    assert.strictEqual(await look('web.config', text), hidden);
    await config().update('cloak.fileKeys', undefined, Workspace);
    await updateFileKeys('secret|token|user.*');
    assert.strictEqual(await look('web.config', text), hidden);
  });

  ['(-+)*(token|secret)', '(.*,)*token'].forEach((pattern) => {
    test(`a pattern that takes forever on some lines hides every value: ${pattern}`, async () => {
      await updateFiles(['mine.yaml']);
      await updateFileKeys(pattern);
      await executeCommand(Commands.hideSecrets);
      const text = `${'-'.repeat(70)}\n${'1,'.repeat(70)}\na: 1`;
      assert.ok((await look('mine.yaml', text)).endsWith('a: *'));
    });
  });

  ['(\\w+\\s?)+$', '^([a-z]+[_-]?)+(key|secret)$'].forEach((pattern) => {
    test(`a pattern that takes forever hides every value: ${pattern}`, async () => {
      await updateFiles(['mine.json']);
      await updateFileKeys(pattern);
      await executeCommand(Commands.hideSecrets);
      assert.strictEqual(
        await look('mine.json', `"${'A'.repeat(50)}": 1\n"b": 2`),
        `"${'A'.repeat(50)}": *\n"b": *`,
      );
    });
  });

  test('.env files with other names are Dotenv files too', async () => {
    for (const name of ['.dev.vars', '.env-local', 'app.env.local', 'app.env.test.local', '.env']) {
      const file = path.join(fs.mkdtempSync(path.join(folder, 'e-')), name);
      fs.writeFileSync(file, 'A=1');
      assert.strictEqual((await vscode.workspace.openTextDocument(file)).languageId, 'dotenv');
    }
  });

  test('a scope setting that changes while secrets are hidden takes effect', async () => {
    await executeCommand(Commands.hideSecrets);
    await updateEnvironmentKeys('my.scope');
    const start = Date.now();
    const scope = () => getTextMateRules().find((rule) => rule.name === 'envKeys')?.scope;
    while (scope() !== 'my.scope' && Date.now() - start < 1500) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.strictEqual(scope(), 'my.scope');
  });

  test('Restore Default Scopes takes the settings out, so they follow the defaults', async () => {
    await updateEnvironmentKeys('my.scope');
    await executeCommand(Commands.restoreDefaultScopes);
    assert.strictEqual(
      vscode.workspace.getConfiguration('cloak').inspect('environmentKeys')?.globalValue,
      undefined,
    );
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
