# Codex SVN

[![Test](https://github.com/PleasantGoat17/codex-svn/actions/workflows/test.yml/badge.svg)](https://github.com/PleasantGoat17/codex-svn/actions/workflows/test.yml) · [MIT](LICENSE) · [English](docs/README.en.md) · [发布版本](https://github.com/PleasantGoat17/codex-svn/releases)

在 Codex 会话里打开 SVN 工作副本，逐个检查差异，勾选文件后提交。界面跟随宿主的明暗主题，窄面板可在文件列表和差异之间切换。

这是社区开发的本地插件。它通过 [MCP Apps 会话标签](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#thread-entrypoint) 打开独立的 SVN 面板，保留 Codex 原有的 Git 界面。

![浅色统一差异视图，勾选三个文件后填写中文提交说明](docs/review.png)

## 安装

需要支持插件的 Codex、本机 [Node.js 22 或更高版本](https://nodejs.org/) 和 [Subversion 1.14 或更高版本](https://subversion.apache.org/packages.html)。Windows 使用 TortoiseSVN 时请启用命令行工具。先确认在终端中可以直接运行 `node --version` 和 `svn --version --quiet`。

```sh
codex plugin marketplace add PleasantGoat17/codex-svn
codex plugin add svn@codex-svn
```

打开一个新的本地项目会话，输入 **「打开当前项目的 SVN 面板」**。如果当前客户端尚未刷新插件列表，重启桌面端。插件包已包含运行依赖，无需在项目里执行 npm 安装。

也可以从会话的标签页入口打开 **SVN**，填写已检出目录的绝对路径。选择子目录会打开所属工作副本的根目录。顶部的版本号表示根目录版本，混合版本工作副本的子项可能不同。

## 使用

| 我想做什么 | 如何操作 |
| --- | --- |
| 审查文件 | 在「更改」中选择文件，切换统一或并排视图。支持行内高亮、属性差异和二进制提示。 |
| 提交一部分改动 | 勾选文件，填写说明，点「提交所选更改」或按 Ctrl / ⌘ + Enter。核对路径和说明后再确认。 |
| 添加新文件 | 点击未纳入版本控制的文件旁边的加号。添加目录后逐项添加需要的子文件。提交新文件时记得勾选新增父目录。 |
| 查看历史 | 打开「历史记录」读取最近 50 条记录，按作者、版本或说明筛选，点选版本查看差异。 |
| 获取远端更新 | 点击「更新」并确认。更新作用于整个工作副本，跳过外部引用，冲突保留待处理。 |
| 丢弃本地编辑 | 在已修改的普通文件上按还原按钮并确认，会丢弃此文件的文本和属性修改。 |

还可以直接对 Codex 说 **「检查本地 SVN 修改，按本次改动起草中文提交说明，打开面板让我确认」**。面板支持预填说明，提交范围由你勾选。

<details>
<summary>深色并排视图</summary>

![深色并排对比](docs/split-dark.png)
</details>

## 操作范围

- 本机服务调用 PATH 中的 SVN 客户端，使用现有的 SVN 身份验证。首次连接请在受信任的 SVN 客户端里完成登录。无需把密码发给 Codex。
- 状态和本地差异从工作副本读取。历史、版本差异、更新和提交可能与 SVN 服务器通信。通过对话请求的工具结果可进入模型上下文。请只打开受信任的工作副本。
- 添加、还原、提交仅针对列出的路径，使用 `--depth empty`。提交保留已有 SVN 锁。确认有效期为两分钟，只能使用一次。执行前会复核目标、文件状态及所选文件内容。请避免在操作期间同时使用其他客户端修改同一工作副本。
- 冲突、复制、移动、切换过仓库路径的子树、符号链接和目录删除等复杂状态请交由 SVN 客户端处理。还原只支持已修改的普通文件。一次最多选择 200 项。单次差异上限为 1 MiB，面板最多显示 5,000 行，超限时会提示。
- 面板采用应用专用工具准备和确认写入。请使用支持工具可见性和审核的客户端。操作报错或网络中断后，先刷新并核对日志，避免重复提交。

## 客户端没有显示面板

在仓库源码目录运行以下命令，把最后一个参数换成工作副本的真实路径。

```sh
node plugins/svn/server/preview.mjs "/path/to/working-copy"
```

在本机打开终端打印的完整链接即可使用相同的界面。备用服务仅监听随机的本机回环端口，固定到启动时指定的工作副本。链接包含会话令牌，请勿分享。按 Ctrl+C 关闭服务。日常 MCP 模式通过标准输入输出通信，不启动此 HTTP 服务。

## 维护

```sh
# 刷新 GitHub 插件源，再安装更新
codex plugin marketplace upgrade codex-svn
codex plugin add svn@codex-svn
```

卸载时执行 `codex plugin remove svn@codex-svn`，再执行 `codex plugin marketplace remove codex-svn`。更多细节见 [Codex 插件文档](https://developers.openai.com/plugins/build/plugins)。

欢迎在 [Issues](https://github.com/PleasantGoat17/codex-svn/issues) 反馈问题。请隐去私有仓库地址、文件内容和凭据。开发和测试见 [贡献指南](CONTRIBUTING.md)。

本项目源码采用 [MIT 许可证](LICENSE)。随包分发的依赖保留[各自的许可证](plugins/svn/vendor/NOTICES.txt)。
