/**
 * Writes made-up files, in the formats people keep secrets in, for the test that looks for
 * secrets that show. The same seed always gives the same files.
 */

export interface IMadeUpFile {
  format: string;
  text: string;
  /** Which characters of the text are part of a secret. */
  secret: boolean[];
}

// Around each secret while a file is put together
const [open, close] = ['\u0001', '\u0002'];

type Pick = <T>(from: readonly T[]) => T;
type Pair = { name: string; value: string; isSecret: boolean };
type Writer = (pairs: Pair[], tools: ITools) => string;

interface ITools {
  pick: Pick;
  chance: (percent: number) => boolean;
}

const secretNames = [
  'password',
  'DB_PASSWORD',
  'dbPassword',
  'token',
  'apiToken',
  'GITHUB_TOKEN',
  'client_secret',
  'secret',
  'api-key',
  'API_KEY',
  'private_key',
  'encryption.key',
];
const otherNames = ['region', 'HOST', 'port', 'userName', 'log_level', 'max-size', 'app.title'];
const otherValues = ['east', 'localhost', '8080', 'admin', 'debug', '10', 'true'];

export function makeFile(seed: number): IMadeUpFile {
  let state = seed * 7919 + 1;
  const next = (below: number) => {
    state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
    return (state >>> 8) % below;
  };
  const pick: Pick = (from) => from[next(from.length)];
  const chance = (percent: number) => next(100) < percent;

  const text = (letters: string, length: number) =>
    Array.from({ length }, () => letters[next(letters.length)]).join('');
  const letters = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const word = () => text(letters, 3 + next(8));
  const makeSecret = () =>
    pick([
      () => text(letters, 12 + next(30)),
      () => `${text(letters + '+/', 20 + next(20))}${pick(['', '=', '=='])}`,
      () => text(letters + '!@#$%^&*()_+-={}[]|:;<>,.?/~', 8 + next(16)),
      () => [word(), word(), word()].join(' '),
      () => `${word()} ${word()}=${word()} ${word()}`,
      () => `${word()}: ${word()}`,
      () => `${word()} # ${word()}`,
      () => `${word()}'${word()}`,
      () => `${word()}"${word()}`,
      () => `https://${word()}:${word()}@${word()}.example/?a=${word()}&b=${word()}`,
      () => `Server=${word()};User=${word()};Pwd=${word()}`,
      () => `C:\\${word()}\\${word()}\\`,
      () => `${word()}{${word()}`,
      () => `ey${text(letters, 20)}.${text(letters, 20)}.${text(letters + '-_', 20)}`,
      () => `${next(1000000)}`,
    ])();

  const pairs = Array.from({ length: 2 + next(6) }, (): Pair => {
    const isSecret = chance(50);
    return isSecret
      ? { name: pick(secretNames), value: makeSecret(), isSecret }
      : { name: pick(otherNames), value: pick(otherValues), isSecret };
  });
  const format = pick(Object.keys(writers));
  return { format, ...readMarks(writers[format](pairs, { pick, chance })) };
}

function readMarks(marked: string) {
  let text = '';
  const secret: boolean[] = [];
  let isSecret = false;
  for (let i = 0; i < marked.length; i++) {
    if (marked[i] === open || marked[i] === close) {
      isSecret = marked[i] === open;
    } else {
      text += marked[i];
      secret.push(isSecret);
    }
  }
  return { text, secret };
}

const mark = (value: string) => `${open}${value}${close}`;
const markIf = ({ isSecret }: Pair, value: string) => (isSecret ? mark(value) : value);
const json = (value: string) => JSON.stringify(value);
const single = (value: string) => `'${value.replace(/([\\'])/g, '\\$1')}'`;
const xml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** What a value needs in formats without quotes: one line, no spaces at the ends. */
const lines = (pairs: Pair[], write: (pair: Pair) => string, between = '\n') =>
  pairs.map(write).join(between);
/** A value over several lines, such as a key. */
const wrap = (value: string) => value.match(/.{1,9}/g)!.map((part) => part.trim() || 'x');

