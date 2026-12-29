# Codex SVN

[简体中文](../README.md) · [Latest release](https://github.com/PleasantGoat17/codex-svn/releases/latest) · [MIT](../LICENSE)

Review local Subversion changes, compare revisions and commit selected files in a Codex conversation. This community plugin opens a separate [MCP Apps tab](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#thread-entrypoint). The panel uses Simplified Chinese.

## Install

### 1. Check your environment

Run these checks in PowerShell or a terminal on the computer that runs Codex. Runtime dependencies are bundled. You can skip cloning the repository, running `npm install` and hosting a server.

| Command | Expected result |
| --- | --- |
| `codex plugin --help` | [Codex CLI](https://learn.chatgpt.com/docs/codex/cli) lists `add`, `list` and `marketplace`. The interactive panel requires a Codex client with MCP Apps support. |
| `node --version` | [Node.js](https://nodejs.org/en/download) 22 or later |
| `svn --version --quiet` | [Subversion CLI](https://subversion.apache.org/packages.html) 1.14 or later |
| `git --version` | [Git](https://git-scm.com/downloads) for a GitHub install |

On Windows with TortoiseSVN, enable **command line client tools** in the installer. Reopen your terminal and restart Codex after changing PATH.

### 2. Install from GitHub

For a first installation that follows the default branch, run these commands from any directory.

```sh
codex plugin marketplace add PleasantGoat17/codex-svn
codex plugin add svn@codex-svn
codex plugin list --marketplace codex-svn
```

Look for `svn@codex-svn` and `installed, enabled`. If the source is already registered, follow [Upgrade or uninstall](#upgrade-or-uninstall).

### 3. Open your working copy

1. Run `svn info --show-item wc-root` inside a checked-out SVN project. You should see the local root directory. If you only have a URL, check out the project with your SVN client first.
2. Open that local project in Codex. Start a new thread and ask **“Open the SVN panel for this project.”** You can also open the SVN tab and enter the absolute path from the previous step.
3. Compare the **更改** list with `svn status` at the working copy root. An empty list is normal for a clean project. You can enable read-only mode under [Settings](#settings) before trying the panel.

![Split diff in dark mode](split-dark.png)

## Pin a version or install from a folder

Choose one installation method per machine. All three use the marketplace name `codex-svn`.

<details>
<summary>Pin all team members to v0.2.1</summary>

```sh
codex plugin marketplace add PleasantGoat17/codex-svn --ref v0.2.1
codex plugin add svn@codex-svn
codex plugin list --marketplace codex-svn
```

Check for version `0.2.1`. Refreshing a pinned marketplace keeps the selected tag.

</details>

<details>
<summary>Install from a ZIP when the target computer cannot reach GitHub</summary>

1. Download the [v0.2.1 source ZIP](https://github.com/PleasantGoat17/codex-svn/archive/refs/tags/v0.2.1.zip) or choose **Source code (zip)** on the [release page](https://github.com/PleasantGoat17/codex-svn/releases/tag/v0.2.1). Transfer it to the target computer and extract it to a permanent location.
2. Open a terminal in `codex-svn-0.2.1`. Confirm the folder contains both `.agents/plugins/marketplace.json` and `plugins/svn/plugin.json`. Keep hidden directories when copying.
3. Run these commands from that directory. The dot refers to the current directory. Keep the extracted folder in place as the local marketplace.

```sh
codex plugin marketplace add .
codex plugin add svn@codex-svn
codex plugin list --marketplace codex-svn
```

The separate `codex-svn-v0.2.1.zip` contains just the `svn/` plugin for existing catalogs and the [standalone panel](#standalone-panel). It lacks the marketplace manifest required by `codex plugin marketplace add`.

</details>

## Using the panel

- **更改** shows changes. Click a file to review it. Check only the paths to submit. Use the plus button to add unversioned items individually.
- **提交所选更改** opens a confirmation with the selected paths and message. Added parents must be selected too. **还原** permanently discards edits to one modified file, including its properties, after confirmation.
- **历史记录** shows the last 50 revisions by default. **更新** updates the entire working copy, skipping externals and postponing conflicts.
- The version shown in the title bar belongs to the working copy root. Mixed revisions are possible.

Only open trusted working copies. The local server uses your normal SVN authentication. History, revision diffs, update and commit can contact your SVN server. Information requested in chat can reach the model. No credentials are required in chat.

Changes are confirmed with one-use tickets valid for two minutes. Add, revert and commit use explicit targets with empty depth. Commit keeps locks by default. Use your regular SVN client for conflicts, switched subtrees, moves, copies, symlinks and directory deletions. The client must respect app-only tool visibility. Check the log before retrying interrupted operations.

## Settings

Open **Plugins → Installed → SVN** on hosts with [native plugin settings](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#structured-settings), or use the gear in the SVN panel. Both use the same local plugin data directory. Refresh open panels after changing settings in the plugin details page.

Set the default working copy, unversioned file visibility, unified or split view, context lines (0–20), history length (1–100), read-only mode, commit message prefix and lock retention. An explicit project takes priority over the default path. Read-only mode applies to writes through this plugin only. The client check shows your local SVN executable and version without contacting a repository.

## Upgrade or uninstall

For a GitHub source following the default branch, refresh the marketplace and reinstall the plugin. Reopen the panel after updating. Preferences are stored separately from the installed version.

```sh
codex plugin marketplace upgrade codex-svn
codex plugin add svn@codex-svn
codex plugin list --marketplace codex-svn
```

To change a pinned tag or local directory, run `codex plugin marketplace remove codex-svn` and [register the new tag or folder](#pin-a-version-or-install-from-a-folder), then reinstall. Extract each new version into its own folder.

To uninstall the plugin and remove its marketplace, run both commands in order.

```sh
codex plugin remove svn@codex-svn
codex plugin marketplace remove codex-svn
```

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Missing `codex` or `plugin add` | Install or update [Codex CLI](https://learn.chatgpt.com/docs/codex/cli), then run `codex plugin --help` in a new terminal. |
| Missing or duplicate marketplace | Run `codex plugin marketplace list` and check the path for `codex-svn`. For a local folder, select the root containing `.agents`. |
| Missing panel or settings | Check for `installed, enabled`. Open a fresh local thread under the same system account and Codex configuration. Restart Codex if needed. The gear also opens settings. |
| Server startup failure | Run `where.exe node` and `where.exe svn` on Windows or `command -v node` and `command -v svn` on macOS or Linux. Check the PATH inherited by Codex. |
| Invalid working copy | Run `svn info --show-item wc-root` in the intended checkout. Use the absolute path it returns. Subdirectories open the containing working copy. |
| Local changes work but history fails | Run `svn log -l 1` inside the checkout to test remote access. Handle credentials and certificates in a trusted SVN client. |

### Standalone panel

If your client cannot display MCP Apps, substitute your working copy's absolute path in the appropriate command.

- From the full source directory, run `node plugins/svn/server/preview.mjs "/path/to/working-copy"`.
- From the extracted single-plugin ZIP's `svn` directory, run `node server/preview.mjs "/path/to/working-copy"`.

Open the full URL printed by the terminal in a local browser. Keep the token private. This loopback service is bound to one working copy and uses separate settings. Stop it with Ctrl+C.

[Report an issue](https://github.com/PleasantGoat17/codex-svn/issues) · [Contributing](../CONTRIBUTING.md) · [MIT license](../LICENSE) · [Third-party notices](../plugins/svn/vendor/NOTICES.txt)
