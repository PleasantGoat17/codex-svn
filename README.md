# Codex SVN

[![Test](https://github.com/PleasantGoat17/codex-svn/actions/workflows/test.yml/badge.svg)](https://github.com/PleasantGoat17/codex-svn/actions/workflows/test.yml) · [最新版本](https://github.com/PleasantGoat17/codex-svn/releases/latest) · [English](docs/README.en.md) · [MIT](LICENSE)

在 Codex 里查看 SVN 改动、对比差异、浏览历史，勾选文件后再确认提交。这是社区开发的本地插件，通过 [MCP Apps 会话标签](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#thread-entrypoint) 打开独立面板，保留原有的 Git 界面。

[安装](#安装) · [固定版本或本地安装](#固定版本或本地安装) · [SVN 设置](#svn-设置) · [升级与卸载](#升级与卸载) · [常见问题](#常见问题)

## 安装

### 1. 检查环境

在运行 Codex 的电脑上打开 PowerShell 或终端，逐行检查下列命令。插件已打包运行依赖，无需克隆项目、运行 `npm install` 或部署服务器。

| 检查命令 | 预期结果 |
| --- | --- |
| `codex plugin --help` | [Codex CLI](https://learn.chatgpt.com/docs/codex/cli) 列出 `add`、`list` 和 `marketplace`。交互面板需要支持 MCP Apps 的 Codex 客户端。 |
| `node --version` | [Node.js](https://nodejs.org/en/download) 22 或更高版本 |
| `svn --version --quiet` | [Subversion 命令行客户端](https://subversion.apache.org/packages.html) 1.14 或更高版本 |
| `git --version` | 从 GitHub 安装时需要 [Git](https://git-scm.com/downloads) |

Windows 使用 TortoiseSVN 时，请在安装程序中启用 **command line client tools**。修改 PATH 后重新打开终端和 Codex，确保两者都能找到 `node` 和 `svn`。

### 2. 从 GitHub 安装

首次安装推荐跟随仓库默认分支。在任意目录执行以下命令。

```sh
codex plugin marketplace add PleasantGoat17/codex-svn
codex plugin add svn@codex-svn
codex plugin list --marketplace codex-svn
```

最后一条命令应显示 `svn@codex-svn` 和 `installed, enabled`。已添加过插件源的用户请直接看[升级与卸载](#升级与卸载)。

### 3. 打开第一个工作副本

1. 在**已检出的 SVN 项目目录**运行 `svn info --show-item wc-root`。如果输出工作副本根目录，就可以继续。只有仓库网址时，先用 SVN 客户端检出项目。
2. 在 Codex 中打开该本地项目，**新建会话**，输入 **「打开当前项目的 SVN 面板」**。也可以在会话标签中选择 **SVN**，填写上一步输出的绝对路径，例如 `D:\Projects\Game` 或 `/home/me/Game`。
3. 在「更改」中查看文件列表，与同一工作副本根目录下的 `svn status` 对照。项目没有改动时列表为空，首次验证无需提交。想先限制写入，可以在[设置](#svn-设置)中开启只读模式。

![浅色统一差异视图，勾选三个文件后填写中文提交说明](docs/review.png)

## 固定版本或本地安装

以下两种方式与上面的 GitHub 默认分支安装**任选其一**。它们共用 `codex-svn` 这个插件源名称。

<details>
<summary>让团队统一使用 v0.2.1</summary>

```sh
codex plugin marketplace add PleasantGoat17/codex-svn --ref v0.2.1
codex plugin add svn@codex-svn
codex plugin list --marketplace codex-svn
```

最后一行应显示版本 `0.2.1`。固定标签后，刷新插件源仍会使用该标签。

</details>

<details>
<summary>通过 ZIP 安装，适用于目标电脑无法直接访问 GitHub 的情况</summary>

1. 下载 [v0.2.1 完整插件源 ZIP](https://github.com/PleasantGoat17/codex-svn/archive/refs/tags/v0.2.1.zip)，也可以在 [Release](https://github.com/PleasantGoat17/codex-svn/releases/tag/v0.2.1) 中选择 **Source code (zip)**。把压缩包复制到目标电脑，解压到长期保留的目录。
2. 进入解压后的 `codex-svn-0.2.1` 目录。确认同一层有 `.agents/plugins/marketplace.json` 和 `plugins/svn/plugin.json`，复制文件时请保留隐藏目录。
3. 在该目录打开终端执行以下命令。`.` 代表当前目录。安装后保留这个目录，Codex 会继续把它作为本地插件源。

```sh
codex plugin marketplace add .
codex plugin add svn@codex-svn
codex plugin list --marketplace codex-svn
```

Release 中的 `codex-svn-v0.2.1.zip` 是供已有插件源和[独立浏览器面板](#独立浏览器面板)使用的单插件包。它只包含 `svn/`，不能直接传给 `codex plugin marketplace add`。

</details>

## SVN 设置

在 Codex 的 **插件 → 已安装 → SVN** 中打开插件详情。支持 [OpenAI 原生插件设置](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#structured-settings) 的客户端会在这里显示控件。也可以点击 SVN 面板右上角或选择目录窗口中的齿轮。两个入口共用这台电脑上的插件配置。在详情页修改后，刷新已打开的 SVN 面板即可。

| 设置 | 默认值 | 作用 |
| --- | --- | --- |
| 默认工作副本 | 留空 | 手动打开时使用该目录。对话中指定的项目优先。清空即可恢复手动选择。 |
| 显示未纳入版本控制的文件 | 开 | 仅控制面板列表，不更改 SVN 忽略规则。 |
| 默认差异视图 | 统一视图 | 可切换为并排视图。 |
| 上下文行数 | 3 | 每处本地或历史差异前后显示 0 至 20 行。 |
| 历史记录条数 | 50 | 每次读取 1 至 100 条记录。 |
| 只读模式 | 关 | 阻止插件添加、还原、更新和提交文件。其他客户端及直接运行的命令不受影响。 |
| 提交说明前缀 | 留空 | 预填可编辑的前缀，保留已经手写的说明。 |
| 提交后保留文件锁 | 开 | 关闭后，成功提交时会释放所选文件的锁。 |

“检查 SVN 客户端”会显示可执行文件路径和版本，无需连接仓库。设置保存在 Codex 分配的插件数据目录中，升级时保留。不要在目录或前缀字段中填写密码。

<details>
<summary>查看 SVN 面板内的设置窗口（独立预览）</summary>

![面板的设置窗口](docs/settings.png)
</details>

## 使用

顶部的版本号表示根目录版本，混合版本工作副本的子项可能不同。

| 我想做什么 | 如何操作 |
| --- | --- |
| 审查文件 | 在「更改」中选择文件，切换统一或并排视图。支持行内高亮、属性差异和二进制提示。 |
| 提交一部分改动 | 勾选文件，填写说明，点「提交所选更改」或按 Ctrl / ⌘ + Enter。核对路径和说明后再确认。 |
| 添加新文件 | 点击未纳入版本控制的文件旁边的加号。添加目录后逐项添加需要的子文件。提交新文件时记得勾选新增父目录。 |
| 查看历史 | 打开「历史记录」读取最近的提交，按作者、版本或说明筛选，点选版本查看差异。 |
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
- 添加、还原、提交仅针对列出的路径，使用 `--depth empty`。提交默认保留已有 SVN 锁。确认有效期为两分钟，只能使用一次。执行前会复核目标、文件状态及所选文件内容。请避免在操作期间同时使用其他客户端修改同一工作副本。
- 冲突、复制、移动、切换过仓库路径的子树、符号链接和目录删除等复杂状态请交由 SVN 客户端处理。还原只支持已修改的普通文件。一次最多选择 200 项。单次差异上限为 1 MiB，面板最多显示 5,000 行，超限时会提示。
- 面板采用应用专用工具准备和确认写入。请使用支持工具可见性和审核的客户端。操作报错或网络中断后，先刷新并核对日志，避免重复提交。

## 升级与卸载

**跟随默认分支的 GitHub 安装**可以在任意目录运行以下命令。更新后重新打开 SVN 面板，检查版本号。已设置的偏好保存在独立的插件数据目录中。

```sh
codex plugin marketplace upgrade codex-svn
codex plugin add svn@codex-svn
codex plugin list --marketplace codex-svn
```

**固定标签或本地目录安装**需要切换源时，先执行 `codex plugin marketplace remove codex-svn`，再按[相应方式](#固定版本或本地安装)重新注册并安装。使用新标签或解压到新目录，避免旧文件混入。

**卸载**时先移除插件，再移除本项目的插件源。

```sh
codex plugin remove svn@codex-svn
codex plugin marketplace remove codex-svn
```

## 常见问题

| 现象 | 处理方法 |
| --- | --- |
| 找不到 `codex` 或没有 `plugin add` | 按 [Codex CLI 文档](https://learn.chatgpt.com/docs/codex/cli) 安装或更新 CLI，在新终端运行 `codex plugin --help`。 |
| 找不到插件源或提示已存在 | 用 `codex plugin marketplace list` 查看 `codex-svn` 的实际路径。本地安装请选择含 `.agents` 的项目根目录。已有 GitHub 源请直接升级。 |
| 安装成功但看不到面板或设置 | 确认插件状态为 `installed, enabled`，在同一系统用户和 Codex 配置下新建本地会话。仍未刷新时重启 Codex。设置也可从面板齿轮打开。 |
| 服务启动失败或找不到 SVN | 在 Windows 运行 `where.exe node`、`where.exe svn`，在 macOS 或 Linux 运行 `command -v node`、`command -v svn`。确保启动 Codex 的环境也有这些路径。 |
| 提示目录不是工作副本 | 在目标目录运行 `svn info --show-item wc-root`，使用输出的本地绝对路径。选择子目录会打开所属工作副本的根目录。 |
| 能看到本地更改，历史或提交却失败 | 在工作副本中运行 `svn log -l 1` 检查远端连接和登录。请在受信任的 SVN 客户端中处理凭据或证书问题。提交中断时先核对日志，再决定是否重试。 |

### 独立浏览器面板

客户端暂不支持交互面板时，可在本机浏览器使用相同界面。将示例路径替换为实际工作副本的绝对路径。

- 在完整源码根目录运行 `node plugins/svn/server/preview.mjs "/path/to/working-copy"`。
- 在单插件 ZIP 解压后的 `svn` 目录运行 `node server/preview.mjs "/path/to/working-copy"`。

在本机浏览器中打开终端打印的完整链接。备用服务仅监听随机的本机回环端口，固定到启动时指定的工作副本。链接包含会话令牌，请勿分享。按 Ctrl+C 关闭服务。日常 MCP 模式通过标准输入输出通信，不启动此 HTTP 服务。

独立浏览器面板使用单独的设置文件，默认位于 `~/.codex/svn/settings.json`。它不会覆盖已安装插件的设置。

## 反馈与贡献

欢迎在 [Issues](https://github.com/PleasantGoat17/codex-svn/issues) 反馈问题。请隐去私有仓库地址、文件内容和凭据。开发和测试见 [贡献指南](CONTRIBUTING.md)。

本项目源码采用 [MIT 许可证](LICENSE)。随包分发的依赖保留[各自的许可证](plugins/svn/vendor/NOTICES.txt)。
