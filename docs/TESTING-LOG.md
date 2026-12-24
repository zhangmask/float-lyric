> 本文件是 v2–v9.3 各轮界面改版与全流程回归的实测记录，保留作为开发历史。面向使用者的说明请看仓库根目录的 [README](../README.md)。

# 浮词 FloatLyric — 实测记录

**界面原则：有自己的设计风格，不套模板。** v9.3 采用「设备 / FL-01」：把应用做成一台桌面歌词机——米白机身 `#eceae4`、一块内嵌深色显示屏、几枚实体按键、一根推子、唯一一枚橙色主键（播放键）。歌词只出现在屏幕上（屏白 + 琥珀译文），操作全部用按键完成；没有卡片、没有玻璃拟态、没有渐变、没有大色块，结构靠间距、键帽投影与显示屏内凹建立。**不画无意义的线**：没有分隔线、接缝线、刻度、竖条、进度细线、虚线框，只保留控件自身的边。动效克制：按键 110ms、状态 180ms、换屏 260ms，不弹跳。字体用 DIN 风格系统字栈（Bahnschrift / DIN Alternate），不打包任何字体，安装包 3.28 MiB。详见 [DESIGN.md](./DESIGN.md)。本地优先 · BYOK（自带 API Key）。

导入本地歌曲 → 先查免费同步歌词库 LRCLIB，没命中就用**你自己的识别 API** 听写带时间戳的原文 → 再用**你自己的翻译 API** 逐行翻译 → 结果缓存在本机 → 播放时大字同步高亮，并可开一个**桌面悬浮字幕窗**。轻量、无后端、无内置 Key、不代理请求。

---

## 功能

- **媒体库**：导入本地 MP3 / FLAC / WAV / M4A / OGG / AAC / OPUS / WMA / AIFF（只读引用，不搬移原文件）；也支持把音频文件直接拖进窗口。按文件内容哈希去重，读取标题/歌手/专辑/时长标签。侧栏每首是一条带序号（01/02…）的曲目键，两行（曲名 + 歌手），右侧 LED 表示状态（空心 = 未识别，实心墨 = 仅原文，实心橙 = 含译文）；悬停出现 × 移除（自定义确认框，不删原文件）。当前曲目是「按下的键帽」（内凹 + 接缝边），不是色块。
- **字幕获取**：`LRCLIB 免费歌词库 → 识别服务 ASR` 自动接力；也可手动导入 LRC / SRT。页眉元信息显示 `歌手 · 来源 · ● 已翻译/未翻译`，行数与译文模型在悬停提示中。
- **翻译**：OpenAI 兼容 Chat 接口，每 50 行分块、要求等长 JSON 数组，解析失败自动重试一次；支持在「⋯」中补全未翻译的行。
- **缓存**：每首歌的字幕存为 `subs/<哈希>.json` 和 `subs/<哈希>.lrc`，重开应用仍在。
- **播放**：歌词只显示在显示屏上——当前行原文 28px/600 屏白 + 左侧 2px 琥珀竖条 + 15px 琥珀译文；其余行原文 19px 屏灰、译文 14px 更暗一阶（仍 ≥4.5:1）。点任一行跳转；空格播放/暂停，←/→ 后退/前进 10 秒；速度键循环 0.75/1/1.25/1.5×；歌词偏移 −0.2s / +0.2s（点中间数字归零）并自动保存。控制条 = 两枚圆键（后退/前进 10s）+ 46px 黑色播放键 + DIN 时间 `00:17 / 03:53` + 带印刷刻度的推子 + 速度键 + 偏移键组。
- **页眉工具（显性化）**：字幕生成后有字幕时显示无边框文字按钮「编辑」「导出 ▾」（独立下拉：LRC / SRT / TXT）「悬浮字幕」；开启悬浮后旁边出现锁定图标按钮；「⋯」只放低频操作（补全译文 / 重新识别 / 删除字幕）。没有字幕时页眉只保留「悬浮字幕」。
- **悬浮字幕（重点）**：置顶、无边框、透明窗口、可拖动、位置记忆；是一块**脱离机身的屏幕**——**卡片**（深色屏 + 一圈米白机身描边，屏白原文 / 琥珀译文，默认 94%）、**半透明**（深色毛玻璃，自动从 94% 降到 58%）、**仅文字**（透明无底白字 + 浅琥珀译文 + 双层黑阴影，适合贴在桌面/视频上，自动隐藏进度线并禁用不透明度滑杆）。字幕用 `text-wrap: balance` 均衡换行。窗口高度由前端 ResizeObserver 测量 `.overlay-root` 后调用 `overlay_fit_height` 自动贴合（36–520 CSS px，无空白无裁切）；宽度随字号分档 S/M/L/XL（600/680/780/900 逻辑像素）。鼠标悬停出现一条米白键帽工具条（5 个方键）：背景 / 显示内容 / Aa 字号 / 锁定 / 关闭；锁定后鼠标穿透且不渲染控件，可在主窗解锁。
- **编辑**：右侧 560px 机身色抽屉；每行 = 72px DIN 时间码列（悬停可改）+ 原文 / 译文两行平铺输入，接缝线分隔；底部「添加一行 / 取消 / 保存」（保存是橙键）；未保存关闭时弹自定义放弃确认，Esc 关闭。
- **设置**：居中 680px 服务面板式模态（不切页、不占侧栏），四组 `识别服务 / 翻译服务 / 流程 / 悬浮字幕`，每组是 11px 大写间距小标题 + 一句 12px 说明 + 接缝线分行的表单；字段 = 116px 标签列 + 控件；「自定义接口地址」收进可折叠 `<details>`（已填写时自动展开）；连接测试在未保存 Key 时禁用并提示（「自定义」可留空 Key，不填也能测）；保存 Key 后显示 `••••••1234` +「更换 / 删除」（删除走确认框）；悬浮区含「背景 卡片/半透明/仅文字」键组，背景与不透明度联动；开关是橙色滑动开关，分段是按键组（选中为黑色锁存键）；Esc 或点击遮罩关闭，配置自动保存。
- **自定义图标与品牌**：`src/components/Icon.tsx` 纯内联 SVG 线性图标（24×24、1.7 描边、currentColor）；`Brand.tsx` 只导出 `BrandMark`（一台微型机器：米白机身 + 内嵌屏幕 + 三条歌词条，末条琥珀 + 一枚橙键），与 `src-tauri/icons/app-icon.svg` 及全套应用图标同源。
- **DIN 系统字体**：全部使用系统字栈（Windows `Bahnschrift` / macOS `DIN Alternate`，中文回退 PingFang SC / 微软雅黑 UI），不打包任何字体；安装包约 3.3 MB。
- **自定义确认框**：`Confirm.tsx` 统一重新识别、删除字幕、删除 API Key、移除歌曲的确认交互（Esc 取消 / Enter 确认 / 打开即聚焦取消），不再使用 `window.confirm`。

---

## 快速开始（开发）

前置：Node 22+、Rust stable（MSVC 工具链）、WebView2 Runtime、VS Build Tools（C++ 桌面开发）。

```powershell
cd float-lyric
npm install
npm run tauri dev        # 开发模式（Vite + Tauri 窗口）
npm run tauri build      # 打包 Windows 安装包（NSIS）
```

`npm run tauri build` 的产物：

- 安装包：`src-tauri\target\release\bundle\nsis\FloatLyric_0.1.1_x64-setup.exe`（双击安装，生成开始菜单/桌面快捷方式）
- 免安装可执行文件：`src-tauri\target\release\float-lyric.exe`

只跑前端浏览器预览（无 Tauri，使用 mock 数据）：`npm run dev` → `http://127.0.0.1:1420/`，悬浮窗预览加 `?overlay=1`。

调试直跑（不打包）：先在 `float-lyric` 下 `npm run dev` 让 Vite 监听 1420，再：

```powershell
cd src-tauri
cargo build
.\target\debug\float-lyric.exe
```

---

## 使用步骤

1. 打开左下角「**设置**」：
   - `识别服务`：选服务商 → 粘贴 API Key → 点「保存」（已存显示 `••••••1234`，可「更换 / 删除」）→ 点「测试连接」，绿色「连接正常」即通；失败显示红色「连接失败」并给出一句中文原因（原始报错保留在悬停提示中）。
   - `翻译服务`：同上（默认智谱 GLM 的 `glm-5.3-flash`）。
   - 接口地址默认使用官方地址；需要中转或本地网关时展开「自定义接口地址」填写（已填写时自动展开）。价格提示显示在服务商下拉下方。服务商选「自定义（OpenAI 兼容）」接本地服务时可留空 Key（显示「无需 Key」），例：`http://127.0.0.1:8123/v1`。
