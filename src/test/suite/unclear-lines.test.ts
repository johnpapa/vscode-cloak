import * as assert from 'assert';
import { getHiddenEnvParts } from '../../env-text';
import { getHiddenParts, IHiddenPart } from '../../hidden-text';
import { show } from './lib/show';

/**
 * Text people really have in their files, where it isn't clear what is a name and what is a value.
 * `ZQ` marks what has to be hidden, and `VV` what has to stay visible. `~~` starts a new file.
 */
const onlyMatchingNames = `
-----BEGIN RSA PRIVATE KEY-----
MIIZQ
ZQ=
-----END RSA PRIVATE KEY-----
a: VV
~~
Private key:
-----BEGIN CERTIFICATE-----
MIIZQ
-----END CERTIFICATE-----
~~
---- BEGIN SSH2 ENCRYPTED ----
ZQa=
---- END SSH2 ----
a: VV
~~
const privateKey: string = \`-----BEGIN
ZQ
ZQ=a
\`;
const a = 'VV';
~~
var privateKey = []byte(\`x
a = ZQ
\`)
~~
var key = @"x
a = ZQ
";
~~
$key = @"
a = "ZQ
b = ZQ
"@
$a = "VV"
~~
$key = @'
b = ZQ
'@
~~
createPrivateKey(\`
b = ZQ\`)
~~
KEY: &str = "x
b = ZQ";
~~
const KEY: &str = r#"x
b = ZQ"#;
~~
key = RSA.new("x
b = ZQ")
~~
KEY=$'x
b=ZQ'
~~
kubectl create secret generic x --from-literal=key="ZQ
b=ZQ"
~~
define('DB_PASSWORD',
  'ZQ=a');
~~
x.setPassword(
    "ZQ")
~~
config.set('token',
'ZQ')
~~
os.environ.setdefault("API_KEY",
"ZQ")
~~
CMD ["x", "--token",
"ZQ"]
~~
CREATE USER a WITH PASSWORD
  'ZQ';
~~
# secrets:
#   db: ZQ
# a: VV
~~
# token:
#   ZQ
~~
# private_key: |
#   a=ZQ
b: VV
~~
# [secrets]
# a = ZQ
# [b]
# c = VV
~~
// "secrets": {
//   "a": "ZQ"
// },
// "b": "VV"
~~
## API token

ZQ
~~
**Password:**
ZQ
~~
Password
=====
ZQ
~~
Password (prod)
ZQ
~~
Password: (prod)
ZQ
~~
Root password?
ZQ
~~
token,ZQabc=
~~
token, ZQabc==
~~
password,ZQ9: old
~~
password ZQ: old
~~
password is ZQ: old
~~
<key>Password</key>
<string>ZQ</string>
<b>VV</b>
~~
$token = 'ZQ' .
'ZQ';
~~
tokens = %w[
ZQ
]
~~
- name: API_KEY
  value: ZQ
- name: region
  value: VV
~~
{
  "name": "API_KEY",
  "value": "ZQ"
},
{
  "name": "region",
  "value": "VV"
}
~~
<property>
  <name>db.password</name>
  <value>ZQ</value>
</property>
<property>
  <name>region</name>
  <value>VV</value>
</property>
~~
<configuration>
<password>ZQ</password>
<region>VV</region>
<server id="VV">
</server>
</configuration>
~~
{
  "token": "ZQ",
  "list": [
    "VV"
  ],
  "a": 1,
  "b": "VV"
}
~~
[default]
aws_secret_access_key = ZQ
region = VV
~~
[a]
region=VV
password=ZQ=
port=VV
~~
apiVersion: v1
kind: Secret
data:
  password: ZQ
  other: ZQ
---
kind: VV
~~
resource "aws_db" "x" {
  password = "ZQ"
  region   = "VV"
}
resource "aws_VV" "y" {
  a = "VV"
}
~~
password: 'C:\\temp\\'
a: VV
~~
key = 1 << SHIFT
a = VV
~~
SOME_KEY=\${KEY:-"x
a=ZQ"}
~~
Enter key: "5\\" disk"
a: VV
`;

