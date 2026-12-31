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
~~
The deploy key:

«-----BEGIN PRIVATE KEY-----»
«MIIEvgIBADANBgkqhkiG9w0BAQEFAASCBKgwggSkAgEAAoIBAQC7VJTUt9Us8cKj»
«MzEfYyjiWA4R4/M2bS1GB4t7NXp98C3SC6dVMvDuictGeurT8jNbvJZHtCSuYEvu»
«-----END PRIVATE KEY-----»

Restart the app after that.
~~
«-----BEGIN PRIVATE KEY-----»
«MIIEvgIBADANBgkqhkiG9w0BAQEFAASCBKgwggSkAgEAAoIBAQC7VJTUt9Us8cKj»
Restart the app after that.
~~
Password for the staging admin account: «hunter»
The password for the admin user is: «hunter»
Admin password = «hunter»
Set the value of DB_PASSWORD = «hunter» in the file
Password:«hunter»
<b>Password:</b> «hunter»
The password for sam.smith: «hunter»
There are three ways to change the password that you use: by mail, by phone or here.
~~
password=«ab&cd»
(password=«ab)cd»
API_KEY=«ab'cd»
Use postgres://sam:«p@ss»@db.example/shop here.
Open http://localhost:3000/@sam or https://a.example/a/b/c now.
~~
Open https://a.example/login?user=sam&password=«hunter» now, or [here](https://a.example/?id=1&token=«abc»&page=2).
Send \`user=sam&password=«hunter»\` or \`Server=db;User=sam;Password=«hunter»\`.
~~
Password: «<hunter2>»
**API key:** «<abc>»
Password: <b>«hunter»
~~
> «-----BEGIN RSA PRIVATE KEY-----»
«> Proc-Type: 4,ENCRYPTED»
«>»
«> abcdefgh/zz==»
«> -----END RSA PRIVATE KEY-----»
>
> Restart the app after that.
~~
Run \`npm run token:refresh\` or pull repo/secret-manager:latest.
Grant \`secrets:read\` and \`tokens:write\`.
~~
## Token options

| Option | Default |
| ------ | ------- |
| color | blue |
~~
## Password hashing

\`\`\`
src/
hash.ts
\`\`\`
~~
## Secret scanning for your repo

- Fast
~~
| Password | User |
| -------- | ---- |
| «hunter» | sam |
~~
| Password | «hunter» |
| -------- | -------- |
~~
| Token | Default | Description |
| ----- | ------- | ----------- |
| color | blue | The color of the page |
~~
| Credential | Test user | Admin user |
| ---------- | --------- | ---------- |
| Password | «hunter» | «swordfish» |
~~
## Passwords

| Site | Login |
| ---- | ----- |
| mail | «hunter» |
| bank | «swordfish» |
~~
## API keys and shared tokens

- mail: «hunter»

## How to rotate a token

- mail: hunter
~~
## Passwords

\`\`\`
«sam hunter»
«bob swordfish»
\`\`\`

\`\`\`
npm install
\`\`\`
~~
Password:
«correct horse battery staple»
~~
Password:

\`\`\`
«correct horse battery staple»
\`\`\`
~~
- Password
  «- hunter»
- Region
  - east
~~
AWS secret token
«wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY»
~~
\`\`\`js
class TokenStore {
  save() {
    go();
  }
}
\`\`\`

\`\`\`bash
npm run token
npm run build
\`\`\`

\`\`\`
API token
«made-up»
\`\`\`
`;

// A pattern with `key` matches ordinary words too
const markdownWithKey = `
## Key features

- Fast
- Dark mode: built in

### Install

- Windows
~~
## Keyboard shortcuts

| Keyboard shortcut | Action |
| ----------------- | ------ |
| Ctrl+S | Save |
~~
| Key | Description |
| --- | ----------- |
| region | Where it runs |
~~
Key: «made-up»
keyboard and access key: «made-up»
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
include tokens.conf
listen 80;
root /srv;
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
  markdownWithKey
    .trim()
    .split('\n~~\n')
    .forEach((text) => {
      test(`Markdown with key: ${JSON.stringify(text).slice(0, 60)}`, () =>
        check(text, (lines) => getHiddenMarkdownParts(lines, /password|token|secret|key/i)));
    });
  conf
    .trim()
    .split('\n~~\n')
    .forEach((text) => {
      test(`.conf: ${JSON.stringify(text).slice(0, 60)}`, () =>
        check(text, (lines) => getHiddenConfParts(lines, { keys, hideComments: true })));
    });
  [
    'a'.repeat(100000),
    'a b '.repeat(30000),
    '`a` '.repeat(30000),
    'token '.repeat(20000),
    'x: '.repeat(60000) + 'token',
    '"id": 0, "name": "item", '.repeat(8000) + '"token": 1',
    'token' + ' '.repeat(50000) + 'x',
    '| password '.repeat(15000),
    '|'.repeat(4900) + '\n' + ('|'.repeat(4900) + '\n').repeat(40),
  ].forEach((text) => {
    test(`stays fast: ${text.slice(0, 10)}`, () => {
      const start = Date.now();
      getHiddenMarkdownParts(
        ['| a | b |', '| - | - |', ...text.split('\n'), `token ${text.slice(0, 4900)}`],
        keys,
      );
      const time = Date.now() - start;
      assert.ok(time < 1000, `${time} ms`);
    });
  });
  test('hides a very long line with a name that matches', () => {
    const text = 'x: '.repeat(3000) + 'token: made-up';
    assert.deepStrictEqual(getHiddenMarkdownParts(['Hello there.', text], keys), [
      { line: 1, start: 0, end: text.length },
    ]);
  });
});