2. 导入歌曲：点侧栏顶部的「**＋ 导入**」键、待机屏中央的琥珀「**导入歌曲**」键，或直接把音频文件拖进窗口（可多选/多文件）。
3. 选中歌曲 → 点屏幕中央的琥珀「**识别并翻译**」键。LRCLIB 命中时直接得到同步歌词、不花识别费；未命中才调用识别服务，随后自动翻译并缓存。没填识别 Key 时下方出现提示条「未配置识别 Key · 去设置 →」。也可以点「**导入字幕**」直接导入 LRC / SRT。
4. 播放：控制条中央的黑色播放键或空格；←/→ 后退/前进 10 秒；歌词在显示屏上随播放高亮，点一行可跳转；`1×` 键循环播放速度；歌词比声音早/晚时用右下角「偏移 − 数字 ＋」微调（点数字归零并自动保存）。
5. 字幕生成后，页眉右侧显性显示「**编辑**」「**导出 ▾**」「**悬浮字幕**」与「**⋯**」：
   - 悬浮字幕：点击开启置顶悬浮窗（按键变为黑色锁存态，旁边出现锁定键）；鼠标停在悬浮窗上出现一条米白键帽工具条：背景（卡片 / 半透明 / 仅文字）、显示内容（双语 / 原文 / 译文）、Aa 字号、锁定、关闭；也可在设置面板「悬浮字幕」组里设置同样的选项与不透明度（30–100%）。
   - 导出 ▾：单独下拉，选择 LRC（双语歌词）/ SRT（视频字幕）/ TXT（纯文本）。
   - ⋯：补全译文（有未翻译行时出现）、重新识别、删除字幕，破坏性操作会弹出自定义确认框。
6. 状态与来源看标题下一行：`歌手 · LRCLIB / 语音识别 / 导入字幕 · ● 已翻译 / 未翻译`；悬停可看行数、译文模型等完整信息。
7. 编辑抽屉：点「编辑」。每行只有时间戳、原文、译文（细线分隔）；点时间戳可改时间，译文留空则只显示原文。底部「添加一行 / 取消 / 保存」；悬停某行出现垃圾桶可删行。有未保存修改时按 Esc 或点遮罩会先确认是否放弃。

---

## 数据与隐私