const everyValue = `
alice,ZQpw,role=admin
~~
alice,ZQpw,note: rotate
~~
ERROR login with password ZQ failed: timeout
~~
Bearer ZQabc rejected: expired
~~
| admin | ZQpw | url: https://x |
~~
Wifi password is ZQ and the router: a
~~
admin / ZQpw url: x
~~
root ZQpw = prod box
~~
ENV TOKEN ZQ b=c
~~
export TOKEN ZQ b=c
~~
set password ZQ=1
~~
RUN login ZQ; x: y
~~
machine b login c password ZQ: d
~~
var k = @"
ZQ: x
ZQ = y";
~~
correct horseZQ=battery
~~
VV_a = x
export VV_b=x
const VV = 1
VV.a-b: 1
"VV a": 1
~~
a = 'C:\\temp\\'
VV = 1
~~
a = 1 << SHIFT
VV = 1
~~
a: |
  -----BEGIN KEY-----
  ZQ=
  -----END KEY-----
VV: x
`;

// Names and values on different lines, and blocks around lines that aren't clear
const severalLines = `
params:
- default: |
    ZQ one
    ZQ
  description: |
    VV and more
  name: password
- default: |
    VV one
  name: region
~~
env:
  - value: >-
      ZQ one

      ZQ two
    name: DB_PASSWORD
  - values:
      - ZQ1
      - ZQ one
    note: VV
    name: API_KEY
~~
{
  "value": [
    "ZQ one"
  ],
  "name": "password"
}
~~
note:

## Passwords

- mail: VV
- ZQ
~~
steps:
  - run: |
      VV ci
      # the token
      region: VV
      ZQ
~~
$passwords = ['main' => 'made #up',
'mail' => 'ZQ',
];
$a = 'VV';
~~
SECRETS = {'a': 'made #up',
'b': 'ZQ',
}
a = 'VV'
~~
SECRETS = {  # dev only
'a': 'ZQ',
}
a = 'VV'
~~
const secrets = ["p #1", // it's one
b: "ZQ",
];
const a = 'VV';
~~
const q = \`
query token {
  ZQ
}
\`;
const region = "VV";
const port = VV;
~~
items:
- data:
    a: ZQ
# note
  kind: Secret
~~
vars:
  user: VV
      ZQ
  region: VV
~~
steps:
  - run: |
      VV ci
      LS0tLS1CRUdJTiBDRVJUZQ
~~
steps:
  - run: |
      VV ci
      VV build -- --prod
      login made-up password ZQ
      the ZQ
  - about: >
      VV of the shop
      in two VV
    token: ZQ
ports:
  - VV and more
secrets:
  - ZQ and more
~~
[a]
deps =
    VV>=1.2,<3
    VV -m b
token =
    ZQ -m b
~~
b = [
  "VV", # note
  {name = "VV", c = "d"},
]
~~
a: b
this ZQ
~~
apiVersion: v1
data:
  dsn: ZQ
  username: ZQ
kind: Secret
metadata:
  creationTimestamp: "VV"
  name: shop
type: VV
~~
{
    "apiVersion": "v1",
    "data": {
        "dsn": "ZQ"
    },
    "kind": "Secret",
    "metadata": {
        "name": "VV"
    }
}
~~
kind: ConfigMap
data:
  a: VV
---
data:
  a: ZQ
kind: Secret
---
data:
  a: VV
kind: ConfigMap
~~
items:
- data:
    a: VV
  kind: ConfigMap
- data:
    a: ZQ
  kind: Secret
~~
secrets:
  mail: ZQ
#  stripe: ZQ
  slack: ZQ
# other: ZQ
  last: ZQ
#  old: ZQ
region: VV
~~
env:
  - name: DB_PASSWORD
    # value: ZQ
    #value: ZQ
    value: ZQ
  - name: region
    value: VV
~~
{
  "name": "DB_PASSWORD",
  // "value": "ZQ",
  "value": "ZQ"
}
~~
variable "region" {
  region = "us-east-1
}
variable "db_password" {
  default = "ZQ"
}
~~
[
  {
    "name": "host",
    "value": "db
  },
  {
    "name": "DB_PASSWORD",
    "value": "ZQ"
  }
]
~~
const secrets = { // dev only
a: 'ZQ',
b: 'ZQ',
};
const c = 'VV';
~~
[tox]
envlist =
    VV
    VV
deps =
    VV
~~
[
  {
    "ParameterKey": "DBPassword",
    "UsePreviousValue": false,
    "ParameterValue": "ZQ"
  }
]
~~
<context-param>
  <param-name>db.password</param-name>
  <param-value>ZQ</param-value>
</context-param>
~~
<hudson.model.StringParameterDefinition>
  <name>DB_PASSWORD</name>
  <description>db</description>
  <defaultValue>ZQ</defaultValue>
</hudson.model.StringParameterDefinition>
~~
{
  "Parameters": [
    {
      "Name": "/prod/db/password",
      "Type": "SecureString",
      "Value": "ZQ",
      "Version": 1
    }
  ]
}
~~
{
  "env": [
    {
      "name": "DB_PASSWORD",
      "isSecret": true,
      "value": "ZQ"
    }
  ]
}
~~
env:
  - name: DB_PASSWORD
    description: Password of the database
    value: ZQ
~~
{
  "name": "X-Auth-Token",
  "values": [
    "ZQ"
  ]
}
~~
<dict>
  <key>Passwords</key>
  <dict>
    <key>alice</key>
    <string>ZQ</string>
    <key>bob</key>
    <string>ZQ</string>
  </dict>
</dict>
~~
<dict>
  <key>PasswordPin</key>
  <integer>ZQ</integer>
</dict>
~~
namespace App
{
    public static class Secrets
    {
        public const string Stripe = "ZQ";
        public const string Mail = "ZQ";
    }
}
~~
<configuration>
  <appSecrets
    xmlns="http://example.org/x">
    <stripe>ZQ</stripe>
  </appSecrets>
</configuration>
~~
$secrets = array(
'db' => 'ZQ',
'mail' => 'ZQ',
);
~~
{
  "type": "random_password",
  "name": "db",
  "instances": [
    {
      "attributes": {
        "length": 16,
        "result": "ZQ"
      }
    }
  ]
}
~~
<property>
  <name>fs.s3a.secret.key</name>
  <final>true</final>
  <value>ZQ</value>
</property>
~~
secrets:
<<<<<<< HEAD
  stripe: ZQ
=======
  stripe: ZQ
>>>>>>> main
  mail: ZQ
region: VV
~~
{
  "secrets": {
<<<<<<< HEAD
    "stripe": "ZQ"
=======
    "stripe": "ZQ"
>>>>>>> main
  }
}
~~
secrets:
{{- if and .Values.a
  .Values.b }}
  stripe: ZQ
{{- end }}
~~
secrets:
{{- /*
note
*/}}
  stripe: ZQ
~~
secrets:
{{- if .Values.x }} # note
  stripe: ZQ
{{- end }}
~~
{
  "type": "encrypted",
  "value": "ZQ",
  "key": "API_KEY"
}
~~
variables:
  DB_PASSWORD:
    description: "Password for x"
    value: "ZQ"
~~
{
  "values": [
    {
      "key": "apiToken",
      "type": "secret",
      "value": "ZQ",
      "enabled": true
    }
  ]
}
~~
variable "db_password" {
  description = "Password for db"
  type        = string
  sensitive   = true
  default     = "ZQ"
}
~~
<?php
$privateKey = <<<EOT
stripe: ZQ
mail=ZQ
EOT;
$b = 1;
~~
$c = [
  'secret' => <<<'EOT'
user=ZQ
pw=ZQ
EOT,
  'region' => 'VV',
];
~~
save_secret(<<<'EOT'
pw=ZQ
EOT);
~~
$secret = @"
pw=ZQ
"@;
~~
"""Reads the settings.

Needs an API key."""

CREDS_SECRET = """
stripe: ZQ
mail=ZQ
"""
~~
"""
Loads the password."""
SECRET_JSON = """
{
  "stripe": "ZQ",
  "mail": "ZQ"
}
"""
~~
[app]
KeyPath=C:\\certs\\

[Secrets]
Stripe=ZQ
Mail=ZQ
~~
[db]
password = x$"ZQ

[secrets]
stripe = "ZQ"
mail = "ZQ"
~~
[secrets] // note
stripe = ZQ
~~
[secrets]:
stripe = ZQ
~~
password: x$"ZQ
secrets:
  stripe: "ZQ"
  mail: "ZQ"
~~
<config>
  <password>"ZQ</password>
  <secrets version="1">
    <stripe>ZQ</stripe>
  </secrets>
</config>
~~
<config>
  <password>x$"ZQ</password>
  <secrets version="1">
    <stripe>ZQ</stripe>
  </secrets>
</config>
~~
tokens:
  -
    stripe: ZQ
    mail: ZQ
region: VV
~~
secrets:
-
  stripe: ZQ
~~
inputs:
  token:
    required: true
    default: ZQ
~~
parameters:
  - name: X-Api-Key
    in: header
    example: ZQ
~~
password: ab$"cd9
a: 1
region: VV
~~
"""Reads settings.

Needs an API key."""
REGION = "VV"
`;

