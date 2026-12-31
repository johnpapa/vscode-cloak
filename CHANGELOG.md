# Change Log

All notable changes to the "vscode-cloak" extension will be documented in this file.

## 0.7.0 - 2026-12-31

- Changed how Cloak reads the files in `cloak.files` when `cloak.fileKeys` is set: a line stays visible only when it has a clear name, and most other lines are hidden. More ordinary text is hidden than before. Markdown, text and `.conf` files stay readable. See [Lines that aren't clear](https://github.com/johnpapa/vscode-cloak#lines-that-arent-clear). ([#173](https://github.com/johnpapa/vscode-cloak/issues/173))
- Fixed values that stayed visible with `cloak.fileKeys`, such as `define('DB_PASSWORD', 'made-up')`, private keys, text over several lines, a value on the line below its name, and comments. ([#173](https://github.com/johnpapa/vscode-cloak/issues/173))
- Fixed `cloak.files` and `cloak.fileKeys` being ignored when they are typed another way, such as `"secrets.yaml"` without a list, `~/.aws/credentials`, a folder, `password, token` or `/password/i`. ([#174](https://github.com/johnpapa/vscode-cloak/issues/174))
- Fixed `cloak.files`, `cloak.fileKeys` and `cloak.hideComments` in the settings of one folder in a workspace with several. When you and a workspace both set `cloak.fileKeys`, both now count. ([#175](https://github.com/johnpapa/vscode-cloak/issues/175)) Thanks to [@BalderSKY](https://github.com/BalderSKY) for part of this.
- Fixed workspace settings that could show what you hide. A workspace can no longer narrow the files on your own list with `cloak.fileKeys`, take away from `cloak.environmentKeys`, or turn off `cloak.hideComments`. To see comments, turn it off in your user settings. ([#175](https://github.com/johnpapa/vscode-cloak/issues/175))
- Fixed a `cloak.fileKeys` pattern that takes forever, such as `(\w+\s?)+$`, which left the file visible. Every value is hidden instead. ([#176](https://github.com/johnpapa/vscode-cloak/issues/176))
- Changed the message when Cloak can't change your settings, so it says why. ([#177](https://github.com/johnpapa/vscode-cloak/issues/177))
- Fixed `.env` files with other names, such as `.envrc`, `.env-local` and `.dev.vars`, which stayed visible. VS Code now opens most of them as Dotenv files, without word suggestions. ([#177](https://github.com/johnpapa/vscode-cloak/issues/177))
- Fixed values that stayed visible with `cloak.fileKeys` in a Kubernetes Secret, in comments inside a block that is hidden, and when a value comes before its name. ([#173](https://github.com/johnpapa/vscode-cloak/issues/173))
- Fixed a slow editor with a `cloak.fileKeys` pattern such as `.*password.*` and a very long line. ([#176](https://github.com/johnpapa/vscode-cloak/issues/176))
- Fixed changes to Cloak's settings that didn't take effect in `.env` files until the next `Cloak: Hide Secrets`. `Cloak: Restore Default Scopes` now takes your settings out, so they follow the defaults. ([#177](https://github.com/johnpapa/vscode-cloak/issues/177))
- Added a test that puts made-up secrets into thousands of generated files, and fails if any part of one shows. ([#173](https://github.com/johnpapa/vscode-cloak/issues/173))

## 0.6.2 - 2026-12-30

- Fixed `cloak.fileKeys` patterns such as `^password$` and `password.*`, which missed names. ([#166](https://github.com/johnpapa/vscode-cloak/issues/166))
- Fixed values that `cloak.fileKeys` missed: under a `[secrets]` heading, after a comment inside a block, in a block without indenting, and below a label. ([#167](https://github.com/johnpapa/vscode-cloak/issues/167))
- Fixed values that stayed visible when they start with `b"""`, or follow a name and only a space. With `cloak.fileKeys`, this can also hide part of a sentence. ([#168](https://github.com/johnpapa/vscode-cloak/issues/168))
- Fixed files in `cloak.files` that were missed because of capitals, a Windows drive letter or `\`. ([#169](https://github.com/johnpapa/vscode-cloak/issues/169))

## 0.6.1 - 2026-12-30

- Fixed `Cloak: Hide Secrets` and `Cloak: Show Secrets` deleting your other colors in `editor.tokenColorCustomizations`. Colors deleted by an earlier version don't come back. ([#157](https://github.com/johnpapa/vscode-cloak/issues/157))
- Fixed secrets staying visible in a workspace that has its own `textMateRules`. ([#158](https://github.com/johnpapa/vscode-cloak/issues/158))
- Fixed parts of `.env` values staying visible: lines that end in `=` in a value over several lines, brackets, and selected text in high contrast themes. ([#159](https://github.com/johnpapa/vscode-cloak/issues/159))
- Fixed files in `cloak.files` staying visible in Restricted Mode. ([#160](https://github.com/johnpapa/vscode-cloak/issues/160))
- Fixed values in listed files that were taken for names, such as XML text that ends in `=` and list items with a comment after them. ([#161](https://github.com/johnpapa/vscode-cloak/issues/161))
- Changed the eye in the status bar: it is closed while secrets are hidden. ([#162](https://github.com/johnpapa/vscode-cloak/issues/162))
- Changed `cloak.files` in a workspace to add to your own list, not replace it. ([#162](https://github.com/johnpapa/vscode-cloak/issues/162))
- Turned off word suggestions in `.env` files, because they showed hidden values. To turn them back on, set `editor.wordBasedSuggestions` for `[dotenv]`. ([#162](https://github.com/johnpapa/vscode-cloak/issues/162))
- Made the download about 60 times smaller by leaving out pictures that only the README uses. ([#164](https://github.com/johnpapa/vscode-cloak/issues/164))

## 0.6.0 - 2026-12-28

- Added `cloak.files`, to hide values in files other than `.env`. It starts with `local.settings.json`, so `Cloak: Hide Secrets` now hides the values there too. ([#18](https://github.com/johnpapa/vscode-cloak/issues/18))
- Added `cloak.fileKeys`, to hide only the values of names such as `password` or `token` in those files. ([#58](https://github.com/johnpapa/vscode-cloak/issues/58))
- To set it up, see [Hide values in other files](https://github.com/johnpapa/vscode-cloak#hide-values-in-other-files). Before you share your screen, read [what Cloak can't hide](https://github.com/johnpapa/vscode-cloak#what-cloak-cant-hide) there.

## 0.5.2 - 2026-12-22

- Fixed secrets staying visible in `.env` files on VS Code 1.106 and later, which labels `.env` text in a new way. ([#109](https://github.com/johnpapa/vscode-cloak/issues/109))
- Fixed unquoted values staying visible when the `mikestead.dotenv` extension is installed. Names are hidden too with that extension.
- After updating, run `Cloak: Hide Secrets` again. If you changed `cloak.environmentKeys` or have run `Cloak: Restore Default Scopes` before, run `Cloak: Restore Default Scopes` first.
- Stopped including the sample `.env` file in the packaged extension.

## 0.5.1 - 2026-07-21

- Fixed a crash path when toggling secrets with unexpected TextMate rule entries.
- Expanded default dotenv scopes so unquoted values are cloaked by default.
- Expanded default comment scopes and enabled comment cloaking by default to reduce accidental exposure from commented secrets.
- Removed obsolete extension dependency that could block activation in some environments.
- Set extension kind to `ui` so cloak settings are applied from the local UI side in remote windows.

## 0.5.0

- Added new scope for ini files using single and double quotes.
- Fixed "reset" command to now apply to ini files (which replaced the env previously)
- Added statusBar icon to toggle cloaking

## 0.4.1

- Added new scope for ini files. Fixes change to VS Code scopes where cloak was not hiding secrets.

## 0.3.0

- dotEnv extension is now a dependency of cloak

## 0.2.0

- Default settings now hide no quotes, double quoted, and single quoted values in the \*.env files
- Added more details to the _readme.md_

## 0.0.2

- Initial alpha release
