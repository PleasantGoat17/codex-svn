# Codex SVN

A community Subversion panel for local Codex projects. Open a working copy, review inline or split diffs, and commit a selection without leaving the conversation. The panel uses a separate [MCP Apps thread entrypoint](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#thread-entrypoint). The current UI is in Simplified Chinese.

![Split diff in dark mode](split-dark.png)

## Install

Make sure Node.js 22+ and Subversion 1.14+ are on PATH. Use a Codex version with local plugin support.

```sh
codex plugin marketplace add PleasantGoat17/codex-svn
codex plugin add svn@codex-svn
```

In a new local thread, ask Codex to **open the SVN panel for this project**. Restart the desktop app if needed. You can also open the SVN tab in a thread and enter an absolute directory. A subdirectory opens its containing working copy. Runtime dependencies ship with the plugin.

- **更改** shows changes. Click a file to review it. Check only the paths to submit. Use the plus button to add unversioned items individually.
- **提交所选更改** opens a confirmation with the selected paths and message. Added parents must be selected too. **还原** permanently discards edits to one modified file, including its properties, after confirmation.
- **历史记录** shows the last 50 revisions by default. **更新** updates the entire working copy, skipping externals and postponing conflicts.
- The version shown in the title bar belongs to the working copy root. Mixed revisions are possible.

Only open trusted working copies. The local server uses your normal SVN authentication. History, revision diffs, update and commit can contact your SVN server. Information requested in chat can reach the model. No credentials are required in chat.

Changes are confirmed with one-use tickets valid for two minutes. Add, revert and commit use explicit targets with empty depth. Commit keeps locks by default. Use your regular SVN client for conflicts, switched subtrees, moves, copies, symlinks and directory deletions. The client must respect app-only tool visibility. Check the log before retrying interrupted operations.

## Settings

Open **Plugins → Installed → SVN** on hosts with [native plugin settings](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#structured-settings), or use the gear in the SVN panel. Both use the same local plugin data directory. Refresh open panels after changing settings in the plugin details page.

Set the default working copy, unversioned file visibility, unified or split view, context lines (0–20), history length (1–100), read-only mode, commit message prefix and lock retention. An explicit project takes priority over the default path. Read-only mode applies to writes through this plugin only. The client check shows your local SVN executable and version without contacting a repository.

## Without an MCP Apps view

From a source checkout, run `node plugins/svn/server/preview.mjs "/absolute/path/to/working-copy"`. Open the printed link locally. Standalone preview uses a separate settings file. Keep the token private and stop the local service with Ctrl+C.

See [contributing](../CONTRIBUTING.md), [MIT license](../LICENSE) and [third-party notices](../plugins/svn/vendor/NOTICES.txt).
