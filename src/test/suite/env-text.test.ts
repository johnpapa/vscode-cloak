import * as assert from 'assert';
import { getHiddenEnvParts } from '../../env-text';
import { show } from './lib/show';

const hide = (text: string, hideComments = true) =>
  show(text, getHiddenEnvParts(text.split('\n'), hideComments));

suite('Values in .env files', () => {
  const cases: [string, string, string][] = [
    ['value', 'KEY=made up', 'KEY=*******'],
    ['exported value', 'export KEY=x', 'export KEY=*'],
    ['spaces around =', '  my.key-1 = x ', '  my.key-1 = * '],
    ['brackets', 'KEY=a(b)[c]{d}', 'KEY=**********'],
    ['value with a comment', 'KEY=x # old', 'KEY=*******'],
    ['value with = in it', 'KEY=a=b==', 'KEY=*****'],
    ['no value', 'KEY=\nB=x', 'KEY=\nB=*'],
    ['quoted value', `A="x"\nB='y'\nC=\`z\`\nD=w`, 'A=***\nB=***\nC=***\nD=*'],
    ['quoted value over several lines', 'A="b\nc=\nd=e"\nF=g', 'A=**\n**\n****\nF=*'],
    ['escaped quote', 'A="b\\"\nc=d"\nE=f', 'A=****\n****\nE=*'],
    ['other quotes inside', `A="it's"\nB=x`, 'A=******\nB=*'],
    ['quote inside a value', `A=it's\nB=x`, 'A=****\nB=*'],
    ['Windows path', `A='C:\\d\\'\nB=x\nC='y'`, 'A=*******\nB=*\nC=***'],
    ['Windows path in double quotes', 'A="C:\\d\\"\nB=x', 'A=*******\nB=*'],
    ['name with : or [0]', 'a:b=x\nc[0]=y', 'a:b=*\nc[0]=*'],
    ['quote that never closes', 'A="b\nc=d', 'A=**\n***'],
    [
      'key block without quotes',
      'A=-----BEGIN KEY-----\nbWFk=\n-----END KEY-----\nB=x',
      `A=${'*'.repeat(19)}\n*****\n${'*'.repeat(17)}\nB=*`,
    ],
    [
      'key block on one line',
      'A="-----BEGIN KEY-----\\nab\\n-----END KEY-----"\nB=x',
      `A=${'*'.repeat(44)}\nB=*`,
    ],
    ['end of an encoded value', 'bWFkZXVw==', '**********'],
    ['end of an encoded value with a comment', 'bWFkZXVw== # old', '****************'],
    ['line with no name', 'made up\nkey: x', '*******\n******'],
    ['comment', '  # A=x', '  *****'],
    ['emoji', 'A=🔑x', 'A=***'],
    ['nothing', '\n  \n', '\n  \n'],
  ];
  cases.forEach(([name, text, expected]) => {
    test(`hides: ${name}`, () => assert.strictEqual(hide(text), expected));
  });

  test('comments stay visible when hideComments is off, except inside a value', () => {
    assert.strictEqual(hide('# a\nB="x\n# c"', false), '# a\nB=**\n****');
  });

  test('a large file is quick', () => {
    const started = Date.now();
    hide('A="b\nc=d"\n'.repeat(20000) + ' '.repeat(50000) + 'x' + '\\'.repeat(50000));
    assert.ok(Date.now() - started < 2000);
  });
});