const writers: Record<string, Writer> = {
  JSON: (pairs, { pick }) => {
    const indent = pick(['  ', '    ', '\t', '']);
    const [colon, end] = [pick([': ', ':', ' : ']), pick(['\n', '\r\n'])];
    const body = lines(
      pairs,
      (pair) => indent + json(pair.name) + colon + markIf(pair, json(pair.value)),
      `,${end}`,
    );
    return `{${end}${body}${end}}`;
  },
  'JSON on one line': (pairs) =>
    `{${lines(pairs, (pair) => `${json(pair.name)}:${markIf(pair, json(pair.value))}`, ',')}}`,
  'JSON blocks': (pairs, { pick }) => {
    const indent = pick(['  ', '\t', '']);
    return `{\n${lines(
      pairs,
      (pair) =>
        `${indent}${json(pair.name)}: ${pick([
          () => `{\n${indent}${indent}"a": ${markIf(pair, json(pair.value))}\n${indent}}`,
          () => `[\n${indent}${indent}${markIf(pair, json(pair.value))}\n${indent}]`,
          () => `[${markIf(pair, json(pair.value))}]`,
          () =>
            `\n${indent}{\n${indent}${indent}"a": ${markIf(pair, json(pair.value))}\n${indent}}`,
        ])()}`,
      ',\n',
    )}\n}`;
  },
  'names and values apart': (pairs, { pick }) =>
    pick([
      () =>
        lines(pairs, (pair) => `- name: ${pair.name}\n  value: ${markIf(pair, json(pair.value))}`),
      () =>
        `[\n${lines(
          pairs,
          (pair) =>
            `  {\n    "name": "${pair.name}",\n    "value": ${markIf(pair, json(pair.value))}\n  }`,
          ',\n',
        )}\n]`,
      () =>
        `[\n${lines(
          pairs,
          (pair) =>
            `  {\n    "value": ${markIf(pair, json(pair.value))},\n    "enabled": true,\n    "key": "${pair.name}"\n  }`,
          ',\n',
        )}\n]`,
      () =>
        lines(
          pairs,
          (pair) =>
            `<param>\n  <param-name>${pair.name}</param-name>\n  <type>text</type>\n  <param-value>${markIf(pair, xml(pair.value))}</param-value>\n</param>`,
        ),
      () =>
        `<dict>\n${lines(
          pairs,
          (pair) =>
            `  <key>${pair.name}</key>\n  <string>${markIf(pair, xml(pair.value))}</string>`,
        )}\n</dict>`,
    ])(),
  YAML: (pairs, { pick }) =>
    lines(pairs, (pair) => {
      const plain = /^[a-z\d][\w./-]*$/i.test(pair.value) ? pair.value : json(pair.value);
      return pick([
        () => `${pair.name}: ${markIf(pair, plain)}`,
        () => `- ${pair.name}: ${markIf(pair, single(pair.value))}`,
        () => `${pair.name}:\n  - ${markIf(pair, plain)}`,
        () => `${pair.name}:\n- ${markIf(pair, plain)}`,
        () => `${pair.name}:\n  a: ${markIf(pair, plain)}`,
        () =>
          `${pair.name}: |\n${wrap(pair.value)
            .map((part) => `  ${markIf(pair, part)}`)
            .join('\n')}`,
        () =>
          `${pair.name}:\n<<<<<<< HEAD\n  a: ${markIf(pair, plain)}\n=======\n  a: ${markIf(pair, plain)}\n>>>>>>> main`,
        () => `${pair.name}:\n{{- if .Values.a }} # note\n  a: ${markIf(pair, plain)}\n{{- end }}`,
        () => `a:\n  ${pair.name}: ${markIf(pair, plain)} # note`,
        () => `# ${pair.name}: ${markIf(pair, plain)}`,
        () => `${pair.name}:\n  a: b\n#  c: ${markIf(pair, plain)}\n  d: e`,
        () =>
          `- name: ${pair.name}\n  # value: ${markIf(pair, plain)}\n  value: ${markIf(pair, plain)}`,
      ])();
    }),
  INI: (pairs, { pick }) => {
    const equals = pick([' = ', '=']);
    return `[main]\n${lines(pairs, (pair) => pair.name + equals + markIf(pair, pair.value))}`;
  },
  'INI sections': (pairs) =>
    lines(pairs, (pair) => `[${pair.name}]\na = ${markIf(pair, pair.value)}\n`),
  TOML: (pairs, { pick }) =>
    lines(pairs, (pair) =>
      pick([
        () => `${pair.name} = ${markIf(pair, json(pair.value))}`,
        () => `${pair.name} = """\n${markIf(pair, wrap(pair.value).join('\n'))}\n"""`,
        () => `${pair.name} = [\n  ${markIf(pair, json(pair.value))},\n]`,
      ])(),
    ),
  XML: (pairs, { pick }) =>
    `<config>\n${lines(pairs, (pair) => {
      const value = markIf(pair, xml(pair.value));
      return pick([
        () => `  <${pair.name}>${value}</${pair.name}>`,
        () => `  <${pair.name}>\n    ${value}\n  </${pair.name}>`,
        () => `  <add key="${pair.name}" value="${value}" />`,
        () => `  <add value="${value}" key="${pair.name}" />`,
        () => `  <${pair.name}><![CDATA[${value}]]></${pair.name}>`,
      ])();
    })}\n</config>`,
  code: (pairs, { pick }) =>
    lines(pairs, (pair) => {
      const value = markIf(pair, pick([json, single])(pair.value));
      const name = pair.name.replace(/\W/g, '_');
      return pick([
        () => `const ${name} = ${value};`,
        () => `const ${name}: string = ${value};`,
        () => `define('${pair.name}', ${value});`,
        () => `define(\n  '${pair.name}',\n  ${value}\n);`,
        () => `$config['${pair.name}'] = ${value};`,
        () => `'${pair.name}' => ${value},`,
        () => `$${name} = ${value}`,
        () => `config.set('${pair.name}', ${value})`,
        () => `config.set('${pair.name}',\n    ${value})`,
        () => `config.set${name}(${value})`,
        () => `os.environ["${pair.name}"] = ${value}`,
        () => `public static final String ${name} = ${value};`,
        () => `${name} = (\n  ${value}\n)`,
        () => `if ${name} == ${value} then`,
        () => `// ${name} = ${value}`,
      ])();
    }),
  'code over several lines': (pairs, { pick }) =>
    lines(pairs, (pair) => {
      const name = pair.name.replace(/\W/g, '_');
      const value = markIf(pair, wrap(pair.value.replace(/["'`\\$]/g, '')).join('\n'));
      return pick([
        () => `const ${name} = \`\n${value}\n\`;`,
        () => `const ${name}: string = \`${value}\`;`,
        () => `var ${name} = []byte(\`${value}\`)`,
        () => `var ${name} = @"\n${value}\n";`,
        () => `$${name} = @"\n${value}\n"@`,
        () => `${name} = """\n${value}\n"""`,
        () => `${name} = dedent("""\n${value}\n""")`,
        () => `${name} = <<EOT\n${value}\nEOT`,
        () => `export ${name}="${value}"`,
      ])();
    }),
  shell: (pairs, { pick }) =>
    lines(pairs, (pair) => {
      const name = pair.name.replace(/\W/g, '_');
      const value = markIf(pair, json(pair.value));
      return pick([
        () => `export ${name}=${value}`,
        () => `${name}=${value}`,
        () => `login --${pair.name} ${value}`,
        () => `login --${pair.name}=${value}`,
        () => `login \\\n  --${pair.name} ${value}`,
        () => `helm install --set ${pair.name}=${value}`,
        () => `ENV ${name}=${value}`,
        () => `ENV ${name} ${value}`,
        () => `set ${name} ${value}`,
      ])();
    }),
  'arguments in a list': (pairs, { pick }) =>
    pick([
      () => lines(pairs, (pair) => `- --${pair.name}\n- ${markIf(pair, json(pair.value))}`),
      () =>
        `"args": [\n${lines(
          pairs,
          (pair) => `  "--${pair.name}",\n  ${markIf(pair, json(pair.value))}`,
          ',\n',
        )}\n]`,
      () =>
        `CMD [${lines(pairs, (pair) => `"--${pair.name}", ${markIf(pair, json(pair.value))}`, ', ')}]`,
    ])(),
  blocks: (pairs) =>
    lines(
      pairs,
      (pair) => `${pair.name.replace(/\W/g, '_')} {\n  a = ${markIf(pair, json(pair.value))}\n}`,
    ),
  table: (pairs, { pick }) => {
    const between = pick([',', ';', '\t', ' | ', ', ']);
    return lines(
      pairs,
      (pair) => `${pair.name}${between}${markIf(pair, pair.value.replace(/^=/, '-'))}`,
    );
  },
  notes: (pairs, { pick }) =>
    lines(pairs, (pair) =>
      pick([
        () => `${pair.name}\n${markIf(pair, pair.value)}\n`,
        () => `${pair.name}:\n${markIf(pair, wrap(pair.value).join('').replace(/[=:]/g, '-'))}\n`,
        () => `## ${pair.name}\n\n${markIf(pair, pair.value.replace(/[=:]|^#/g, '-'))}\n`,
        () => `The ${pair.name} is ${markIf(pair, pair.value)}`,
        () => `**${pair.name}**: ${markIf(pair, pair.value)}`,
        () => `${pair.name} - ${markIf(pair, pair.value)}`,
      ])(),
    ),
  keys: (pairs) =>
    lines(
      pairs,
      (pair) =>
        `-----BEGIN ${pair.isSecret ? 'RSA PRIVATE' : 'PUBLIC'} KEY-----\n` +
        `${mark(wrap(pair.value).join('\n'))}\n-----END KEY-----`,
    ),
};
