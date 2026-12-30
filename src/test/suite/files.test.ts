import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { getHiddenParts } from '../../hidden-text';
import { getHiddenPartsOf } from '../../files';
import { Commands, getExtension, ISettings } from '../../models';
import { updateFileKeys, updateFiles } from '../../configuration';
import { executeCommand } from './lib/constants';
import { show } from './lib/show';
import { setupTestSuite, teardownTestSuite } from './lib/setup-teardown-test-suite';

const hide = (text: string, keys?: RegExp, hideComments = true) =>
  show(text, getHiddenParts(text.split('\n'), { keys, hideComments }));

suite('Values in other files', () => {
  suite('Every value', () => {
    const cases: [string, string, string][] = [
      ['JSON text', '  "Key": "madeup",', '  "Key": *********'],
      ['JSON number', '  "Port": 7071', '  "Port": ****'],
      ['JSON true or false', '  "On": true,', '  "On": *****'],
      ['JSON name with a colon', '"a:b": "x"', '"a:b": ***'],
      ['JSON name with a quote', '"a\\"b": "x"', '"a\\"b": ***'],
      ['JSON without spaces', '{"a":"x","b":"y"}', '*****************'],
      ['nested JSON', '{\n  "a": {\n    "b": "x"\n  }\n}', '{\n  "a": {\n    "b": ***\n  }\n}'],
      ['nested JSON on one line', '"a": { "b": "x" }', '"a": ************'],
      ['JSON list', '"a": [\n  "x",\n  "y:z"\n]', '"a": [\n  ****\n  *****\n]'],
      ['web address in a list', '- https://me:pw@host', '********************'],
      ['YAML value', 'key: made up', 'key: *******'],
      ['YAML list of names and values', '- name: a\n  value: b', '- name: *\n  value: *'],
      ['YAML text block', 'key: |\n  ab: c\n  de==\nnext: x', 'key: *\n  *****\n  ****\nnext: *'],
      ['YAML value that wraps', 'key: ab\n  cd: e', 'key: **\n  *****'],
      ['YAML text block in a list', '- |\n  ab: c\n- d: e', '***\n  *****\n- d: *'],
      ['INI value', 'key = made=up', 'key = *******'],
      ['properties value with a colon', 'key:madeup', '**********'],
      ['connection string', '"Db": "Server=x;Password=y"', '"Db": *********************'],
      ['quoted value over several lines', 'key="ab\ncd=\nef"\nb=x', 'key=***\n***\n***\nb=*'],
      ['triple-quoted value', 'key = """\na = b\n"""\nb = x', 'key = ***\n*****\n***\nb = *'],
      ['line that ends in a backslash', 'key=ab\\\ncd=ef\nb=x', 'key=***\n*****\nb=*'],
      ['heredoc', 'key = <<EOT\nab=c\nEOT\nb = x', 'key = *****\n****\nEOT\nb = *'],
      ['end of an encoded value', 'bWFkZXVw==', '**********'],
      ['text with no name', 'made up', '*******'],
      ['XML', '<add key="a" value="b" />', '<add key=****************'],
      ['XML text that ends in =', '<token>bWFkZXVw==</token>', '*************************'],
      ['XML text before an attribute', '<a>made-up</a><b id="1"/>', '*************************'],
      ['XML text from the line above', 'made-up</a><b id="1"/>', '**********************'],
      ['connection string in XML', '<a>Server=x;Password=y</a>', '**************************'],
      ['list item with a comment', '- made-up # note: old', '*********************'],
      ['list item with // and =', '- made-up // a=b', '****************'],
      ['encoded value with a comment', '- bWFkZXVw== # old', '******************'],
      ['encoded value with a comma', '- bWFkZXVw=,', '************'],
      ['encoded value with one = and a comment', '- bWFkZXVw= # old', '*****************'],
      ['value with no clear name, several lines', 'a<b> = "x\nc: d\n"', '*********\n****\n*'],
      ['value after a comment, several lines', 'a # b = "x\nc: d\n"', '**********\n****\n*'],
      ['quoted name with < or #', '"a <b> # c": x', '"a <b> # c": *'],
      ['name with a # in it', 'C# key: x', 'C# key: *'],
      ['comment', '# old: x', '********'],
      ['emoji', '"k": "🔑x"', '"k": *****'],
      ['nothing', '', ''],
    ];
    cases.forEach(([name, text, expected]) => {
      test(`hides: ${name}`, () => assert.strictEqual(hide(text), expected));
    });

    const notComments = [
      '//registry.npmjs.org/:_authToken=made-up',
      '//npm.example.com/:_password = "made-up"',
      '//host:8080/a/:_authToken=made-up',
      '--password=made-up',
    ];
    notComments.forEach((text) => {
      test(`hides with hideComments off: ${text}`, () =>
        assert.ok(!hide(text, undefined, false).includes('made-up')));
    });

    test('notes stay visible when hideComments is off', () => {
      [
        '// a note: x',
        '//note = x',
        '-- a note',
        '; a=b',
        '// see https://a.b/?c=d',
        '//TODO:a=b',
        '--a=b c',
      ].forEach((text) => assert.strictEqual(hide(text, undefined, false), text));
    });

    test('comments stay visible when hideComments is off', () => {
      assert.strictEqual(hide('# a note\nkey: x', undefined, false), '# a note\nkey: *');
    });
  });

  suite('Only names that match', () => {
    const keys = /password|token|secret/i;
    const cases: [string, string, string][] = [
      ['leaves other values', '"Name": "app",', '"Name": "app",'],
      ['JSON', '"API_TOKEN": "x",', '"API_TOKEN": ****'],
      ['PowerShell', '$Password = "x"', '$Password = ***'],
      ['code', 'const token = "x";', 'const token = ****'],
      ['several on one line', '{"a":1,"token":"x"}', '{"a":1,"token":****'],
      ['connection string', '"Db": "Server=x;Password=y"', '"Db": "Server=x;Password=**'],
      ['XML attribute', '<add key="Token" value="x" />', '<add key="Token" value=******'],
      [
        'XML value before its name',
        '<add value="x" key="token" />',
        '<add value=******************',
      ],
      [
        'XML value over several lines after another one',
        '<a id="1" token="x\nb=\nc" />',
        '<a id=************\n**\n*****',
      ],
      ['XML element', '<password>x</password>', '<password>************'],
      ['commented line', '# token: x', '# token: *'],
      ['everything inside', 'secrets:\n  a: x\nb: y', 'secrets:\n  ****\nb: y'],
      ['a list', '"tokens": [\n  "x"\n],\n"b": 1', '"tokens": [\n  ***\n],\n"b": 1'],
      ['a list at the same depth', 'tokens:\n- x\nb: 1', 'tokens:\n***\nb: 1'],
      ['a bracket on its own line', '"secret":\n{\n  "a": 1\n}', '"secret":\n{\n  ******\n}'],
      ['a mention without a value', 'getToken()', 'getToken()'],
    ];
    cases.forEach(([name, text, expected]) => {
      test(name, () => assert.strictEqual(hide(text, keys), expected));
    });
  });

  suite('In the editor', () => {
    const originalValues = {} as ISettings;
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'cloak-files-'));
    const text = '{\r\n  "Name": "app",\r\n  "Token": "x"\r\n}';
    const allHidden = '{\n  "Name": ******\n  "Token": ***\n}';
    const nothingHidden = '{\n  "Name": "app",\n  "Token": "x"\n}';

    async function look(file: string) {
      const fullPath = path.join(folder, file);
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      fs.writeFileSync(fullPath, text);
      const document = await vscode.workspace.openTextDocument(fullPath);
      return show(document.getText(), getHiddenPartsOf(document));
    }

    suiteSetup(async () => await setupTestSuite(originalValues));
    setup(async () => {
      await updateFiles(undefined);
      await updateFileKeys(undefined);
      await executeCommand(Commands.hideSecrets);
    });
    suiteTeardown(async () => {
      await executeCommand(Commands.showSecrets);
      await teardownTestSuite(originalValues);
      fs.rmSync(folder, { recursive: true, force: true });
    });

    test('local.settings.json is listed from the start, and other JSON files are not', async () => {
      const { properties } = getExtension()!.packageJSON.contributes.configuration;
      assert.deepStrictEqual(properties['cloak.files'].default, ['local.settings.json']);
      assert.strictEqual(await look('local.settings.json'), allHidden);
      assert.strictEqual(await look('api/local.settings.json'), allHidden);
      assert.strictEqual(await look('package.json'), nothingHidden);
      assert.strictEqual(await look('my-local.settings.json'), nothingHidden);
    });

    test('Show Secrets and Toggle Secrets work on listed files', async () => {
      await executeCommand(Commands.showSecrets);
      assert.strictEqual(await look('local.settings.json'), nothingHidden);
      await executeCommand(Commands.toggleSecrets);
      assert.strictEqual(await look('local.settings.json'), allHidden);
    });

    test('files can be listed by pattern, relative path and full path', async () => {
      await updateFiles(['*.secret.json', './config/a.json', path.join(folder, 'full.json')]);
      assert.strictEqual(await look('x/b.secret.json'), allHidden);
      assert.strictEqual(await look('config/a.json'), allHidden);
      assert.strictEqual(await look('full.json'), allHidden);
      assert.strictEqual(await look('other/a.json'), nothingHidden);
    });

    test('an empty list turns it off', async () => {
      await updateFiles([]);
      assert.strictEqual(await look('local.settings.json'), nothingHidden);
    });

    test('damaged list entries are skipped', async () => {
      await updateFiles([5, null, ' ', 'a.json'] as unknown as string[]);
      assert.strictEqual(await look('a.json'), allHidden);
      assert.strictEqual(await look('b.json'), nothingHidden);
    });

    test('cloak.fileKeys narrows it to matching names', async () => {
      await updateFileKeys('token');
      assert.strictEqual(
        await look('local.settings.json'),
        '{\n  "Name": "app",\n  "Token": ***\n}',
      );
    });

    test('a pattern that is not valid hides every value', async () => {
      await updateFileKeys('token(');
      assert.strictEqual(await look('local.settings.json'), allHidden);
    });
  });
});
