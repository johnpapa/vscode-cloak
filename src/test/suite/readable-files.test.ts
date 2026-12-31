import * as assert from 'assert';
import { getHiddenConfParts, IHiddenPart } from '../../hidden-text';
import { getHiddenMarkdownParts } from '../../markdown-text';

// What stands between « and » has to be hidden, and everything else has to stay visible
const markdown = `
# Shop app

[![build](https://ci.example/a.svg?branch=main)](https://ci.example/a)

Install it, then read the [docs](https://docs.example/start). It needs Node 22.1 or later.

- fast
- works with \`cloak.files\`
1. Run \`npm test\`.

> The token is required, and the password is never stored.

## Password reset

Click the link in the mail. Choose a new password that has 12 letters or more.
~~
password: «made-up»
**Password**: «correct horse battery staple»
- **API key:** «made up»
* Token - «abc123»
The password is «hunter».
The admin password is «\`made-up\`», and the user is Sam.
Set \`API_KEY\` to «\`made-up\`» first.
Log in with password «hunter2» on the site.
Send \`DB_PASSWORD=«made-up»\` or \`login --password «made-up» --user sam\`.
Open https://a.example/?token=«made-up»&page=2 now.
Use postgres://sam:«made-up»@db.example/shop for the database.
~~
The deploy uses «ghp_abcdefghijklmnopqrstuvwxyz0123456789», and Sam knows why.
The other one is «AKIAIOSFODNN7EXAMPLE».
~~
| Setting | Description |
| --- | --- |
| token | The token to use |
| region | Where it runs |
~~
| name | value |
| ---- | ----- |
| region | east |
| api key | «made-up» |
~~
| User | Password |
| ---- | -------- |
| sam | «made-up» |
~~
## Passwords

«- hunter»
- mail: «made-up»
- bob / «made-up»

Ask Sam when one doesn't work.

## Next steps

- region: east
- logo
~~
API key

«made-up»

Then start the app.
~~
The password is:

\`\`\`
«made-up»
\`\`\`

\`\`\`bash
# Get the code
npm install
export API_TOKEN=«made-up»
npm start -- --port 8080
\`\`\`

\`\`\`yaml
region: east
password: «made-up»
secrets:
  «- one»
  «- two»
\`\`\`

\`\`\`js
const app = start();
const password = «'made-up';»
app.listen(8080);
\`\`\`
~~
---
title: Shop
password: «made-up»
---

Hello there.
`;

const conf = `
user www-data;
listen 80;
allow from 10.0.0.0/8
server {
  listen 443 ssl;
  server_name shop.example;
  secure_link_secret «made-up;»
  location / {
    proxy_pass http://app:8080;
    proxy_set_header X-Token «"made-up";»
    gzip on;
  }
}
restart after a change
~~
requirepass-token «made-up»
maxmemory 100mb
save 900 1
~~
[server]
region = east
allowed hosts = a.example
restart after a change

[secrets]
«mail = made-up»
«one two»

[notes]
Ask Sam before you change this.
~~
password
  «made-up»
port 80
~~
password =
«made-up»
port 80
~~
secret «"db" {»
  «login made-up»
  «made-up»
}
listen 80;
~~
start with ghp_abc and «ghp_abcdefghijklmnopqrstuvwxyz0123456789»
`;

const keys = /password|token|secret|api.?key/i;

function check(marked: string, getParts: (lines: string[]) => IHiddenPart[]) {
  const lines = marked.replace(/[«»]/g, '').split('\n');
  const shown = lines.map((text) => [...text]);
  getParts(lines).forEach(({ line, start, end }) => {
    shown[line].fill('*', start, end);
  });
  const expected = marked
    .split('\n')
    .map((text) => text.replace(/«([^»]*)»/g, (_, secret: string) => '*'.repeat(secret.length)));
  // Spaces and the marks right after a value don't matter
  const compare = (text: string) => text.replace(/\*[*\s.;,`]*(?=\W|$)|\*+/g, '*').trimEnd();
  assert.deepStrictEqual(
    shown.map((text) => compare(text.join(''))),
    expected.map(compare),
  );
}

suite('Files that stay readable', () => {
  markdown
    .trim()
    .split('\n~~\n')
    .forEach((text) => {
      test(`Markdown: ${JSON.stringify(text).slice(0, 60)}`, () =>
        check(text, (lines) => getHiddenMarkdownParts(lines, keys)));
    });
  conf
    .trim()
    .split('\n~~\n')
    .forEach((text) => {
      test(`.conf: ${JSON.stringify(text).slice(0, 60)}`, () =>
        check(text, (lines) => getHiddenConfParts(lines, { keys, hideComments: true })));
    });
  ['a'.repeat(100000), 'a b '.repeat(30000), '`a` '.repeat(30000), 'token '.repeat(20000)].forEach(
    (text) => {
      test(`stays fast: ${text.slice(0, 10)}`, () => {
        const start = Date.now();
        getHiddenMarkdownParts([text], keys);
        const time = Date.now() - start;
        assert.ok(time < 1000, `${time} ms`);
      });
    },
  );
});
