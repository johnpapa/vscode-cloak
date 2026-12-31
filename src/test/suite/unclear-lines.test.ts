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
  region: VV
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
  split(onlyMatchingNames).forEach((text) => {
    test(`with cloak.fileKeys: ${JSON.stringify(text).slice(0, 60)}`, () =>
      check(text, getHiddenParts(text.split('\n'), { keys, hideComments: true })));
  });
  split(everyValue).forEach((text) => {
    test(`every value: ${JSON.stringify(text).slice(0, 60)}`, () =>
      check(text, getHiddenParts(text.split('\n'), { hideComments: true })));
  });
  split(envFiles).forEach((text) => {
    test(`.env: ${JSON.stringify(text).slice(0, 60)}`, () =>
      check(text, getHiddenEnvParts(text.split('\n'), false)));
  });
  ['--user me:ZQ', '--header "Authorization: Bearer ZQ"', '--password ZQ'].forEach((text) => {
    test(`not a comment: ${text}`, () =>
      check(text, getHiddenParts([text], { hideComments: false })));
  });
});
