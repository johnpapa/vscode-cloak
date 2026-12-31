# Cloak for Visual Studio Code

[![AI Ready](https://img.shields.io/badge/AI--Ready-yes-brightgreen?style=flat)](https://github.com/johnpapa/ai-ready)

![Cloak Icon](./resources/cloak-small.png 'Cloak')

Cloak hides/shows your secrets in environment files, and in other files you list, to avoid accidentally sharing them with everyone who sees your screen.

Cloak can be useful if you:

- present on stage
- stream on Twitch or YouTube
- record screencasts of your code

[![Open in VSCode.dev](https://img.shields.io/static/v1?label=Open%20In&message=VSCode.dev&labelColor=fff&color=444&logo=visualstudiocode&logoColor=blue)](https://vscode-dev.azurewebsites.net/)

[![Badge for version for Visual Studio Code extension johnpapa.vscode-cloak](https://vsmarketplacebadge.apphb.com/version/johnpapa.vscode-cloak.png?color=blue&style=?style=for-the-badge&logo=visual-studio-code)](https://marketplace.visualstudio.com/items?itemName=johnpapa.vscode-cloak&wt.mc_id=cloak-github-jopapa)
[![Installs](https://vsmarketplacebadge.apphb.com/installs-short/johnpapa.vscode-cloak.png?color=blue&style=flat-square)](https://marketplace.visualstudio.com/items?itemName=johnpapa.vscode-cloak&wt.mc_id=cloak-github-jopapa)
[![Downloads](https://vsmarketplacebadge.apphb.com/downloads-short/johnpapa.vscode-cloak.png?color=blue&style=flat-square)](https://marketplace.visualstudio.com/items?itemName=johnpapa.vscode-cloak&wt.mc_id=cloak-github-jopapa)
[![Rating](https://vsmarketplacebadge.apphb.com/rating/johnpapa.vscode-cloak.png?color=blue&style=flat-square)](https://marketplace.visualstudio.com/items?itemName=johnpapa.vscode-cloak&wt.mc_id=cloak-github-jopapa)

[![The MIT License](https://img.shields.io/badge/license-MIT-orange.png?color=blue&style=flat-square)](http://opensource.org/licenses/MIT)
[![All Contributors](https://img.shields.io/badge/all_contributors-15-blue.png?style=flat-square)](#contributors)

[![Build Status](https://johnpapa.visualstudio.com/vscode-cloak/_apis/build/status/VS%20Code%20Cloak%20Extension?branchName=main)](https://johnpapa.visualstudio.com/vscode-cloak/_build/latest?definitionId=3&branchName=main&WT.mc_id=vscodecloak-github-jopapa)

## Install

1. Open **Extensions** sideBar panel in Visual Studio Code and choose the menu options for **View → Extensions**
1. Search for `Cloak`
1. Click **Install**
1. Click **Reload**, if required

## Quick Usage

Let's see Cloak in action!

1. Open a `.env` file
1. Press `F1` to open the command palette
1. Type `Cloak`
1. Choose `Cloak: Hide Secrets`

Cloak treats these as `.env` files: names that start with `.env`, such as `.env.local` and `.envrc`, names that end in `.env`, such as `prod.env`, and `.dev.vars`.

To hide values in a file that isn't a `.env` file, see [Hide values in other files](#hide-values-in-other-files).

Now enjoy exploring the rest of the features explained in the docs!

![Toggling the Secrets to show/hide with Cloak](./resources/cloak-toggle.gif)

## Settings

| Property                  | Description                                                                                        |
| ------------------------- | -------------------------------------------------------------------------------------------------- |
| cloak.files               | Other files to hide values in. Starts with `local.settings.json`                                   |
| cloak.fileKeys            | In those files, hide only the values of names that match this pattern. When empty, hides every one |
| cloak.hideComments        | Specifies whether comments will be affected                                                        |
| cloak.environmentKeys     | Specifies the scopes for the environment keys that will be affected                                |
| cloak.environmentComments | Specifies the scopes for the environment file comments that will be affected                       |

## Hide values in other files

Cloak can hide values in any text file you list, such as JSON, YAML, INI or XML. `local.settings.json` is on the list from the start.

![A local.settings.json file before and after Hide Secrets, in dark and light themes](./resources/other-files.png)

### Choose the files

1. Press `F1` and choose `Preferences: Open User Settings (JSON)`
1. Add the files to `cloak.files`:

   ```json
   "cloak.files": ["local.settings.json", "secrets.yaml", "config/*.json"]
   ```

1. Save and close the settings
1. Press `F1` and choose `Cloak: Hide Secrets`

`Cloak: Show Secrets` brings the values back. `Cloak: Toggle Secrets` and the eye icon in the status bar switch between the two. All of them work on your `.env` files and your listed files together. The eye is closed while secrets are hidden.

| Entry                    | Matches                                                                        |
| ------------------------ | ------------------------------------------------------------------------------ |
| `secrets.yaml`           | Every file with that name, in any folder                                       |
| `config/*.json`          | JSON files directly in any folder named `config`                               |
| `config`                 | Every file in any folder named `config`, and every file that ends in `.config` |
| `*.secret.*`             | Names with `.secret.` in them, such as `app.secret.json`                       |
| `/Users/me/app/keys.ini` | That one file                                                                  |
| `~/.aws/credentials`     | That one file in your home folder                                              |

Your list replaces the default one, so keep `local.settings.json` in it if you use that file. To hide only `.env` files, set `cloak.files` to `[]`. A workspace can add files with its own `cloak.files`, but it can't take yours off.

### Hide only some values

Cloak hides every value in a listed file. Clear names stay visible. To hide only some values, set `cloak.fileKeys` to the names to look for:

```json
"cloak.fileKeys": "password|token|secret|key"
```

With that setting, this file:

```yaml
region: east
apiToken: made-up-token
password: made-up-password
```

looks like this:

```yaml
region: east
apiToken:
password:
```

- It is a regular expression. It matches any part of a name, and capitals don't matter. To match only whole names, use `^password$`.
- It applies to every file in `cloak.files`, but not to `.env` files.
- Everything under a matching name is hidden too, such as a whole `secrets:` block or `[secrets]` section.
- Text after a matching word and a space is hidden, as in `password made-up`. This can also hide part of a sentence.
- The name has to come before its value. If a file has the value first, leave `cloak.fileKeys` empty.
- A workspace can add its own `cloak.fileKeys`, but it can't show what yours hides. If you don't have one, every value in the files on your own list stays hidden.

### Lines that aren't clear

When Cloak can't tell the name on a line from its value, it hides the whole line, so a mistake hides too much and doesn't show a secret. With `cloak.fileKeys`, clear lines such as `region: east`, `"port": 8080` and `<region>east</region>` stay visible, and these are hidden:

- Names with a space in them, unless they are in quotes
- Plain text and most lines of code, unless they are below a clear name, such as the commands below `run: |`
- Comments. To see them, turn off `cloak.hideComments`
- JSON with everything on one line

The next section covers Markdown, text and `.conf` files, which show much more. To keep any other file visible, take it off `cloak.files`.

### Markdown, text and .conf files

These files are mostly text to read, so with `cloak.fileKeys` they stay readable. Cloak hides only what belongs to a matching name, and what looks like a token:

| Hidden                                                        | Example                                         |
| ------------------------------------------------------------- | ----------------------------------------------- |
| The rest of the line after a matching name and a `:`          | `password: made-up`                             |
| A value right after a matching word                           | `` the password is `made-up` ``, `token abc123` |
| The cell next to a matching name in a table, or in its column | `\| password \| made-up \|`                     |
| Short lines and values below a matching heading               | `## Passwords`, then `- made-up`                |
| Matching names in a block of code                             | `export API_TOKEN=made-up`                      |
| Private keys, tokens of known services and long random text   | `ghp_...`                                       |

**Cloak can miss a secret in these files.** It can't tell a password from any other word in a sentence such as "log in as sam with made-up", in a long list below a heading, or on a line of its own with no matching name near it. It reads Markdown tables, not the tables of `.rst` and `.adoc` files. In a `.conf` file it misses a value whose name doesn't match, such as `user sam made-up`. If a file has secrets like that, leave `cloak.fileKeys` empty or don't open the file while you share.

This covers `.md`, `.mdx`, `.markdown`, `.txt`, `.text`, `.rst`, `.adoc` and `.conf`. A text file named for its secrets, such as `passwords.txt`, follows the stricter rule above. In Markdown and text files, comments stay visible unless they have a matching name.

Cloak never changes a file that isn't in `cloak.files`, so your READMEs stay as they are unless you list them.

### What Cloak can't hide

**Check these before you share your screen.** VS Code can still show hidden values in:

- The Find and Search boxes. If you select a hidden value and open one of them, VS Code copies it there
- The **Outline** panel and the breadcrumbs above the editor, such as for JSON, Markdown and HTML files and notebooks
- An inline diff, on removed lines, and a view of all changes at once. Use the side by side view, in a window wide enough for it, and don't press `F7` there
- Search results, peek windows and the References panel
- For code files: hovers, suggestions and the **Problems** panel, also from another file that uses the listed one
- A Markdown preview, and the text and output cells of a notebook
- Suggestions as you type in a listed file. Cloak turns off word suggestions in `.env` files only, and that needs VS Code 1.106 or later. A folder's own settings can turn them back on
- The minimap, if you made it larger
- A file over 50 MB, which VS Code doesn't share with extensions
- The editor, for a moment when you open a file, restart VS Code, or paste into a large file. Open your files before you share

A VS Code profile has its own extensions. If you present with another profile, install Cloak there too.

**Before you disable or uninstall Cloak,** choose `Cloak: Show Secrets`. If you don't, `.env` values stay invisible until you take Cloak's rules, `envKeys` and `envComments`, out of `editor.tokenColorCustomizations` in your settings.

## Commands

| Command                    | Description                                        |
| -------------------------- | -------------------------------------------------- |
| cloak.restoreDefaultScopes | Restore the default TextMateRules scopes           |
| cloak.hideSecrets          | Hide the secrets in `.env` files and `cloak.files` |
| cloak.showSecrets          | Show the secrets                                   |
| cloak.toggleSecrets        | Hide/Show the secrets (opposite of current effect) |

### Issues

Please refer to the [issues list and feel free to grab one and contribute](https://github.com/johnpapa/vscode-cloak/issues)!

### How it Works

here are the really important aspects of Cloak:

- Cloak does not modify your files
- Cloak does not store any information about your secrets
- Cloak does change the foreground color to an alpha color of 00, which makes the secret transparent and hidden

In `.env` files and the files you list in `cloak.files`, Cloak finds the values itself and makes them transparent in the open editor. The rest of this section is about `.env` files.

In `.env` files, Cloak also uses TextMateRules scopes to match syntax found in the VS Code editor. When it finds a match, these values can be hidden or shown.

Only TextMateRule scopes apply. This means that if those scopes do not exist for a specific key or secret you want to hide, list the file in `cloak.files` instead. You can determine if the scope you are looking for will work by using the _Developer: Inspect Editor Tokens and Scope_ command from the command palette, then selecting the key and seeing the scope.

![Inspect Scopes](./resources/inspect-scopes.png)

If you want to add or modify the scopes that apply to your secrets, you may change them in the _settings.json_ for VS Code. Find the setting for `cloak.environmentKeys` and modify as needed. To keep some values visible, take out the `dotenv` scopes you don't want hidden. If you ever need to revert to the defaults, choose the command `Cloak: Restore default scopes`.

In a theme that doesn't color variable names, the names in a `.env` file are hidden along with their values. The same happens in any theme if you use the `mikestead.dotenv` extension.

### Logging

Cloak writes to VS Code's log output. You can open the output panel and select "Cloak" to see the log. This can be helpful when reporting issues.

## Changes

See the [CHANGELOG](/changelog) latest changes.

## FAQ

### Does Cloak work in files other than `.env` files?

Yes, in any text file you list. See [Hide values in other files](#hide-values-in-other-files).

## Try the Code

If you want to try the extension out start by cloning this repo, `cd` into the folder, and then run `npm install`.

Then you can run the debugger for the launch configuration `Run Extension`. Set breakpoints, step through the code, and enjoy!

## Resources

- [Get VS Code](https://code.visualstudio.com/?wt.mc_id=cloak-github-jopapa)
- [Create your first VS Code extension](https://code.visualstudio.com/api/get-started/your-first-extension?wt.mc_id=cloak-github-jopapa)
- [VS Code Extension API](https://code.visualstudio.com/api/references/vscode-api?wt.mc_id=cloak-github-jopapa)
- [Learn how to add WebPack bundles to your favorite extensions](https://code.visualstudio.com/updates/v1_32#_bundling-extensions-with-webpack?wt.mc_id=cloak-github-jopapa)
- [Try Azure Free](https://azure.microsoft.com/free?wt.mc_id=cloak-github-jopapa)

## Credits

Inspiration comes in many forms. These folks and teams have contributed either through ideas, issues, pull requests, or guidance. Thank you!

- Thanks to [John Lindquist](https://twitter.com/johnlindquist) and [Wes Bos](https://twitter.com/wesbos) for the inspiration.

- The VS Code team and their incredibly [helpful guide for creating extensions](https://code.visualstudio.com/api/get-started/your-first-extension?wt.mc_id=cloak-github-jopapa)

- Here are some great [examples for extensions](https://github.com/Microsoft/vscode-extension-samples) from the VS Code team

## Contributing

Want to contribute to Cloak? Here's how:

1. Fork the repo and create a feature branch
2. Install dependencies: `npm install`
3. Make your changes
4. Run linting: `npm run lint`
5. Run tests: `npm test`
6. Package the extension: `npm run package`
7. Submit a PR

See [AGENTS.md](AGENTS.md) for the full contributor guide, including how to add new commands and settings.

**Using Copilot?** Try a prompt like:

```
Add a new command called "cloak.toggleComments" that toggles the hideComments setting
```

## Contributors

Thanks goes to these wonderful people ([emoji key](https://allcontributors.org/docs/en/emoji-key)):

<!-- ALL-CONTRIBUTORS-LIST:START - Do not remove or modify this section -->
<!-- prettier-ignore-start -->
<!-- markdownlint-disable -->
<table>
  <tbody>
    <tr>
      <td align="center" valign="top" width="14.28%"><a href="http://johnpapa.net"><img src="https://avatars2.githubusercontent.com/u/1202528?v=4?s=100" width="100px;" alt="John Papa"/><br /><sub><b>John Papa</b></sub></a><br /><a href="#infra-johnpapa" title="Infrastructure (Hosting, Build-Tools, etc)">🚇</a> <a href="https://github.com/johnpapa/vscode-cloak/commits?author=johnpapa" title="Tests">⚠️</a> <a href="https://github.com/johnpapa/vscode-cloak/commits?author=johnpapa" title="Code">💻</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/divanoli"><img src="https://avatars.githubusercontent.com/u/12023205?v=4?s=100" width="100px;" alt="Divanoli Mydeen Pitchai"/><br /><sub><b>Divanoli Mydeen Pitchai</b></sub></a><br /><a href="https://github.com/johnpapa/vscode-cloak/commits?author=divanoli" title="Documentation">📖</a></td>
      <td align="center" valign="top" width="14.28%"><a href="https://github.com/BalderSKY"><img src="https://avatars.githubusercontent.com/u/176767717?v=4?s=100" width="100px;" alt="BalderSKY"/><br /><sub><b>BalderSKY</b></sub></a><br /><a href="https://github.com/johnpapa/vscode-cloak/commits?author=BalderSKY" title="Code">💻</a> <a href="https://github.com/johnpapa/vscode-cloak/commits?author=BalderSKY" title="Tests">⚠️</a></td>
    </tr>
  </tbody>
</table>

<!-- markdownlint-restore -->
<!-- prettier-ignore-end -->

<!-- ALL-CONTRIBUTORS-LIST:END -->

This project follows the [all-contributors](https://github.com/all-contributors/all-contributors) specification. Contributions of any kind welcome!
