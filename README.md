# Postgres Lab

[**Start learning · 打开在线练习室 →**](https://baofengs.github.io/postgres-lab/)

Learn PostgreSQL through 57 interactive lessons and 126 exercises in English or Chinese. Edit SQL, run it in the browser, and select text or results to ask the tutor. The header language switch keeps your place, drafts, progress and chat history.

Open **AI Tutor → Chat history** to resume a conversation, search answers or filter by lesson. Deleting a chat removes all its turns. **Clear lesson** removes only the questions and answers from the selected lesson, including in chats that cover multiple lessons. The history lives in this browser. To use the same AI model after reopening, choose **Save in this browser** in model settings on a trusted device.

首次访问默认英文，点右上角 **中文** 切换。浏览器会记住语言。中英文共用课程编号、学习进度、收藏、草稿和对话历史。57 课、126 道练习都可以修改 SQL，当场看结果。选中代码、报错或结果单元格即可带着原文提问。

## 网页版

- 浏览器使用 [PGlite](https://pglite.dev/) 运行 PostgreSQL 19。首次加载会下载约 5.5 MB 压缩引擎，请使用新版浏览器。每次运行独立初始化，脚本执行超过 15 秒会重置。草稿、进度和收藏保存在当前浏览器，和本机版分开。
- 无需账户或密钥即可运行课程、查阅讲解、搜索和引用内容。配置 AI 时请使用可信、允许浏览器跨域访问的 HTTPS 网关。默认仅在当前页面使用模型，刷新或关闭页面后清除。开启自动上下文后，提问时会将课程、SQL 和结果等相关摘录发往所选网关，可在发送前查看或关闭。
- 网页版对照系统目录实现课程中的 psql 快捷命令。第 46、49 课用已提交的快照演示双会话可见性，B 仅支持 READ COMMITTED 查询。第 54 课用临时表演示水果表的备份恢复。完整双连接、pg_dump 和 pg_restore 请使用本机版。
- 网页版的静态文件从 gh-pages 分支发布。源代码在 main 分支。修改后使用 Node.js 22 和下面的命令构建并预览，Python 仅用于本地提供静态文件。

```sh
npm ci
npm run build:pages
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

浏览器打开 [http://127.0.0.1:8080/](http://127.0.0.1:8080/)。运行 `npm run test:pages` 可在 PGlite 逐个执行示例和参考答案。发布时只将 `dist/` 中的文件连同 `.nojekyll` 放入 gh-pages 分支根目录。

### 在浏览器中记住模型

在「AI 学习助手」中打开「模型设置」，为需要保留的每份配置勾选 **保存在此浏览器**，点「保存并使用」。刷新页面或重新打开网站后，可直接使用已保存的网关、模型和 API Key，密钥框留空会沿用原密钥。应用会恢复上次选中的已保存模型。上次使用课内检索或临时模型时，重新打开后使用课内检索。

- 取消勾选后再保存，会移除浏览器副本，当前页面仍可使用。点击「删除」并确认可同时移除当前配置和浏览器副本。若只想移除密钥，点 API Key 旁的「清除」再保存。
- 配置经 Web Crypto 加密后与不可导出的加密密钥一起保存在本浏览器的 IndexedDB，选中的配置编号保存在 localStorage。保存和恢复不会把配置上传至 GitHub，也不会主动联系模型网关。测试连接、获取模型列表和提问时才会向指定网关发请求。
- 请只在可信的个人设备上启用，并使用限额密钥。能使用本浏览器用户资料的人和同源脚本仍可能使用已保存的密钥。浏览器清除网站数据或结束隐私浏览后，配置可能丢失。不同设备和浏览器之间不自动同步。

## 本机版

从 GitHub 克隆后请安装 Node.js 22 和 PostgreSQL 17 的完整工具集，在普通用户账户下运行以下命令。将 `LAB_PG_BIN` 设为 PostgreSQL 17 的可执行文件目录，无需启动系统数据库服务。

```sh
npm ci
npm run build
export LAB_PG_BIN="$(pg_config --bindir)"
npm start
```

本机版在 [127.0.0.1:5447](http://127.0.0.1:5447/) 打开。使用 Ctrl C 退出。含有 `runtime/` 和依赖的 macOS 离线包还可双击 **启动练习.command** 或 **停止练习.command**。GitHub 源码仓库不含本机编译的数据库和依赖目录。

## 从第一课开始

1. 进入 [第一次查询](https://baofengs.github.io/postgres-lab/#lesson/1)。未修改的课程示例会自动运行。点「结果 1」到「结果 4」对照四条语句。
2. 把第二条中的 `2 + 3` 改成 `7 * 6`，按 ⌘ Enter 或 Ctrl Enter。看 `sum` 是否变成 42。选中了部分 SQL 时只运行选中内容。
3. 点「开始练习」跟着参考写法运行，也可点「自己写 SQL」独立尝试。两种模式分别保存草稿。展开「解题提示」「参考 SQL」和「结果解读」可查看思路。部分结果固定的题会对照参考脚本的返回值和行序，提示差异。最终是否掌握由你判断。
4. 在页面选中文字后点「添加到聊天」，右侧可查课内讲解或选择自定义模型直接提问。也可点输入框底部的复制图标，把问题和资料粘贴到 Codex 中。
5. 左下角可查看学习进度及标记某课完成。用 ⌘ K 或 Ctrl K 搜索中文标题、英文标题或编号。支持收藏，拖动编辑器和结果之间的横条可以调整高度。

## 试试这些练习

- [第 6 课 · 从表中读取数据](https://baofengs.github.io/postgres-lab/#lesson/6) 已准备好 8 条水果记录。改写条件即可看到过滤效果。
- [第 17 课 · 检查约束](https://baofengs.github.io/postgres-lab/#lesson/17/1) 故意写入空白名称，观察 PostgreSQL 报错 23514。
- [第 39 课 · 窗口函数](https://baofengs.github.io/postgres-lab/#lesson/39) 比较并列排名和累计值。
- [第 46 课 · 双会话](https://baofengs.github.io/postgres-lab/#lesson/46/1) 运行后对比 B 的结果 4 和 6。把 `COMMIT` 换成 `ROLLBACK` 再试一次。
- [第 54 课 · 备份与恢复](https://baofengs.github.io/postgres-lab/#lesson/54/1) 运行一次就能备份、删表、恢复并检查行数。
- [第 57 课 · CSV 导入导出](https://baofengs.github.io/postgres-lab/#lesson/57/1) 运行后可下载 out.csv。

## AI 学习助手

- 大屏右侧是可拖动宽度的对话栏，窄屏点顶栏「AI 学习助手」展开。目录可以随时从左上角打开。默认使用「课内检索」，只查找 57 课中的讲解和运行数据，不需要密钥。
- 点「配置模型」新增一个或多个配置。填写网关 Base URL、可选的 API Key，手填模型 ID 或获取列表后搜索。测试连接只会向指定网关发送一句测试请求。点「保存并使用」，以后可从输入框左下角切换。
- 鼠标选中课文、查询结果、报错、SQL 或回答，点「添加到聊天」。也可以点「解释」填好问题。一次最多加入 8 段。点击发送或按 Enter，Shift Enter 换行。回答时支持停止、重试。
- 回答中的来源可悬停预览，点击固定，支持定位原文和继续追问。历史结果已被更新时请看保留的引用快照。点回答中 SQL 的「放入编辑器」会追加并选中，检查后自行决定是否运行。模型不会自行执行 SQL。
- 点输入框上方眼睛查看发送预览。模型模式下可以关闭自动上下文，只发本轮问题和明确引用的内容。开启时会带课程摘录、编辑器内容、运行结果或错误摘要，以及选定模型的近期对话。单条粘贴达到 1000 字时自动转为引用，超过 12000 字先截取首尾。实际调用还会按窗口裁剪、去重，最多保留近期 4 轮。模型报告上下文超限时会再精简并自动重试一次。界面上的 token 是保守估算。
- **仅本机版**的配置默认只在本机服务进程内有效。勾选「重启后保留此配置」会把凭据以**明文**存进当前用户的 `~/Library/Application Support/Postgres Lab/profiles.json`，目录权限 700，文件权限 600。API 不返回已保存的密钥。请只选择可信网关，在非本机环境使用 HTTPS。请勿在练习内容或提问中粘贴密钥、业务数据或敏感日志。

### 本机版开发者预置

启动前可以设置 `LAB_AI_PROFILES_FILE` 指向当前用户拥有、权限为 600 的私有 JSON 文件，或通过 `LAB_AI_PROFILES` 注入同格式 JSON 数组。用 `models.example.json` 作为结构参考，将真实配置放在项目外。多个配置的 id 需要各不相同。预置配置在页面只读，用户可以复制成自己的配置；密钥不会复制到表单。预置后需重启服务并在模型下拉框中选择。

| protocol | 接口 | 说明 |
| --- | --- | --- |
| openai | /chat/completions | OpenAI 兼容，支持本地模型网关 |
| responses | /responses | OpenAI Responses |
| anthropic | /messages | Anthropic Messages |

Base URL 支持带版本前缀的路径或对应完整接口地址。只填域名时自动使用 /v1。模型列表从同一前缀下的 /models 获取。没有该接口时可直接填模型 ID。可设置上下文长度，当前助教使用其中一部分并预留回答空间。浏览器通过本机 Node 服务访问网关，不依赖网关开放跨域。网关调用不会跟随重定向。

运行 `npm run test:agent` 可用本机模拟网关验证三种接口、凭据处理和上下文裁剪。完整的 `npm test` 还会逐个执行课程示例和参考答案。

### 查看和管理对话

- 已发送的问题、回答和引用快照自动保存到当前浏览器的 IndexedDB。再次打开可接着上次的对话提问。打开新版时，同一标签页内仍可读取的旧版临时对话会自动迁移。已随旧标签页关闭而丢失的记录无法找回。
- 点助手顶端的时钟图标，在「历史对话」中搜索问题和回答，或按章节筛选。点击结果会打开整段对话并切到匹配的课程或练习。关闭时仍在生成的回答会标记为中断，可以点击重试。
- 垃圾桶删除整段对话。「清空本课」只移除该课的各轮问答，跨课对话中其他章节的内容保留。「清空全部」删除本浏览器内的全部对话。操作前都有确认，不会删除模型配置、草稿和进度。
- 历史保存在当前浏览器中，不跨设备同步。清理网站数据会清除记录。历史中可能包含 SQL、查询结果等原文，请勿输入敏感内容。保存聊天不等于保存模型密钥，若希望重开后直接用同一模型追问，还需在可信设备上单独勾选「保存在此浏览器」。开启自动上下文时仅带上同一模型的近期问答。

## 本机版运行方式和边界

- 57 课共 126 道练习，内容、编辑器、图标和数据库引擎均在本地。默认网页仅监听 127.0.0.1。PostgreSQL 17 仅使用独立目录里的 Unix socket，采用普通练习角色。无需连接业务数据库。请只在个人电脑上运行，不要公开转发端口。
- 每次执行创建一个新的临时库。课程示例预先执行准备脚本，动手练习额外执行该课原始示例。跨语句的实验请把相关 SQL 放在同一次运行中。点编辑器左下角可以查看本课实际初始化内容。表结构取自执行结束时的连接。
- 支持课程所用的 psql 子集。查看目录的元命令使用单独的 psql 连接，能看到已提交对象。展开显示、退出、输出重定向和 CSV 文件由练习环境处理。仅支持虚拟 out.txt 和 out.csv，运行后可下载。页面不接受任意 shell 命令。
- 第 46、49 课使用单独一行的 `-- @A` 和 `-- @B` 操作两条独立连接。第 54 课的 `-- @dump`、`-- @list`、`-- @restore`、`-- @schema` 会调用 pg_dump 或 pg_restore，恢复目标总是空的练习库。第 55 课预建演示角色，用 SET ROLE 检查读取和写入权限。上述标记是本应用的约定。
- 单条 SQL 默认限时 6.5 秒，一次脚本最多 150 条语句。结果每组最多展示前 500 行，超长值和大型结果会截断。练习数据规模和执行计划仅适合学习。
- 草稿、进度、收藏与最近 24 条手动运行记录保存在浏览器的本地存储中。建议使用同一浏览器、同一网址。清除站点数据会删除学习记录。

## 维护

英文课程与答案在 `public/lessons.en.json`，中文在 `public/lessons.json`。修改应用后重新执行对应版本的构建命令。运行 `npm run test:agent` 检查模型与上下文处理。运行 `npm test` 还会验证本机 PostgreSQL 版本的所有课程脚本。组件的许可见 [THIRD-PARTY.txt](THIRD-PARTY.txt)。

## 教程来源

本版改编自 Dariush Abbasi 的 [Postgres by Example](https://github.com/boringcollege/postgres-by-example/tree/ffde0d358722498e37982b57bdbd711871a61c43)，原教程与本版课程内容采用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。保留上游原始许可文件 `LICENSE-content.txt`。本版重写中文讲解、补充缺失数据、拆分 Try it 步骤、增加参考答案，并对照 PostgreSQL 实际行为修正部分示例。上游作者未参与本版本制作。
