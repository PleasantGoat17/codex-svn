# Development

Use Node.js 22 or newer, Git, Subversion 1.14+ and svnadmin. The test suite creates local, disposable file repositories. It never requires a production SVN server.

```sh
npm ci --ignore-scripts
npm run build
npm test
npm run test:ui
```

The browser test uses an installed Edge, Chrome or Chromium. Set `SVN_TEST_BROWSER` to an absolute browser executable path to override detection. Set `SVN_TEST_SHOTS` to an output directory to capture screenshots of the synthetic Atlas project.

## Project layout

| Location | Role |
| --- | --- |
| `.agents/plugins/marketplace.json` | Git marketplace entry |
| `plugins/svn/plugin.json`, `mcp.json` | Portable plugin and local stdio manifests |
| `plugins/svn/.codex-plugin/`, `.mcp.json` | Codex compatibility files |
| `plugins/svn/skills/svn/` | Instructions for opening the view and reviewing changes |
| `plugins/svn/server/` | SVN client, validation, MCP server and loopback preview |
| `plugins/svn/app/` | Native DOM UI, host bridge and diff renderer |
| `plugins/svn/vendor/` | Reproducible bundles and dependency notices produced by `scripts/build.mjs` |

The server assembles the HTML resource from local files on demand. UI edits do not require a build. Rebuild and commit the vendor directory after changing its inputs. Keep both manifests, the UI version and package version in sync.

The host passes `PLUGIN_DATA` for persistent settings. Both MCP manifests set it as the subprocess working directory so Windows can replace the versioned installation while the server is running. Resolve code and assets relative to the module URL. Never infer a project from the plugin process working directory.

## Pull requests

Describe the behavior change and include regression tests. Use a temporary repository for write tests. Never add real working copies, SVN auth data, personal paths or screenshots with private information. Report failures with the OS, Node, SVN and Codex versions and a minimal reproduction.
