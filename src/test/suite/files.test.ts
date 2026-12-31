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
      ['bytes over several lines', 'key = b"""\na=b\n"""\nb = x', 'key = ****\n***\n***\nb = *'],
      ['line that ends in a backslash', 'key=ab\\\ncd=ef\nb=x', 'key=***\n*****\nb=*'],
      ['heredoc', 'key = <<EOT\nab=c\nEOT\nb = x', 'key = *****\n****\nEOT\nb = *'],
      ['end of an encoded value', 'bWFkZXVw==', '**********'],
      ['text with no name', 'made up', '*******'],
      ['a passphrase with = in it', 'correct horse=battery', '*********************'],
      ['a password with = in it', 'p@ss!w=x', '********'],
      ['a name after a command', 'export KEY=x', 'export KEY=*'],
      ['a name of two words', 'my key = x', '**********'],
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
      ['name with a # in it', 'C#key: x', 'C#key: *'],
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
      ['several on one line', '{"a":1,"token":"x"}', '*******************'],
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
      ['a mention without a value', 'getToken()', '**********'],
      ['a constant in PHP', "define('TOKEN', 'made-up');", '***************************'],
      ['a constant with = in it', "define('TOKEN', 'x=y');", '***********************'],
      ['a constant over lines', "define(\n  'TOKEN',\n  'x'\n);", '*******\n  ********\n  ***\n);'],
      ['a call', 'setPassword("x")', '****************'],
      ['a value after |', 'token|x', '*******'],
      ['a value after a comma', 'token,x', '*******'],
      ['one argument on each line', '- --token\n- x\n- y', '*********\n***\n***'],
      ['arguments in JSON', '"--token",\n"x",\n"y"', '**********\n****\n***'],
      ['a name, then its value below', 'Token\nx\ny\na: b', '*****\n*\n*\na: b'],
      ['a name, then another setting', 'token\na = b', '*****\n*****'],
      ['a later name', '"type": "token", "value": "x"', '"type": "token", "value": ***'],
      // Headings
      [
        'a heading, up to the next one',
        '[secrets]\na = x\n\n  b: y\n[other]\nc = z',
        '[secrets]\n*****\n\n  ****\n[other]\nc = z',
      ],
      [
        'TOML headings',
        '[[secrets]]\na = 1\n[db.secret.x]\nb = 2\n[db]\nc = 3',
        '[[secrets]]\n*****\n[db.secret.x]\n*****\n[db]\nc = 3',
      ],
      [
        'lists and text that look like a heading',
        '[secrets]\na = [\n["x"],\n[1]\n]\nb = """\n[c]\n"""\nd = y\n[e]\nf = z',
        '[secrets]\n*****\n******\n***\n*\n*******\n***\n***\n*****\n[e]\nf = z',
      ],
      // Blocks
      [
        'after a comment without spaces before it',
        'secrets:\n  a: x\n# note\n  b: y\nc: z',
        'secrets:\n  ****\n# ****\n  ****\nc: z',
      ],
      [
        'after a template line without spaces before it',
        'secrets:\n  a: x\n{{- if .b }}\n  b: y\n{{- end }}\nc: z',
        'secrets:\n  ****\n{{- if .b }}\n  ****\n{{- end }}\nc: z',
      ],
      [
        'a block without indenting',
        '"secrets": {\n"a": {\n"b": "x"\n},\n"c": "y"\n},\n"d": "z"',
        '"secrets": {\n******\n********\n**\n********\n},\n"d": "z"',
      ],
      [
        'a block without indenting, with its bracket on its own line',
        '"secrets":\n{\n"a": "x"\n},\n"d": "z"',
        '"secrets":\n{\n********\n},\n"d": "z"',
      ],
      [
        'a block with brackets in text and in a comment',
        '"secrets": [\n"a]",\n"b", // ]\n"c"\n]\n"d": "z"',
        '"secrets": [\n*****\n*********\n***\n]\n"d": "z"',
      ],
      [
        'an XML block without indenting',
        '<secrets>\n<a>x</a>\n<b>y</b>\n</secrets>\n<c>z</c>',
        '<secrets>\n********\n********\n</secrets>\n<c>z</c>',
      ],
      [
        'a block without a colon',
        'secrets {\na = "x"\n}\nvariable "db_token" {\n  b = "y"\n}\nc = "z"',
        'secrets {\n*******\n}\nvariable "db_token" {\n  *******\n}\nc = "z"',
      ],
      [
        'only its own object',
        '{\n"token": "x"\n},\n{\n"b": 1\n}',
        '{\n"token": ***\n},\n{\n"b": 1\n}',
      ],
      ['a password that ends in a bracket', 'password: ab{\nc: z', 'password: ***\nc: z'],
      // Text over several lines
      ['b"""', 'token = b"""\nx=\ny\n"""\nc = z', 'token = ****\n**\n*\n***\nc = z'],
      ["rb'''", "token = rb'''x\ny'''\nc = z", 'token = ******\n****\nc = z'],
      ['dedent("""', 'token = dedent("""\nx\n""")\nc = z', 'token = **********\n*\n****\nc = z'],
      ['an apostrophe', "password: don't\nc: z", 'password: *****\nc: z'],
      // Only a space between
      ['a space', 'password x', '**********'],
      ['a space, and the value looks like a name', 'password a:b=\nc: z', '*************\nc: z'],
      ['a space, and an encoded value', 'password bWFk==', '***************'],
      ['a space, and a comment', 'password x1 # note: y', '*********************'],
      ['netrc', 'machine a.b login me password x', '*******************************'],
      ['a flag', 'run: login --token x', 'run: login --token *'],
      ['a flag in a list', '["login", "--password", "x"]', '****************************'],
      ['a name of several words', 'Secret access key: x', '********************'],
      [
        'a name with a type',
        '"type": "password", "value": "x"',
        '"type": "password", "value": ***',
      ],
      // Labels
      ['a label', 'Enter token:\nx\ny\n\nc: z', '************\n*\n*\n\nc: z'],
      [
        'a block after a label in quotes',
        'a: "Enter token:"\nsecrets = {\n  "b": "x",\n  "c": "y"\n}\nd: z',
        'a: "Enter token:*\nsecrets = {\n  *********\n  ********\n}\nd: z',
      ],
      ['a name without a value', 'password:\nc: z\ntoken=\n[d]', 'password:\nc: z\n******\n[d]'],
    ];
    cases.forEach(([name, text, expected]) => {
      test(name, () => assert.strictEqual(hide(text, keys), expected));
    });

    // Each of these has to stop hiding, or go on hiding, at the right line
    const limits: [string, string][] = [
      [
        'a comment that mentions a name',
        '# secret settings for web\n  web: V\n  db: V\n// The key and token\n  c: V',
      ],
      [
        'a comment above a value over several lines',
        'db {\n# the token is below\n  secret = "S\nS\nS"\n}\nc: V',
      ],
      ['a backslash in a block', 'secrets:\n  a: S\\\nS\n  b: S\nc: V'],
      ['a quote in a password', 'password: aB3`S\nc: V\nd: V'],
      ['a quote after a letter', 'password: b"9S\nc: V\ntoken: "S\nS\nS"\nd: V'],
      ['a backtick under a heading', '[secrets]\na = aB3`S\n; use `S\n[c]\nd = V'],
      ['<< in a password', 'secrets:\n  a: p<<S\nc: V'],
      ['a heredoc in a block', 'secrets:\n  a: <<EOT\nS\nEOT\n  b: S\nc: V'],
      ['a list in a list', '"a": [\n  ["b"],\n  ["token"]\n],\n"c": "V"'],
      ['a list below its name', 'needs:\n  [build-secrets]\nc: V'],
      ['headings with a - or a number', '[secrets]\na = S\n[1b-2]\nc = V'],
      ['a heading in quotes', '[secrets]\na = S\n["b.c"]\nd = V\n[*.md]\ne = V'],
      ['a heading with spaces before it', '  [secrets]\n  a = S\nc: V'],
      ['a tag that is never closed', '<input name="password">\n<p>V</p>'],
      ['a tag in a comment', '<!-- <password> goes here -->\n<p>V</p>'],
      ['a bracket in a comment', '"secrets": {\n"a": "S", /* { */\n"b": "S"\n},\n"c": "V"'],
      ['a template as a name', '{{ .a.secretName }}: |\n  S\n  S\nc: V'],
      [
        'template tags on their own',
        '{{- if .token }}{{ .b }}\n  c: V\n{% if key token %}\n  d: V',
      ],
      ['a flag', 'helm install \\\n  --set tls.token="S\nS\nS"\nc: V'],
      ['a value in a comment', '# secret: "S\n# S\n# S"\n# c: V\nd: V'],
      ['a value in a comment that ends in a backslash', '# token=S\\\n#   S\n# c: V\nd: V'],
      ['a value in a comment that never ends', '# secret: "S\n# S\nc: V'],
      ['a comment over several lines', '/* password: S\n   S */\nc: V'],
    ];
    limits.forEach(([name, text]) => {
      test(`stops at the right line: ${name}`, () => {
        const shown = hide(text, keys);
        const count = (of: string) => of.split(/\bV\b/).length;
        assert.ok(!/S\b/.test(shown), shown);
        assert.strictEqual(count(shown), count(text), shown);
      });
    });

    test('long lines are quick', () => {
      const lines = [
        `"logo": "${'aGVsbG8'.repeat(20000)}"`,
        `{${'"a":1,"token":"x",'.repeat(20000)}}`,
        'token,'.repeat(20000),
        'a '.repeat(50000),
        `<a ${'token '.repeat(20000)}>`,
        '-'.repeat(100000),
        ' '.repeat(100000) + 'x',
        'token-'.repeat(20000),
        '['.repeat(100000),
        JSON.stringify({ body: JSON.stringify(Array(8000).fill({ a: 'b' })) }).slice(0, -2),
        `"secrets": { ${'\\"'.repeat(50000)}`,
        `${'key) token) '.repeat(10000)}= 1`,
        `[a${' '.repeat(100000)}x`,
        `"cert": "${'aB3dEf'.repeat(40000)}"`,
      ];
      [keys, /^token$/i, /token.*/i, /.*token.*/i, /\w*token\w*/i].forEach((pattern) =>
        lines.forEach((text) => {
          const start = Date.now();
          hide(text, pattern);
          const time = Date.now() - start;
          assert.ok(time < 2000, `${time} ms for ${pattern} on ${text.slice(0, 20)}`);
        }),
      );
    });

    const patterns: [RegExp, string, string][] = [
      [/password.*/i, '  password: x', '  password: *'],
      [/.*password/i, '  "db_password" = x', '  "db_password" = *'],
      [/^password$/i, '  password: x', '  password: *'],
      [/^password$/i, '  "password": "x"', '  "password": ***'],
      [/^password$/i, '- password: x', '- password: *'],
      [/^password$/i, '{ "a": 1, "password": "x" }', '***************************'],
      [/^password$/i, 'export password=x', 'export password=*'],
      [/^password$/i, '  <password>x</password>', '  <password>************'],
      [/^password$/i, '  login --password x', '  ******************'],
      [/^password$/i, 'db_password: x', 'db_password: x'],
      [/^db password$/i, '  db password: x', '  **************'],
      [/^token/i, '  tokenId: x', '  tokenId: *'],
      [/^token/i, '  myToken: x', '  myToken: x'],
      [/password=/i, 'password=x', 'password=*'],
      [/^secrets$/i, '[secrets]\na = x', '[secrets]\n*****'],
    ];
    patterns.forEach(([pattern, text, expected]) => {
      test(`the pattern ${pattern.source} on ${JSON.stringify(text)}`, () =>
        assert.strictEqual(hide(text, pattern), expected));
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

    test('capitals in a listed file do not matter', async () => {
      await updateFiles(['Local.Settings.JSON', path.join(folder, 'FULL.json')]);
      assert.strictEqual(await look('local.settings.json'), allHidden);
      assert.strictEqual(await look('full.json'), allHidden);
    });

    ['C:/Work/Keys.json', 'c:/work/keys.json', 'C:\\Work\\Keys.json', 'Work\\keys.json'].forEach(
      (entry) => {
        test(`a Windows path can be listed as ${entry}`, async () => {
          await updateFiles([entry]);
          const document = {
            uri: vscode.Uri.file('/C:/Work/Keys.json'),
            languageId: 'json',
            getText: () => text,
          } as vscode.TextDocument;
          assert.strictEqual(show(text, getHiddenPartsOf(document)), allHidden);
        });
      },
    );

    test('an extension can be listed', async () => {
      for (const entry of ['.json', 'json', '*.json']) {
        await updateFiles([entry]);
        assert.strictEqual(await look('config/a.json'), allHidden);
        assert.strictEqual(await look('a.txt'), nothingHidden);
      }
    });

    test('an empty list turns it off', async () => {
      await updateFiles([]);
      assert.strictEqual(await look('local.settings.json'), nothingHidden);
    });

    test('text in place of a list works', async () => {
      await updateFiles('a.json' as unknown as string[]);
      assert.strictEqual(await look('a.json'), allHidden);
      await updateFiles('b.json, *.{c,d}.json' as unknown as string[]);
      assert.strictEqual(await look('b.json'), allHidden);
      assert.strictEqual(await look('x.d.json'), allHidden);
      assert.strictEqual(await look('a.json'), nothingHidden);
    });

    const typed: unknown[] = [
      ['config'],
      ['config/'],
      ['/config/a.json'],
      ['${workspaceFolder}/config/a.json'],
      ['../config/a.json'],
      ['x.json, a.json'],
      'x.json; a.json',
      { 'a.json': true, 'b.json': false },
      'x.json a.json',
      'x.json\na.json',
      ['config//a.json'],
      ['config/./a.json'],
      ["'a.json'"],
      [['a.json']],
      [{ pattern: 'a.json' }],
      '["a.json"]',
      ['a.(jsonc|json)'],
      ['x.*|a.*'],
      ['a.@(jsonc|json)'],
      ['config/a.{yaml, json}'],
      ['a.jso?n'],
      ['a\\.json'],
      ['/a\\.json$/'],
      ['config/**.json'],
      ['${workspaceFolder:app}/config/a.json'],
      ['$PWD/config/a.json'],
      ['file:///config/%61.json'],
      { 'a.json': 'true' },
      { 'a.json': 1 },
    ];
    typed.forEach((value) => {
      test(`cloak.files can be typed as ${JSON.stringify(value)}`, async () => {
        await updateFiles(value as string[]);
        assert.strictEqual(await look('config/a.json'), allHidden);
        assert.strictEqual(await look('b.json'), nothingHidden);
      });
    });

    [
      '~',
      '${userHome}',
      '$HOME',
      '%USERPROFILE%',
      '${env:USERPROFILE}',
      '$env:USERPROFILE',
    ].forEach((home) => {
      test(`a file can start with ${home}`, async () => {
        await updateFiles([`${home}/.aws/credentials`]);
        const document = {
          uri: vscode.Uri.file(path.join(os.homedir(), '.aws/credentials')),
          languageId: 'plaintext',
          getText: () => text,
        } as vscode.TextDocument;
        assert.strictEqual(show(text, getHiddenPartsOf(document)), allHidden);
      });
    });

    test('a folder can be called [slug], and an accent can be typed in two ways', async () => {
      await updateFiles(['app/[slug]/a.json', 'cl\u00e9.json']);
      for (const name of ['/w/app/[slug]/a.json', '/w/cle\u0301.json']) {
        const uri = vscode.Uri.file(name);
        const document = { uri, languageId: 'json', getText: () => text } as vscode.TextDocument;
        assert.strictEqual(show(text, getHiddenPartsOf(document)), allHidden, name);
      }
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

    const lists = [
      'zip,token',
      'zip, token',
      'zip;token',
      'zip token',
      'zip | token',
      '/token/i',
      '|token|',
      '/zip/i, /token/i',
      'zip\\|token',
      '{zip,token}',
      'zip token api.key',
      '$token',
      '%token%',
      '<token>',
      '--token',
      '"zip" "token"',
      'zip/token',
      'zip & token',
      'zip + token',
      'zip and token',
      '(zip|token)=.*',
    ];
    lists.forEach((value) => {
      test(`cloak.fileKeys can be typed as ${value}`, async () => {
        await updateFileKeys(value);
        assert.strictEqual(
          await look('local.settings.json'),
          '{\n  "Name": "app",\n  "Token": ***\n}',
        );
      });
    });

    test('a pattern that is not valid hides every value', async () => {
      await updateFileKeys('token(');
      assert.strictEqual(await look('local.settings.json'), allHidden);
    });
  });
});