const envFiles = `
A="""
ZQa=b
"""
VV=x
~~
A=$'x
ZQ=b'
~~
A=x\\
ZQ=y
VV=x
~~
PIN=1234#ZQ
~~
A='C:\\d\\'
VV=1
~~
A=""
VV=1
`;

const keys = /password|token|secret|key/i;
const split = (texts: string) => texts.trim().split('\n~~\n');

function check(text: string, parts: IHiddenPart[]) {
  const shown = show(text, parts);
  const count = (of: string) => of.split('VV').length;
  assert.ok(!shown.includes('ZQ'), shown);
  assert.strictEqual(count(shown), count(text), shown);
}

suite('Unclear lines', () => {
  [...split(onlyMatchingNames), ...split(severalLines)].forEach((text) => {
    test(`with cloak.fileKeys: ${JSON.stringify(text).slice(0, 60)}`, () =>
      check(text, getHiddenParts(text.split('\n'), { keys, hideComments: true })));
  });
  [';', '//', '# ', '-- '].forEach((mark) => {
    test(`thousands of comment marks: ${mark}`, () => {
      const lines = [mark.repeat(8000), 'password: ZQ'];
      check(
        lines[1],
        getHiddenParts(lines, { keys, hideComments: true })
          .slice(-1)
          .map((part) => ({ ...part, line: 0 })),
      );
    });
  });
  (
    [
      ['a long line in a quote', ['cert = """', 'A'.repeat(200000), '"""']],
      ['a long line with a brace', ['cert = """', `${'A'.repeat(200000)}:{`, '"""']],
      ['comments with empty lines', Array.from({ length: 20000 }, (_, i) => (i % 2 ? '' : '# a'))],
      ['many secrets', Array.from({ length: 8000 }, () => 'kind: Secret')],
    ] as [string, string[]][]
  ).forEach(([name, lines]) => {
    test(`stays fast: ${name}`, () => {
      const start = Date.now();
      getHiddenParts(lines, { keys, hideComments: true });
      const time = Date.now() - start;
      assert.ok(time < 1000, `${time} ms`);
    });
  });
  split(everyValue).forEach((text) => {
    test(`every value: ${JSON.stringify(text).slice(0, 60)}`, () =>
      check(text, getHiddenParts(text.split('\n'), { hideComments: true })));
  });
  split(envFiles).forEach((text) => {
    test(`.env: ${JSON.stringify(text).slice(0, 60)}`, () =>
      check(text, getHiddenEnvParts(text.split('\n'), false)));
  });
  [
    '--user me:ZQ',
    '--header "Authorization: Bearer ZQ"',
    '--password ZQ',
    '#define PASS "ZQ"',
    '##vso[task.setvariable variable=a]ZQ',
  ].forEach((text) => {
    test(`not a comment: ${text}`, () =>
      check(text, getHiddenParts([text], { hideComments: false })));
  });
});