- 数据目录（应用标识 `com.floatlyric.app`）：
  - Windows：`%APPDATA%\com.floatlyric.app\`
  - macOS：`~/Library/Application Support/com.floatlyric.app/`
  - Linux：`~/.config/com.floatlyric.app/`
  - 内含 `library.json`、`settings.json`、`subs/*.json`、`subs/*.lrc`。
- **无后端、无内置 Key、不代理请求**：音频上传到你所选的识别厂商，歌词文本发往你所选的翻译厂商，费用由你与服务商直接结算。
- **Key 存储**：系统凭据库（Windows 凭据管理器 / macOS 钥匙串 / Linux libsecret），不写入配置文件、不写日志；前端只显示尾部 4 位掩码。
- 仅 LRCLIB 查询会发送歌名/歌手/时长（公开歌词库，无需 Key，可在设置中关闭）。

---

## BYOK 接口约定（开发者向）

### 识别（ASR）

| provider | 请求 | 说明 |
| --- | --- | --- |
| `elevenlabs` | `POST {base}/speech-to-text`，multipart `file` + `model_id`（默认 `scribe_v2`），header `xi-api-key` | 读 `words[]`（`type=word`），停顿 >0.9s 或 >52 字符合并成行 |
| `mai` | `POST https://openrouter.ai/api/v1/audio/transcriptions`，模型 `microsoft/mai-transcribe-2` | 走 OpenRouter，OpenAI 兼容 multipart |
| `gemini` | `POST {base}/models/{model}:generateContent`，header `x-goog-api-key`，body 含 `inline_data`（base64 音频） | prompt 要求每行 `[mm:ss.xx] 歌词` |
| `openai` / `groq` / `custom` | `POST {base}/audio/transcriptions`，multipart `file` + `model` + `response_format=verbose_json`，Bearer | 解析 `segments[]`，无则 `words[]`，再则 `text` |

默认 base：elevenlabs `https://api.elevenlabs.io/v1`，openai `https://api.openai.com/v1`，groq `https://api.groq.com/openai/v1`，gemini `https://generativelanguage.googleapis.com/v1beta`。Base URL 可在设置的「自定义接口地址」里覆盖（走中转/本地网关）。

### 翻译（OpenAI 兼容 Chat）

`POST {base}/chat/completions`，Bearer，`stream=false`；每 50 行一块，system+user 要求只输出等长 JSON 字符串数组（也兼容 `[1] xxx`、`1. xxx` 行列表兜底解析）；解析失败/行数不符自动重试一次。

默认 base：glm `https://open.bigmodel.cn/api/paas/v4`，kimi `https://api.moonshot.cn/v1`，qwen `https://dashscope.aliyuncs.com/compatible-mode/v1`，deepseek `https://api.deepseek.com/v1`，openrouter `https://openrouter.ai/api/v1`，openai `https://api.openai.com/v1`。

### LRCLIB

`GET https://lrclib.net/api/search?track_name=&artist_name=`，User-Agent `FloatLyric/0.1.0`；只取 `syncedLyrics` 非空的结果，按 `duration` 最接近者选取；时长偏差 >20s 视为不匹配。

### 错误映射

400 / 401 / 402 / 403 / 404 / 413 / 429 / 5xx 统一转为中文人话（Key 无效、余额不足、模型不存在、文件过大、请求过频等），并保留服务商返回的 detail。

### 事件（主窗口 ↔ 悬浮窗）

| 事件 | 载荷 | 方向 |
| --- | --- | --- |
| `job:progress` | `{id, stage, percent, message}` | 后端 → 主窗 |
| `subtitle:line` | `{text, translation, hasLine, playing, index, progress}` | 主窗 → 悬浮窗 |
| `overlay:settings` | `OverlaySettings`（含 `fontSize / opacity / show / background / locked / x / y`） | 双向（改外观/锁定/字号/背景） |
| `overlay:ready` | — | 悬浮窗 → 主窗（请求补发当前行） |
| `overlay:hidden` | — | 悬浮窗 → 主窗 |
| `library:updated` | — | 后端 → 主窗（刷新媒体库列表） |

窗口尺寸命令：`overlay_fit_height(cssHeight, currentCssHeight)`（悬浮窗前端测量 `.overlay-root` 高度后调用，Rust 按当前物理/CSS 比例换算高度，宽度保持不变）；`overlay_update` 在字号档变化时用 `apply_overlay_width` 仅调整逻辑宽度并保留当前高度。

### 设计参数（2026-12 公开横评/官网价，仅供选择参考，以账单为准）

- 歌词识别错字率：Gemini 3.1 Pro 4.9%、Qwen3-ASR Flash 5.4%、ElevenLabs Scribe v2 5.9%、Gemini 3.8 Flash 6.0%、MAI-Transcribe 2 7.7%、Groq Whisper large-v3-turbo 24.8%；AudioShake Transcript 4 在 Jam-ALT 14.4%。
- 价格：MAI-Transcribe 2 ≈ $0.10/hr（OpenRouter）、ElevenLabs Scribe v2 ≈ $0.22/hr、Gemini 3.8 Flash ≈ $0.27/hr、Groq ≈ $0.04/hr。
- 翻译横评（单曲七维，满分 1）：GPT-6-Sol 0.88、Kimi K3 0.80、GLM-5.3-Flash 0.79、Qwen3.6-Plus 0.71、DeepSeek-V4-Pro 0.62。

---

## 目录结构

```
float-lyric/
├─ src/                          React 19 + TypeScript + Vite 前端
│  ├─ App.tsx                    主界面外壳 / 播放状态 / 事件总线 / mock 路由
│  ├─ main.tsx                   入口（按窗口 label 分流主窗或悬浮窗）
│  ├─ components/
│  │  ├─ Player.tsx              页眉（编辑/导出/悬浮/锁定/⋯）/ 歌词区 / 运输条 / 确认框
│  │  ├─ Settings.tsx            居中设置模态（服务商预设、Key、接口地址 details、流程、悬浮字幕三背景）
│  │  ├─ Editor.tsx              字幕逐行编辑抽屉（脏检查 + 放弃确认）
│  │  ├─ Confirm.tsx             自定义确认框（Esc 取消 / Enter 确认）
│  │  ├─ Overlay.tsx             悬浮窗（三背景、自适应高度、悬停 5 控件、锁定）
│  │  ├─ JobCard.tsx             任务进度（JobInline 横幅 / JobStage 大进度）
│  │  ├─ Brand.tsx               品牌图形 BrandMark（微型机器：机身 + 屏幕 + 三条歌词条）
│  │  ├─ Icon.tsx                自建线性 SVG 图标集（约 30 个，零依赖）
│  │  └─ Toast.tsx               轻提示
│  ├─ lib/
│  │  ├─ api.ts                  invoke 封装 / 事件 / 对话框 / 窗口工具
│  │  ├─ mock.ts                 浏览器预览用 mock 后端（localStorage）
│  │  ├─ providers.ts            ASR / 翻译服务商预设（模型、价格、Key 提示）
│  │  ├─ types.ts                与 Rust 对齐的 TS 类型
│  │  └─ format.ts               时间/偏移/来源文案格式化
│  └─ styles/                    tokens.css（v9 设备 token）、global.css
├─ src-tauri/                    Tauri 2 + Rust
│  ├─ src/
│  │  ├─ models.rs               Song / Line / SubtitleDoc / Settings / OverlaySettings…
│  │  ├─ storage.rs              library.json / settings.json / subs 读写
│  │  ├─ lrc.rs                  LRC/SRT 解析与合并、时间戳、LRC/SRT/TXT 导出
│  │  ├─ meta.rs                 音频哈希（size+首尾 1MB sha1）、标签/时长读取、mime
│  │  ├─ keys.rs                 系统凭据库读写与掩码
│  │  ├─ providers.rs            LRCLIB / ASR / 翻译 / 测试连接 / 错误映射
│  │  ├─ pipeline.rs             查库 → 识别 → 翻译 → 缓存（含仅翻译）
│  │  ├─ lib.rs                  Tauri 命令注册、悬浮窗创建与控制
│  │  └─ main.rs
│  ├─ Cargo.toml
│  ├─ tauri.conf.json            窗口、assetProtocol、bundle
│  └─ capabilities/default.json  权限（core:default、start-dragging、dialog:default）
├─ app-icon.png / src-tauri/icons/（含 app-icon.svg 源文件）
├─ DESIGN.md                      v9 设计规范（7 条原则 → token / 组件 / 悬浮窗规范）
└─ README.md
```

---

## 平台状态

- **Windows**：✅ 完整支持（已在本机构建并验证）。v9 正式安装包已完整实测（见下方「已知限制与实测范围」第一条）；本机已安装到 `%LOCALAPPDATA%\FloatLyric\float-lyric.exe`（开始菜单有 FloatLyric 快捷方式），重装/更新直接再跑安装包即可。Debug 版与浏览器 mock 预览（`npm run dev`）仍可用。
- **Android / iOS**：⏳ 尚未构建（本机为 Windows，缺 macOS/Xcode 与 Rust 移动 target / NDK）。架构已为移动端预留：Tauri 2 支持移动端、Rust 核心无桌面专属逻辑、前端为响应式单页。后续步骤：
  1. `rustup target add aarch64-linux-android armv7-linux-androideabi aarch64-apple-ios`；Android 安装 NDK 并设置 `ANDROID_HOME`/`NDK_HOME`；iOS 需 macOS + Xcode。
  2. 悬浮字幕在移动端需换实现：Android 用 `SYSTEM_ALERT_WINDOW` 悬浮窗；iOS 用画中画（PiP）或灵动岛/Live Activity，或改为系统级歌词卡片 + 锁屏/通知栏控制。
  3. 凭据库改用 Android Keystore / iOS Keychain（`keyring` crate 对应 feature）。
  4. 移动端音频播放改用本地资源/流式 URL，验证 `convertFileSrc` 行为。
  5. 备选路径：同一 React 前端可由 Capacitor 封装。

---

## 已知限制与实测范围

- **v0.1.3 播放器优先布局：去掉常驻歌单，上一首/下一首上转盘（2026-12-24，正式安装版，清空数据后通过）**：
  - 反馈：「用户记不住歌名，只知道上一首/下一首；默认直接看到歌单列表没什么用。」改动：移除常驻 `sidebar`，`.app` 改单列，`.main` `flex:1` 占满整窗；865px 窗口下显示屏宽度由约 579px 扩到 817px；页眉改为 品牌铭牌 +「曲目 N」键（`.lib-btn`）+ 曲名/元信息 + 工具键 + 常驻设置圆键；空库待机屏共用同一页眉（品牌 + 设置）。
  - 底部转盘改为对称五键：`上一首 / −10s / 播放 / +10s / 下一首`。原 `skipBack`/`skipFwd` 图标本就是上一首/下一首符号，之前误当 10 秒用；新增 `back10`/`fwd10` 圆箭头 +「10」图标；只有一首歌时两端 `disabled`（不透明度 35%、无投影）；键盘 ←/→ 仍 ±10 秒。
  - 曲目列表收进左侧抽屉 `.library-drawer`（316px，遮罩淡入 + 滑入，Esc/点遮罩关闭），保留序号、曲名/歌手、状态 LED、悬停移除确认与导入键（导入成功自动收起）。抽屉选歌、上一首/下一首、播完自动接下一首均在原本播放中时保持播放（`autoplayRef`，`src` 重载后 `audio.play()`）；暂停中切歌保持暂停；播到列表最后一首结束即停不循环；移除当前曲目优先选原位置后一首，空库回待机。
  - 端到端（`.ego/player-first.mjs`，CDP 9334，865×576 CSS）：`sidebar:0`、品牌/「曲目 2」/五键齐全、无横向溢出；抽屉 `316×576` 两条（夜曲 / First Love）；点第二首抽屉关闭并切到 First Love；下一首→夜曲、上一首→First Love（首尾循环）；播放中 1.27s 点下一首→夜曲 `paused:false, t=1.74s`；暂停后切歌 `paused:true`；单曲时两端 `disabled:true`；移除全部后待机屏 `817×482`、页眉品牌与设置键在、设置可开。修复首次测试发现的 `.main` 缺 `flex:1`（待机屏曾只有 224px 高）。截图：`docs/screenshots/player.png`（更新）、`library.png`（新增）。
  - `npx tsc --noEmit` 通过；`npx tauri build` 产出 `FloatLyric_0.1.3_x64-setup.exe`（3,432,477 字节，SHA256 `278AAF6CB2A160D8E1374199D32F6891EE2AF5941E29D9EC77C0649EABBF8AF8`）。
- **多语种实测第二批：中文 / 日语 / 韩语 / 葡萄牙语 / 俄语（2026-12-24，v0.1.2 本地服务器 + large-v3-turbo 关 VAD，自动检测语种全部正确）**：
  - 语料：archive.org 录音室专辑 + LRCLIB 同步歌词，15 首。中文 3 首：周杰伦《夜曲》CER 46.6%、《一路向北》55.4%、《发如雪》65.9%（已用 OpenCC 繁转简；另有「优优独播剧场…作词李宗盛」开场幻觉）；中文歌整体不可用，建议云端识别。
  - 日语 3 首：宇多田ヒカル《First Love》15.8%、《Movin' on without you》29.3%、《甘いワナ》92.6%（结尾 50 s 空段重复幻觉「I see a red door…」+「ご視聴ありがとうございました」，截掉尾奏仍 47%；前奏幻觉「作詞・作曲・編曲 初音ミク」）。慢歌可用，快歌不稳。
  - 韩语 3 首：BTS《피 땀 눈물》WER 44.7% / CER 42.4%、BTS《Danger》61.5% / 34.2%、TWICE《CHEER UP》36.0% / 25.4%；英文混句与说唱段错误多，逐句不可靠。
  - 葡萄牙语 3 首：Legião Urbana《Tempo Perdido》11.1% / 13.1%（去掉开场幻觉「legenda adriana zanotto」后 CER 4.9%）、《Eduardo e Mônica》12.2% / 9.1%、《Monte Castelo》10.1% / 6.7%——可用。
  - 俄语 3 首：Кино《Группа крови》23.6% / 21.6%（去掉「Субтитры создавал DimaTorzok」后 WER 16.5%）、《Спокойная ночь》表面 61.0% / 68.5%，但 LRCLIB 真值缺最后一段主歌，只比真值覆盖段 CER 1.2%，另有「Продолжение следует…」与结尾字幕组幻觉；《Пачка сигарет》24.0% / 20.0%（歌词中间插入「субтитры сделал dimatorzok」幻觉）。俄语识别本身很好，痛点是固定的字幕组/预告幻觉，需要人工删行。
  - 工具：`D:\tmp\fl-local-asr\setup_new_langs.py`（下载 + LRCLIB 真值）、`bench_clean.py`（新增 SONGS、中文/日文 WER 置 n/a 只算 CER）、`rescore_cjk.py`（OpenCC t2s 重算中文 CER）、`adjust_v3.py`（去掉幻觉段后的调整值）；结果 `langs/bench-clean-v3.json`、`raw-clean-v3-*.json`、日志 `bench-clean-v3.log`。本轮无应用代码改动，仅更新文档与 README 多语种表。
- **v0.1.2 多语种实测与语种检测修复（2026-12-24，正式安装版，清空数据后通过）**：
  - 动机：验证本地识别不只在英语上准。用 archive.org 干净录音室音频 + LRCLIB 同步歌词作真值，`whisper-large-v3-turbo`（faster-whisper CPU int8、20 线程、VAD 关）实测德/意/西/法/阿各 2–4 首真实歌曲。结果表与解读见根目录 README「多语种真实歌曲实测」。
  - 结论：德/意 2–7% WER（Rammstein《Ohne dich》2.0%、Mahmood《Soldi》5.7%、Toto Cutugno《L'Italiano》7.2%）；西语 10–33%（Maná 10.3%、Juanes 14.3%、BVSC《Chan Chan》26.2%、Manu Chao 32.8%）；法语 20.7–27.9%（副歌重复被压成「papa」）；阿拉伯语 64.6–75.2% / CER 27.7–50.4%（Amr Diab、Hussain Al Jassmi、Fairuz），夹带「订阅频道」「感谢观看」等幻觉，本地 Whisper 的阿拉伯语基本不可用。英语参照 0.5%。
  - **定位并修复缺陷**：Whisper 自带语种检测只听前 30 秒，长乐器前奏会让它猜错语种并整首输出错误语言的幻觉——Fairuz《نسّم علينا الهوا》（前 30 s 纯乐器）被判成英语（WER 104%），Juanes《La Camisa Negra》被判成英语，SoundCloud 现场版被判成俄语（整篇「Субтитры создавал DimaTorzok」）。`tools/local-asr-server/server.py` 新增 `detect_language()`：整曲均匀取 `FL_ASR_LANG_WINDOWS`（默认 5）个 30 秒窗口，丢弃置信度 <0.5 的窗口后按概率累加取最高；请求带 `language` 字段时直接采用。实测窗口日志 `0s=en:0.65 52s=ar:0.78 104s=ar:0.96 156s=ar:0.78 208s=ar:0.87 -> ar`；修复后 Fairuz 自动判 ar（WER 74.4% / CER 38.6%），Juanes 自动判 es（14.3% / 10.4%），与强制指定一致。
  - 应用端：设置 → 识别服务（自定义/OpenAI 兼容）新增「语言」下拉（自动检测 + 中/英/德/意/西/法/阿/日/韩/俄/葡/土/印/印尼/荷/波/越/泰），写入 `settings.json` 的 `asrLanguage`，请求时作为小写 ISO-639-1 放进 `language` 表单字段（`providers.rs` `asr_openai_compat`，对任何 provider 非空即发送）。
  - 端到端（`.ego/lang-hint.mjs`，真实安装版 0.1.2，CDP 9334）：选 `custom` 后出现语言下拉（截图为证，样式与其它下拉一致）→ 选「阿拉伯语」→ `get_settings` 返回 `asrLanguage: "ar"` → 导入 Fairuz mp3 → 关 LRCLIB/自动翻译 → 运行 90.6 s 完成 → 16 行原文，服务器日志 `lang=ar segs=24 ... detect: given:ar`，确认字段透传。测试用 8124 turbo 服务与 8123 small 服务已停止。
  - `npx tsc --noEmit` 通过；`npx tauri build` 产出安装包 `FloatLyric_0.1.2_x64-setup.exe`（3,430,590 字节，SHA256 `1DE97D34E4770B4578D069CE305F372E3E3F45B115CDC96291050CFAA586F46D`）。`tools/local-asr-server/README.md` 补充多窗口检测与 `FL_ASR_LANG_WINDOWS` 说明。
- **v0.1.1 本地识别（无 Key · 自定义 OpenAI 兼容）实测（2026-12-24，正式安装版 `http://tauri.localhost/`，清空数据后全流程通过）**：
  - 识别服务「自定义（OpenAI 兼容）」允许不填 Key：`providers.rs` 空 Key 仅对 `custom` 放行且不发送 `Authorization`；`pipeline.rs` 新增 `resolve_key`；`test_connection` 对 `custom` 无 Key 时直接发 `GET {base}/models`。设置页 Key 行显示「无需 Key」+「填写 Key」按钮，未填 Key 时「测试连接」不再禁用；无字幕页缺 Key 提示只对云端服务商显示，`custom` 未填接口地址时提示「未填写识别接口地址」。`custom` 识别表单附带 `timestamp_granularities[]=word`。
  - 断行规则：先按 `segments` 建行；仅在 `segments` 为空、或任一段 >12 秒（如开了 VAD 的长段）且返回了 `words` 时，才按「停顿 >0.9 秒或 52 字符」重建（与 ElevenLabs 路径同规则）。实测 `large-v3-turbo` 关 VAD 时返回 30 段、一行一歌词，不会被 52 字符规则切碎（旧版 words 优先会切成 28 行碎句）。
  - 本地测试服务器（`tools/local-asr-server`，faster-whisper，CPU int8，20 线程，无独显）：`Josh Woodward《Ode to February》`（CC-BY 4.0，185 秒，官方歌词 186 词）——`small` VAD 开 18.4 s / WER 16.7%；`small` VAD 关 20.5 s / 3.2%；`large-v3-turbo` VAD 开 42.3 s / 14.0%（吞掉结尾、并段）；`large-v3-turbo` VAD 关 68–73 s / **0.5%**（仅 drab→drap 1 词）。Windows TTS 朗读：德语 `small`/`turbo` 均 4/4；中文 `small` 繁体 + 错字，`turbo` 4/4 简体。
  - 端到端（`.ego/local-asr.mjs`，exit=0）：设置 → ASR `custom` →「无需 Key」/「测试连接」可用 → 接口地址 `http://127.0.0.1:8124/v1` →「连接正常」→ 关 LRCLIB 与自动翻译 → 导入 mp3 → 点「识别并翻译」→ 68.0 s 完成 → 30 行 `source: "asr:custom"`、元信息「语音识别 · 未翻译」→ 播放 13.14 s 当前行为第一行（activeIdx 0）。截图 `.ego/local-asr/local-asr-0{1..4}-*.png`。
  - 安装包 `FloatLyric_0.1.1_x64-setup.exe`（3.26 MiB / 3,423,528 字节，SHA256 `9EE81AC4AC33284827ECFCAD8C47EE696F061FA1FA8AD3A5CD33B399A918686A`）。GPU（CUDA）识别路径脚本自动检测，但本机无 NVIDIA GPU，**未实测**；本地 LLM 翻译（Ollama 等，同为自定义无 Key）**未实测**。
- **v9.3「设备 / FL-01」播放键与动效实测（2026-12-24，正式安装版 `http://tauri.localhost/`，清空数据后全流程通过）**：
  - 播放键：从 46px 黑色圆键（1px 黑边 + 顶部高光 + 大投影）改为 **42px 唯一橙键**——`#f25c19` 底 + 深墨图标 19px，无描边、无高光、只有一道 1px 投影；按下 = `#e4500f` + 下沉 1px。与两侧 34px 米白圆键同族，不再是主界面里唯一的黑色圆球。
  - 动效层（`global.css` 末尾 Motion 段）：按键 / 曲目键 / 开关 / 菜单项统一 `background · color · border-color · box-shadow · transform · opacity` 110ms 过渡，按下下沉 1px；屏幕内容换屏 `screen-in`（淡入 + 上移 6px，260ms）；当前歌词行落定 `line-in`（180ms）；播放 ↔ 暂停图标 `icon-pop`（0.7 → 1 缩放 + 淡入，180ms）；LED 状态 180ms；悬浮窗换行 `ov-in`（180ms）。
  - 新增 设置 → 界面 → 动效（跟随系统 / 开 / 关），写入 `settings.json` 的 `motion` 字段（Rust `Settings.motion`，`serde(default)` 兼容旧配置），主窗通过 `motion:changed` 事件同步到悬浮窗。
  - **关键发现**：本机 Windows 关闭了动画效果（`HKCU\Control Panel\Desktop\WindowMetrics\MinAnimate = 0`），WebView2 因此命中 `prefers-reduced-motion: reduce`，旧版把所有过渡收敛到 0.01ms——这就是「没有动画」的原因。实测（`.ego/verify-motion.mjs`）：默认 `data-motion` 为空、时长 `1e-05s`；在设置里选「开」后 `data-motion="on"`，`play-btn` 过渡 `0.11s`、`play-ico` `0.18s`、`lyrics-wrap` `0.26s`、当前行 `0.18s`；点播放后 `document.getAnimations()` 抓到 `icon-pop`，点歌词行抓到 `line-in` 与过渡；随后恢复「跟随系统」。
  - `npx tsc --noEmit` 通过；`npx tauri build` 产出 **3.28 MiB（3,436,287 字节）**，已覆盖根目录 `FloatLyric_0.1.0_x64-setup.exe`（SHA256 `E1B349CB29BF1E180D5C9DD3FB77CEC4FA869ADFE6E32E4F98108EC36ECBFB33`）；`.ego/v9-prod.mjs` 全流程 exit=0（脚本里悬浮字幕分段选择器的分区索引已随新增「界面」分区从 3 调整为 4）。
- **v9.1「设备 / FL-01」去线版实测（历史，2026-12-24，已被 v9.3 取代）**：
  - 去掉全部无功能的线：侧栏与主区之间的接缝线、侧栏底部「设置」上方的分隔线、控制条上边框、速度键与偏移组之间的竖线、当前歌词行左侧 2px 琥珀竖条、推子下方的印刷刻度、激活曲目的 1px 描边、设置/编辑面板的头尾分隔线与区块分隔线、拖拽遮罩的 2px 虚线框、悬浮窗的 2px 米白描边与底部琥珀进度线、屏幕下缘的 1px 高光线。层级改由间距、字号与明暗承担；只保留控件自身的边（键帽边、输入框边、编辑行与设置行的行分隔）。
  - `npx tsc --noEmit` 通过；`npx tauri build` 产出安装包 **3.28 MiB（3,434,228 字节）**，已覆盖根目录 `FloatLyric_0.1.0_x64-setup.exe`（SHA256 `07E73D28BD7E81226803C465B5504E34AE3A561329F0AF274B07DF351DD10F6C`）；`.ego/v9-prod.mjs` 全流程 exit=0，22 张截图已按新版重出。
  - 实测 865×576 CSS（1.875 DPR）：机身 `#eceae4`、侧栏 236px、页眉 56px、控制条 84px、gutter 24px；显示屏 `#15161a` + 圆角 14px + 内凹投影 + 4.5% 白点阵，待机屏四边内缩 24px；当前行原文 28px/600 屏白 `rgb(242,239,232)`、译文 15px 琥珀（无竖条）；其余行 19px `#9a9ea6` / 译文 14px `#868a92`；曲目序号 `01 / 02` + LED 三态，激活曲目为按下键帽（无描边）；控制条为 46px 黑色播放键 + 无刻度推子 + 唯一橙键 `#f25c19`。
  - 全流程回归：空库 → 导入 2 个 WAV → 无字幕页 → 真实命中 LRCLIB 92 行 → 导出菜单 3 项（Esc 关闭）→ ⋯ 菜单 3 项 → 重新识别确认框（取消保留 92 行）→ 编辑抽屉（92 行，写入译文保存，提示「已保存」、元信息「已翻译」、状态点变双语）→ 播放至 18.18s 当前行双语高亮 → 速度循环、前进/后退 10s、偏移 ±0.2s 归零、空格播放/暂停 → 设置面板 → 悬浮窗三背景 / 字号 / 锁定 → 移除曲目确认框 → 拖拽事件。
  - 悬浮窗（Rust 侧未改）：M 档 544×97 CSS、`overlay_fit_height` 贴合 97.5px；卡片 = 深色屏 + 投影（无描边、无进度线）；半透明 = `blur(22px) saturate(140%)`；仅文字 = 透明无底 + 双层黑阴影 + 白字；悬停为米白键帽工具条（5 枚 24px 方键）；L 档 625×113、原文 26px，循环回 M；锁定后控件 0 个、主窗显示解锁、解锁恢复、关闭恢复非激活。
  - 设置面板、移除曲目确认框、拖拽遮罩（`rgba(236,234,228,0.96)` + `blur(6px)`，无虚线框）与重复文件提示均通过。
  - 收尾：已停止 `float-lyric.exe`、删除 `%APPDATA%\com.floatlyric.app` 测试数据，`cmdkey /list` 无 `float` 残留凭据；根目录安装包与 `target\release\bundle\nsis\` 产物一致。
- **v9「设备 / FL-01」首版实测（历史，2026-12-24，已被 v9.1 取代）**：
  - 全流程回归（`.ego/v9-prod.mjs`，22 张截图在 `.ego/v9/prod-v6-*.png`，脚本 exit=0）：空库 → 导入 2 个 WAV → 无字幕页 → 真实命中 LRCLIB 92 行 → 导出菜单 3 项（Esc 关闭）→ ⋯ 菜单 3 项 → 重新识别确认框（取消保留 92 行）→ 编辑抽屉（92 行，写入译文保存，提示「已保存」、元信息「已翻译」、状态点变双语）→ 播放至 18.18s 当前行双语高亮 → 速度循环、前进/后退 10s、偏移 ±0.2s 归零、空格播放/暂停 → 设置面板 → 悬浮窗三背景 / 字号 / 锁定 → 移除曲目确认框 → 拖拽事件。
  - 悬浮窗（Rust 侧未改，仅换皮）：M 档 544×97 CSS、`overlay_fit_height` 贴合 97.5px；卡片 = 深色屏 + 2px 米白描边 + 琥珀进度线；半透明 = `blur(22px) saturate(140%)`；仅文字 = 透明无底 + 双层黑阴影 + 白字 + 隐藏进度线；悬停为米白键帽工具条（5 枚 24px 方键）；L 档 625×113、原文 26px，循环回 M；锁定后控件 0 个、主窗显示解锁、解锁恢复、关闭恢复非激活。
  - 设置面板（米白面板 + 分组标签 + 字段凹槽）、移除曲目确认框、拖拽遮罩（`rgba(236,234,228,0.96)` + `blur(6px)`）与重复文件提示均通过。
  - 收尾：已停止 `float-lyric.exe`、删除 `%APPDATA%\com.floatlyric.app` 测试数据，`cmdkey /list` 无 `float` 残留凭据；根目录安装包与 `target\release\bundle\nsis\` 产物一致。
- **v8「White Room / 独立产品」风格重塑实测（历史，2026-12-24，正式安装版 `http://tauri.localhost/`，清空数据后全流程通过）**：
  - 视觉与字体：移除全部 7 个本地字体包（Bricolage / Geist / Newsreader / IBM Plex Mono / Noto Serif SC / 霞鹜文楷），全站改用系统字栈；`npx tsc --noEmit` 通过；`npx tauri build` 产出安装包 **3.28 MiB（3,438,057 字节）**，已覆盖根目录 `FloatLyric_0.1.0_x64-setup.exe`。实测 865×576 CSS（1.875 DPR）：侧栏 `#f5f5f7`、主区白色圆角浮起面板、激活曲目为白色浮起行 + 蓝点；当前行原文 27px/600 墨色 + 2.5px 蓝竖条、译文 16px 次级墨；页眉 20px 曲名 + 12px 元信息 + 无边框文字工具；运输条为裸墨色播放图标 + 3px 灰轨蓝进度条；空库 74px 蓝色渐变 BrandMark + 蓝色胶囊主按钮；应用图标已用新蓝渐变 SVG 重新生成全套尺寸。
  - 全流程回归（`.ego/v8-prod.mjs`，22 张截图在 `.ego/v8/prod-v6-*.png`）：空库 → 导入 2 个 WAV → 无字幕页 → 真实命中 LRCLIB 92 行 → 导出菜单 3 项（Esc 关闭）→ ⋯ 菜单 → 重新识别确认框（取消保留 92 行）→ 编辑抽屉（右侧白色圆角面板，写入 4 行译文保存，状态点变双语）→ 播放至 17.2s 当前行双语高亮 → 速度循环、前进/后退 10s、偏移 ±0.2s 归零、空格播放/暂停全部通过。
  - 设置模态（iOS 分组表：灰底 + 白色圆角卡片 + 发丝线行 + iOS 绿开关 + 白色滑块分段）：provider 切换、`<details>` 展开收起、假 Key 保存 `••••••1234`、真实请求 ElevenLabs 401 中文提示、删除 Key 确认框、自动翻译开关、半透明 `opacity 0.58`、仅文字禁用滑杆、卡片恢复 0.94、L/原文与 M/双语还原、Esc 关闭——全部通过。
  - 悬浮窗：M 档 544×98 CSS、`overlay_fit_height` 贴合 97.5px；卡片为白毛玻璃（`blur(24px) saturate(180%)`、0.5px 黑边、蓝译文 `#0066cc`）；半透明为中性深色毛玻璃（`rgba(28,28,30,.58)`）；仅文字透明无底双层黑阴影并隐藏进度条；卡片悬停为白毛玻璃胶囊，深色背景为深色胶囊（5 控件）；L 档 625×147、循环回 M；锁定后控件 0 个、主窗显示解锁、解锁恢复、关闭恢复非激活。
  - 移除曲目确认框（Apple alert 风格：居中标题 + 等宽胶囊按钮、危险项浅红底红字）、拖拽白 80% 毛玻璃遮罩 +「松开即可导入歌曲」、重复文件提示均通过。
  - 收尾：已停止 `float-lyric.exe`、删除 `%APPDATA%\com.floatlyric.app` 测试数据，`cmdkey /list` 无 `float` 残留凭据；根目录安装包与 `target\release\bundle\nsis\` 产物一致（SHA256 `4F266CEAE6FBCBD1267F65308D6DB84380DA85CD1E58C5777AB2DE3712AEA9CB`）。
- **v7「余烬 / Ember」风格重塑实测（历史，2026-12-23，正式安装版 `http://tauri.localhost/`，清空数据后全流程通过）**：
  - 视觉与字体：`npx tsc --noEmit` 通过；`npx tauri build` 产出安装包 8.49 MiB（8,904,177 字节，新增 Bricolage Grotesque Variable、IBM Plex Mono 400/500、霞鹜文楷屏幕版单变体子集），已覆盖根目录 `FloatLyric_0.1.0_x64-setup.exe`。实测 865×576 CSS（1.875 DPR）：侧栏 `#12110f`、主区 `#191714`、激活曲目整行 `rgb(255,107,53)` 橙底 + 深墨字 `rgb(23,19,15)`；当前行原文 `rgb(244,239,228)` 28px / 译文 `rgb(255,155,115)` 18px 文楷；页眉标题 Bricolage 23px、元信息 IBM Plex Mono 10.5px；工具栏去边框无底色，激活态橙浅底；运输条 58×42 圆角矩形橙播放键、`00:17 / 03:53` mono、速度/偏移 mono；`text-wrap: balance` 后两行字幕均衡换行（`Drinking fast, and then` / `we talk slow (mm-mm)`）。
  - 全流程回归（沿用 v6 脚本 `.ego/v7-prod.mjs`，截图为 `.ego/v7/prod-v6-*.png`）：空库（60px 橙底三错位条 BrandMark + 文楷「导入一首歌开始」+ 橙按钮）→ 导入 2 个 WAV（侧栏橙底激活行）→ 无字幕页 → 点「识别并翻译」真实命中 LRCLIB 92 行 → 导出菜单 3 项（Esc 关闭）→ ⋯ 菜单 3 项 → 重新识别确认框取消保留 92 行 → 编辑抽屉写入 4 行译文保存（状态点 `bilingual`、元信息「已翻译」）→ 播放至 17.2s 当前行双语高亮 → 速度 `1× → 1.25× → 1×`（`audio.playbackRate` 同步）→ 20s 前进 10s 到 30s、后退回 20s → 偏移 `0.0s → +0.2s → 0.0s` → 空格播放/暂停。
  - 设置模态：四区块与 provider 切换（GLM ↔ DeepSeek 并还原）、`#asr-base` details 展开/收起、假 Key 保存 `••••••1234`、真实请求 ElevenLabs 401 只显示一句中文、删除 Key 确认框后 `hasKey:false` 且测试禁用、自动翻译 `true → false → true`、半透明 `opacity 0.58`、仅文字禁用滑杆、卡片恢复 0.94、L/原文与 M/双语还原、Esc 关闭——全部与 v6 行为一致；模态 680×530、奶油选中分段、橙底深墨钮开关、奶油 toast「已删除 API Key」。
  - 悬浮窗：M 档 544×98 CSS、`overlay_fit_height` 贴合 97.5px；卡片 `rgba(244,239,228,0.94)` + 原文 `rgb(27,23,19)` / 译文 `rgb(185,59,13)`；半透明 `rgba(18,16,14,0.58)` + `blur(18px) saturate(1.4)` + 原文 `rgb(247,242,232)` / 译文 `rgb(255,179,143)`；仅文字透明无底三层黑阴影 + 隐藏进度条；三背景共用深墨悬停胶囊（5 控件）；L 档 625×147、原文 26px、`balance` 换行无孤字；循环回 M；锁定后控件 0 个、主窗显示解锁、解锁恢复、关闭恢复非激活。
  - 移除曲目确认框（取消/确认）、拖拽 `tauri://drag-enter` 暖炭蒙层 + 橙色虚线 + 文楷「松开即可导入歌曲」、`leave` 消失、`drop` 重复文件提示均通过。
  - 收尾：已停止 `float-lyric.exe`、删除 `%APPDATA%\com.floatlyric.app` 测试数据，`cmdkey /list` 无 `float` 残留凭据；根目录安装包与 `target\release\bundle\nsis\` 产物一致。
- **v6「清爽原生 / Calm Native」全面重写实测（历史，2026-12-23，正式安装版 `http://tauri.localhost/`，清空数据后全流程通过）**：
  - 视觉与布局：`npx tsc --noEmit` 通过；`npx tauri build` 产出安装包 3.42 MiB（原 v5 11.4MB，因移除衬线字体子集）；重装覆盖 `FloatLyric_0.1.0_x64-setup.exe`。实际窗口 865×576 CSS（本机 1.875 DPR），侧栏 248px、主区白色表面 `#ffffff`、侧栏 `#f6f6f4`；页眉在 ≥760px 显示文字标签「编辑 / 导出 ▾ / 悬浮字幕」；元信息收敛为 `Ed Sheeran · LRCLIB · ● 已翻译` 不再与工具栏碰撞；歌词当前行 28px/600 + 3px 蓝竖条、译文 17px/500 深蓝 `#1d4ed8`、其余行 19px 三级灰 `#6b6b70`；正文对比度全部 ≥ 4.5:1。
  - 空库与导入：空库居中显示蓝色 BrandMark 60px +「导入一首歌开始」+ 拖拽提示 + 蓝色「导入歌曲」+ 格式行；侧栏顶部「曲目 + 导入」、底部「设置」。导入两个 WAV 后侧栏显示两首曲目与状态点；无字幕页显示「识别并翻译」「导入字幕」与「未配置识别 Key · 去设置 →」。拖拽事件实测：emit `tauri://drag-enter` → 全窗虚线圈与「松开即可导入歌曲」遮罩出现；`tauri://drag-leave` 消失；`tauri://drag-drop` 触发导入流程并提示「这些歌曲已经在媒体库中了」，遮罩消失。
  - 主流程：点击「识别并翻译」真实命中 LRCLIB 92 行 → 页眉元信息 `未翻译` → 导出菜单（LRC / SRT / TXT 三项，Esc 关闭）→ ⋯ 菜单（补全译文 / 重新识别 / 删除字幕）→ 点「重新识别」弹自定义确认框，取消后保留 92 行 → 编辑抽屉写入 4 行译文保存（提示「已保存」，元信息变「● 已翻译」，侧栏状态点变实心蓝）→ 播放至 17.5s 当前行双语高亮（原文 `Drinking fast, and then we talk slow (mm-mm)` / 译文「喝得很快，然后慢慢聊」）。
  - 运输条：速度 `1× → 1.25×` 且 `audio.playbackRate = 1.25`，循环回 `1×`；音频 20s 时点前进 10 秒 → 30s (`00:30 / 03:53`)，后退 10 秒 → 20s；偏移 `0.0s → +0.2s` 并写回缓存，点数字归零 `0.0s`；空格键播放/暂停切换实测有效。
  - 设置模态（680×530 CSS，body 可滚动 1175px）：四区块「识别服务 / 翻译服务 / 流程 / 悬浮字幕」；翻译服务商 `glm (glm-5.3-flash) → deepseek (deepseek-v4-pro) → 还原 glm`；“自定义接口地址” `<details>` 默认收起、点击展开显示 `#asr-base`（占位符 `https://api.elevenlabs.io/v1`）；假 Key 保存显示 `••••••1234`，未保存时「测试连接」禁用，保存后点击真实请求 ElevenLabs 返回 401，界面只显示一句「API Key 无效或已过期（401）」（原始 JSON 放悬停提示）；删除 Key 弹确认框，确认后 `hasKey:false` 且测试按钮恢复禁用；自动翻译开关 `true → false → true` 持久化；悬浮区切换「半透明」→ `opacity 0.58`、滑杆 58%；切换「仅文字」→ 滑杆禁用、显示「—」；切回「卡片」→ `opacity` 自动恢复 0.94；字号 L / 原文生效后还原 M / 双语；Esc 关闭模态。
  - 悬浮字幕窗口：M 档窗口 544×99 CSS（`overlay-root` 97.2px，`overlay_fit_height` 精确贴合，无裁切）显示当前行原文/译文 + 底部蓝色进度线；悬停出现 5 个控件（背景 / 显示内容 / Aa / 锁定 / 关闭）。三背景实测：卡片 `rgba(255,255,255,0.94)` + 黑原文/深蓝译文；点背景 → 半透明 `rgba(17,17,20,0.58)` + `blur(18px) saturate(1.4)` + 白/浅蓝字；再点 → 仅文字 `rgba(0,0,0,0)`、无边框无阴影、`text-shadow` 三层黑阴影、白字、隐藏进度条；再点回卡片 `opacity 0.94`。字号 M→L：窗口 625×147、原文 26px、高度贴合 147.4；逐次点击 L→XL→S→M 回到 544×98。悬停点锁定 → 控件从 DOM 移除、主窗工具栏变「已锁定：鼠标穿透悬浮窗，点击解锁」；主窗点击解锁 → 控件恢复；主窗点击「关闭桌面悬浮字幕」→ 按钮恢复非激活，悬浮窗隐藏。
  - 媒体库移除：侧栏悬停删除按钮弹确认框「从媒体库移除？…原音频文件不会被删除」，取消保留 2 首，确认后剩 1 首且当前曲目不变。
  - 收尾：已停止 `float-lyric.exe` 进程、删除 `%APPDATA%\com.floatlyric.app` 测试数据、`cmdkey /list` 无 `float` 残留凭据；测试脚本与全部截图在 `float-lyric/.ego/v6-prod.mjs`、`float-lyric/.ego/v6/prod-v6-*.png`。
- **真实应用实测（debug 版，2026-12-23）**：已跑通「导入本地 WAV（标签/时长解析）→ LRCLIB 真实命中（Shape of You，92 行）→ 缓存 `subs/*.json` + `*.lrc`」；LRCLIB 未命中时走识别服务并给出缺 Key 中文提示；编辑译文并保存、偏移 ±0.2s 与归零、导出 LRC/SRT/TXT 文件内容正确；导入 SRT（德语 3 行）并随播放同步；悬浮窗真实创建、置顶显示当前行、播放时主窗与悬浮窗同步切换行、双语/原文/译文切换、字号循环、锁定/解锁（鼠标穿透）、关闭与重开、Windows 下移动窗口后位置自动保存并在重开后恢复；设置页 Key 保存进 Windows 凭据管理器（掩码显示）、删除后状态清除；用无效 Key 实测「测试连接」真实请求 ElevenLabs 与智谱 GLM 均返回并映射为中文「API Key 无效或已过期（401）」。
- **v5「唱片内页 / Record Sleeve」全面重设计实测（2026-12-23，debug 版 + 重新打包安装的正式版，两轮均通过）**：
  - 7 条原则落地（详见 `DESIGN.md`）：深墨书脊侧栏 + 暖纸 12 列栅格（1160 / gutter 48 / gap 24）+ 朱红焦点色（#DF3F2B，文字用深朱 #B43722）+ 苔绿仅表示连接成功；4 档字号梯度（42 / 34 / 23 / 13.5px，外加 11.5 / 10 微标）；正文对比度 ≥ 4.5:1；各层级统一 4px 步进；圆角 6 / 10 / 16 / 22 四档；动效 140 / 280 / 480ms 三档；品牌唱片图形（侧栏 BrandMark、空库 VinylArt、悬浮窗朱红点、应用图标同源）贯穿全应用。
  - 四套字体本地打包（Newsreader Variable 衬线、Noto Serif SC 600、Geist Variable、Geist Mono Variable），产物内字体 `document.fonts` check 全部 loaded（9 条）；`npx tauri icon src-tauri/icons/app-icon.svg` 重新生成 32/128/128@2x/ico/icns/android/ios 全套图标并目视确认；安装包因内嵌字体子集从 3.4MB 变为约 11.4MB。
  - Debug 走查（CDP 9333）：空库「听懂每一句。」→ 导入 → 无字幕态 → LRCLIB 92 行 → 菜单三组 7 项 → 编辑写入 4 行译文保存 → 播放至 17s 当前行居中双语高亮（active 原文 30px 墨色 + 2px 朱红竖线 + 17px 深朱译文，上下渐隐遮罩）→ 悬浮窗显示当前行原文/译文 + 底部 2px 朱红进度线，悬停 4 个 28px 圆形控件 → 锁定/解锁 → 设置四区块交互全量通过。
  - 宽屏 1440×900 模拟：歌词 `.lyrics-sheet` 占 x 268–1428，歌词行 x 407–1227（宽 820）；设置列 x 407–1207（宽 800）、页标题 30px、区块标题 22px；播放页歌词与设置页共用同一左轴 x=407，无横向溢出。
  - 正式安装版（`http://tauri.localhost/`，CDP 9334，安装包重装并清空数据后全流程）：空库 → 导入 2 个 WAV →「识别并翻译」真实命中 LRCLIB 92 行 →「⋯」菜单 → 编辑 4 行译文保存（标题下小字变红点「已翻译」、侧栏状态点变红）→ 播放至 17.95s 双语高亮 →「悬浮字幕」开启（按钮变墨黑并出现「锁定」）→ 悬浮窗当前行双语 + 进度线 + 悬停控件 → 锁定（收到 locked=true）→ 解锁 → 关闭恢复 → 设置：DeepSeek `deepseek-v4-pro` ↔ 智谱 GLM `glm-5.3-flash` 切换、假 Key 保存显示 `••••••1234` → 真实请求 ElevenLabs 返回 401 显示「连接失败 + 报错详情」→ 删除后 `hasKey:false`、悬浮外观 L / 原文 / 80% 生效并还原 M / 双语 / 92%。
  - 悬浮窗尺寸随字号分档（`src-tauri/src/lib.rs` `overlay_dims`：S 600×140 / M 680×160 / L 760×184 / XL 880×220 逻辑像素），实测 M 视口 544×128、XL 705×209，两行原文 + 译文无裁切。
  - 测试结束后已停止 debug 与正式版进程、停止 Vite dev、删除 `%APPDATA%\com.floatlyric.app` 测试数据；`cmdkey /list` 无 float 残留凭据（假 Key 已在测试中删除）。
- **v4「安静纸面」改版实测（2026-12-23，debug 版 + 重新打包安装的正式版，两轮均通过）**：
  - 减少可见元素：播放页顶栏只保留「悬浮字幕」按钮与「⋯」菜单；字幕信息收进标题下的一行小字（`Ed Sheeran · LRCLIB · 92 行 · ● 已翻译`）；编辑、导出 LRC/SRT/TXT、补全译文、重新识别、删除字幕全部收进「⋯」菜单，每个条目都是完整中文标签。
  - 侧栏：品牌 → 曲目列表（两行 + 状态点，悬停 ×）→ 底部细分隔线 + 「＋ 导入」「设置」两个无底文字按钮；去掉了大黑块导入按钮、「曲目 N」标签与带边框的设置卡片。
  - 无字幕页：只剩「还没有歌词」+「识别并翻译」（墨黑实心）+「导入字幕」（文字按钮）+ 缺 Key 红字「未配置识别 Key 去设置 →」；去掉了图标圆与说明句。处理中只显示进度条、百分比与阶段短句。
  - 编辑抽屉：去掉卡片、编号与边框输入框，改为细线分隔的平坦列表——每行只有时间戳、原文、译文，悬停行右上出现垃圾桶；底部「添加一行 / 取消 / 保存」。实测通过菜单进入、写入 4 行译文并保存（标题下小字变红点「已翻译」，侧栏状态点变红）。
  - 设置页：去掉每字段下的辅助说明句（改由占位符、ⓘ 与 tooltip 承担）；输入框改为浅灰底无边框、聚焦变白加黑边；服务商/模型/目标语言用原生下拉；开关、分段控件、滑杆右对齐成标准设置行。四区块总高从约 1174px 压到约 1100px 并保持统一 84px 标签列。实测：翻译服务商 DeepSeek（模型 `deepseek-v4-pro`、价格提示跟随）↔ GLM；模型输入失焦提交；目标语言切换；两个开关持久化；Key 保存显示 `••••••1234` → 真实请求 ElevenLabs 返回 401 显示「连接失败 + 报错详情」→ 删除后 `hasKey:false`；接口地址写入与清空；悬浮外观 L / 原文 / 80% 生效并还原 M / 双语 / 92%。
  - 正式安装版（`http://tauri.localhost/`，CDP 9334）：空库 → 导入 2 个 WAV →「识别并翻译」真实命中 LRCLIB 92 行 →「⋯」菜单 7 项（编辑字幕 / 导出 LRC / 导出 SRT / 导出 TXT / 补全译文 / 重新识别 / 删除字幕）→ 编辑保存后播放至 18.24s 当前行居中（activeRect 244–332，可视区 64–512）双语高亮 → 悬浮窗显示双语当前行，鼠标悬停出现 4 个圆形控件 → 主窗「悬浮字幕」变黑并出现「锁定」→「已锁定」后悬浮窗收到 locked=true → 解锁 → 关闭后按钮恢复为「悬浮字幕 + ⋯」→ 设置四区块与全部交互通过。测试结束后已停止进程、清空 `%APPDATA%\com.floatlyric.app`，`cmdkey /list` 无残留凭据。
- **v3「极简但清晰」改版实测（历史，2026-12-23，debug 版 + 正式版均通过）**：
  - 视觉体系：统一按钮（圆角 10、36px 高；主按钮墨黑、次按钮 hairline、小按钮 28/30px）替代圆钮/胶囊/圆形图标混用；侧栏、顶栏、主区、设置、编辑抽屉统一 8px 间距节奏与左右 40 留白；顶栏与底部运输条 hairline 分隔。
  - 空库：侧栏「浮词•」+ 全宽「＋ 导入歌曲」+ 底部「设置」；主区只有大按钮「＋ 导入歌曲」与 `MP3 · FLAC · WAV · M4A` 一行。
  - 侧栏：每首两行（曲名 + 歌手）、右侧状态点（空心未识别 / 灰仅原文 / 红含译文），悬停出现 ×（确认后移除，不删原文件）；「曲目 N」计数。
  - 无字幕页：麦克风图标圆 + 「这首歌还没有歌词」+ 一句用途 + 主次按钮「识别并翻译 / 导入字幕」+ 缺 Key 红色提示「未配置识别服务 Key · 去设置」；处理中显示波形 + 进度条 + 百分比 + 阶段短句。
  - 播放页：顶栏「曲名/歌手 + 悬浮字幕 / 锁定 / 编辑 / 导出」；信息行 `LRCLIB · 92 行 · 已翻译` + 「补全译文 / 重新识别 / 删除」；歌词大字高亮居中；运输条播放按钮 / 时间 / 进度 / 偏移。
  - 编辑抽屉：标题「编辑字幕」+「曲名 · 共 N 行」，每行编号、时间戳输入、原文/译文两栏、删除按钮；底部「添加一行 / 取消 / 保存」。
  - 设置页：四区块 `01 识别服务 / 02 翻译服务 / 03 流程 / 04 悬浮字幕` 全部带标题与分隔线；两栏字段栅格（92px 标签列）逐项对齐。实测：翻译服务商下拉 DeepSeek（模型自动变为 `deepseek-v4-pro`，价格提示跟随）→ 切回 GLM（`glm-5.3-flash`）；模型输入编辑并失焦提交；目标语言 简体中文 ↔ English；两个开关切换并持久化；保存测试 Key `sk-test-abcd1234` → 掩码 `••••••1234` → 测试连接真实请求 ElevenLabs 返回 401 并显示「连接失败 + 可折行报错详情」→ 删除后 `hasKey:false`；接口地址写 `https://example.test/v1` 并清空；悬浮外观 L / 原文 / 80% 生效并还原 M / 双语 / 92%。
  - 正式安装版（`http://tauri.localhost/`，CDP 9334）：空库 → 导入 2 个 WAV → 「识别并翻译」真实命中 LRCLIB 92 行 → 编辑抽屉写入 4 行译文并保存（信息行出现红点「已翻译」、侧栏状态点变红）→ asset 协议播放至 18.18s 双语高亮 → 悬浮窗显示双语当前行、悬停出现 4 个圆形控件 → 主窗「锁定 / 已锁定」切换（悬浮窗收到 locked=true/false）、关闭后按钮组恢复为 3 个 → 设置四区块渲染与交互通过。测试结束后已停止进程、清空 `%APPDATA%\com.floatlyric.app`，`cmdkey /list` 无残留凭据。
- **v2 图标化改版实测（历史，2026-12-23，debug 版 + 正式版均通过）**：
  - 空库：界面只剩品牌「浮词•」、侧栏 ＋、中央 84px 大圆 ＋ 与 `MP3 · FLAC · WAV · M4A` 一行格式提示（无 hero / 无步骤说明 / 无「本地运行·无后端」注脚）。
  - 侧栏：每首歌只显示曲名 + 状态点（空心 = 未识别，灰 = 仅原文，红 = 含译文）；悬停时状态点换成 ×（确认后从库中移除，不删原文件）；歌手与状态写在 tooltip 里。
  - 无字幕页：只有中央大圆麦克风、小圆上传、带红点的小圆钥匙（未填识别 Key 时）三个按钮；处理中只显示呼吸波形图标 + 细进度条 + 百分比（阶段写在 tooltip）。
  - 播放页：右上角 4 个圆形图标（悬浮窗 / 锁定（仅悬浮窗开启时出现） / 铅笔 / 下载）；悬浮窗开启后按钮变黑并带小红点，锁定后锁图标同样变黑；导出菜单只列 `.lrc` / `.srt` / `.txt`；元信息条只剩来源图标（数据库 = LRCLIB / 麦克风 = ASR / 文件 = 导入 / 铅笔 = 手动）+ 红点（含译文）+ 地球（补全译文）/ 刷新（重新识别）/ 垃圾桶（删除缓存）三个小图标；偏移为 − / 数字 / ＋。
  - 编辑抽屉：标题「编辑」+ 行数；底部 ＋ / × / ✓ 三个圆形图标；行内垃圾桶；原文/译文占位符；保存后 red dot（双语）在侧栏与元信息条同步亮起。
  - 设置页（图标化后逐项实测）：服务商切换（翻译 DeepSeek → 智谱 GLM，模型默认值跟随）；目标语言 简体中文 → English → 简体中文；LRCLIB 与自动翻译两个开关来回切换并持久化；保存测试 Key 后显示 `••••••1234` → 点 ⚡ 测试连接真实请求 ElevenLabs 返回 401 并显示错误详情 → 🗑 删除后 `hasKey:false`；点滑杆图标展开 Base URL 写入 `https://example.test/v1` 并清空；悬浮外观字号 L / 仅原文 / 不透明度 80% 生效后还原为 M / 双语 / 92%。
  - 正式安装版：`http://tauri.localhost/` 空库 → 导入 2 个 WAV → 麦克风按钮真实命中 LRCLIB 92 行 → 编辑抽屉保存 4 行译文 → asset 协议播放到 18.4s 双语高亮 → 悬浮窗双语显示且悬停出现 4 个圆形图标控件 → 主窗锁定 / 解锁 / 关闭恢复 → 设置 4 区块 20 个 chip / 2 个 Key 输入 / 2 个开关 / 滑杆均正常渲染。测试结束后已清空应用数据，`cmdkey /list` 无残留凭据。
- **未实测**：付费识别/翻译接口的「成功」路径（需要你自己的有效 Key）。代码按各厂商公开接口实现，配好 Key 后可在设置页用「测试连接」先验证连通，再对一首短歌试跑。
- **打包环境注意**：`npx tauri build` 首次打包会从 GitHub 下载 NSIS 与 `nsis_tauri_utils`。若 GitHub 直连超时，可先用镜像（如 `https://gh-proxy.com/https://github.com/...`）下载 `nsis-3.13.zip` 解压到 `%LOCALAPPDATA%\tauri\nsis-3.13\`、`nsis_tauri_utils.zip` 解压到同一目录的 `Plugins\` 下，再重新执行 `npx tauri build`。
- OpenAI 兼容识别接口单文件可能受 25MB 限制（超出会返回 413 并提示换服务商）。
- 悬浮窗位置按物理像素保存；更换显示器缩放比例后可能需要重拖一次。
- 首次打开 Windows 安装包未签名时系统可能提示「未知发布者」，属正常现象。

---

## 构建备忘

- Rust 工具链：`stable-x86_64-pc-windows-msvc`（1.100.1），cargo 在 `D:\Rust\cargo\bin`。
- Cargo 依赖：tauri 2（features: `protocol-asset`）、tauri-plugin-dialog 2、serde、serde_json、sha1、lofty 0.22、reqwest 0.12（json/multipart/rustls-tls）、keyring 3（windows-native）、base64。
- 调试模式 `cargo build` 产物加载 `devUrl`（`http://127.0.0.1:1420`），需 Vite 正在运行；正式包 `npx tauri build` 内嵌 `dist/` 静态资源。
- **维护注意**：`overlay_open` 等会创建 WebView 窗口的 Tauri 命令必须保持 `async fn`。同步命令跑在主线程上，Windows 下创建第二个 WebView2 会卡死消息循环（表现为悬浮窗停在 `about:blank`、主窗 IPC 无响应）。