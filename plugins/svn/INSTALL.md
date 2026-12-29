# Codex SVN

[中文部署指南](https://github.com/PleasantGoat17/codex-svn/blob/v0.2.1/README.md#安装) · [English guide](https://github.com/PleasantGoat17/codex-svn/blob/v0.2.1/docs/README.en.md#install)

## 在 Codex 中安装 · Install in Codex

本文件夹是单个插件，包含运行依赖。需要 Node.js 22+、SVN 1.14+ 及支持插件的 Codex。首次从 GitHub 安装此版本还需要 Git。

This folder contains one plugin with bundled dependencies. Install Node.js 22+, SVN 1.14+ and a Codex client with plugin support. To install this release from GitHub, also install Git and run the following commands.

```sh
codex plugin marketplace add PleasantGoat17/codex-svn --ref v0.2.1
codex plugin add svn@codex-svn
codex plugin list --marketplace codex-svn
```

看到 `installed, enabled` 后，在已检出的 SVN 项目中新建会话，输入「打开当前项目的 SVN 面板」。

Look for `installed, enabled`. Start a new thread in an SVN working copy and ask Codex to open the SVN panel.

## 本地插件源 · Local marketplace

如需用本地目录安装，请下载 [Source code (zip)](https://github.com/PleasantGoat17/codex-svn/archive/refs/tags/v0.2.1.zip)，保留隐藏目录。在含有 `.agents/plugins/marketplace.json` 的项目根目录中运行以下命令。请保留解压目录。

For a local marketplace, use the **Source code (zip)** link above. Extract the full archive, including hidden folders. Run these commands in the root containing `.agents/plugins/marketplace.json`. Keep that directory in place. The single-plugin ZIP has no marketplace manifest.

```sh
codex plugin marketplace add .
codex plugin add svn@codex-svn
```

## 本机浏览器 · Standalone panel

在本文件所在的 `svn` 目录打开终端，将示例路径换成工作副本的绝对路径。此方式仅需 Node.js 和 SVN。

In the directory containing this file, replace the sample path with your checkout's absolute path. This option only requires Node.js and SVN.

```sh
node server/preview.mjs "/path/to/working-copy"
```

仅在本机打开输出的完整链接，勿分享其中的令牌。按 Ctrl+C 关闭。面板可以修改文件和提交，请仅打开可信工作副本。

Open the printed URL locally and keep its token private. Press Ctrl+C to stop. The panel supports writes and commits. Open only trusted working copies.
