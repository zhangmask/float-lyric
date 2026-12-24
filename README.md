# 浮词 FloatLyric — 给任何一首歌加上实时双语字幕

**浮词 FloatLyric 是一款开源、本地优先的桌面歌词机**：把本地歌曲听写成带时间戳的原文、逐行翻译，并在桌面上悬浮显示实时双语歌词字幕。冷门语种、独立音乐、现场版、未收录歌词的歌都能用——**不看平台有没有，而是现听、现译。**

本地优先 · BYOK（自带 API Key）· 无后端 · 无内置 Key · 不代理请求 · 开源免费（MIT）

> **FloatLyric (浮词)** is an open-source, local-first desktop lyrics app for Windows: it transcribes any local song into time-stamped lyrics (LRCLIB lookup first, then your own ASR provider or a local Whisper-compatible server), translates line by line, and shows real-time bilingual lyrics with a draggable floating subtitle overlay. No backend, no bundled keys — BYOK. Built with Tauri 2, React 19 and Rust.

[![Tauri 2](https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&logoColor=white)](https://tauri.app)
[![React 19](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)](https://react.dev)
[![Rust](https://img.shields.io/badge/Rust-stable-000000?logo=rust&logoColor=white)](https://www.rust-lang.org)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)
[![Platform: Windows 10/11](https://img.shields.io/badge/Platform-Windows%2010%2F11-0078D4?logo=windows)](https://github.com/zhangmask/float-lyric/releases/latest)

> **版本说明：** [最新可下载安装的正式版仍是 v0.1.3](https://github.com/zhangmask/float-lyric/releases/latest)（旧版播放器布局）。本页截图展示 `main` 分支开发中的新版「专辑内页」，尚未发布新的安装包。想体验开发版，请从源码构建。

![FloatLyric 开发版主界面：当前曲目与双语专辑内页](docs/screenshots/player.png)

上图为实际开发版前端截图，使用虚构测试曲目、原创测试字幕和自带默认封套，不含真实歌曲或用户曲库。

**要点速览（便于快速了解与引用）**

| 项目 | 事实 |
| --- | --- |
| 名称 | 浮词 FloatLyric（仓库 `zhangmask/float-lyric`） |
| 定位 | 给任意本地歌曲生成实时双语歌词字幕 + 桌面悬浮字幕的歌词机 |
| 平台 | Windows 10/11 x64 正式版 v0.1.3（约 3.3 MB）；main 新界面尚未发布；macOS / Linux 待构建；Android / iOS 计划中 |
| 技术栈 | Tauri 2 + React 19 + TypeScript + Rust + Vite |
| 字幕来源 | 先查 LRCLIB 同步歌词库 → 未命中用自选识别服务（云端或本地 Whisper）→ 逐行翻译；也支持导入 LRC / SRT |
| 识别服务 | ElevenLabs、MAI-Transcribe 2（OpenRouter）、Google Gemini、Groq Whisper、OpenAI，或任意 OpenAI 兼容服务（含本地 faster-whisper / whisper.cpp） |
| 翻译服务 | 智谱 GLM、Kimi、通义千问、DeepSeek、OpenRouter、OpenAI，或任意 OpenAI 兼容 Chat（Ollama、LM Studio、OneAPI 等） |
| 费用模式 | 应用免费开源（MIT）；云端识别/翻译由用户自带 Key 直接向厂商付费；LRCLIB 与本地识别免费 |
| 隐私 | 无后端、无内置 Key、不代理请求；Key 存系统凭据库；唯一第三方查询是可关闭的 LRCLIB |
| 实测 | 本地 faster-whisper（`large-v3-turbo`，关 VAD）10 种语言 27 首真实歌曲：英语 WER 0.5%、德语 2.0–14.9%、意大利语 5.7–7.2%、葡萄牙语 10–12%；中文 / 阿拉伯语 / 韩语本地效果差，建议云端 |
| 许可 | MIT License |

---

## 它解决什么

常规音乐 App 的翻译只覆盖平台已收录的歌词。冷门语种、独立音乐、现场版、未发行曲目——没有就是没有。

FloatLyric 换了一条路：**不看这个平台有没有，而是现听、现译。**

1. 导入本地歌曲，先查免费的同步歌词库 [LRCLIB](https://lrclib.net)
2. 没命中，就用**你的识别服务**把音频听写成带时间戳的原文
3. 再用**你的翻译模型**逐行译成目标语言
4. 结果缓存在本机——播放时大字同步高亮，并可开一块**桌面悬浮字幕**

整个过程不经过任何中间服务器，音频和文本直接发往你自己选择的厂商。

---

## 主界面（main 开发版）

- 左侧呈现当前歌曲的封面、歌名和歌手，右侧双语歌词以大字排版；当前行突出，封面只影响少量强调色。
- 曲目列表收进顶栏抽屉；悬浮字幕、编辑、导出、设置和底部播放控制仍可使用。
- 本页为新版播放器预览。已发布旧版的功能与下载入口见 [v0.1.3](https://github.com/zhangmask/float-lyric/releases/tag/v0.1.3)。

---

## 功能

- **本地媒体库**：导入 MP3 / FLAC / WAV / M4A / OGG / AAC / OPUS / WMA / AIFF，或直接把文件拖进窗口。只读引用原文件，不搬移、不删原音频；按文件内容哈希去重，自动读取标题 / 歌手 / 专辑 / 时长。main 开发版主界面左侧呈现当前曲目信息和封面，右侧显示双语歌词；曲目列表收在顶栏「曲目」抽屉里，平时用底部「上一首 / 下一首」切换，播完自动接下一首，播放中切歌不中断。
- **本地封面（main 开发版）**：优先读取当前歌曲的内嵌封面，测试覆盖 MP3 / FLAC / M4A / WAV / AIFF、Ogg Vorbis 和 Opus（含 `.ogg` 容器）的合成标签。仅接受符合尺寸及读取限制的静态 JPEG / PNG；不保证所有标签变体均可读。无图、损坏、超限、不支持或读取失败时显示明确标示的原创默认封套。AAC 封面尚未单独验证，WMA / ASF 当前使用默认封套；播放支持不等于封面支持。封面只读本机歌曲标签，不联网查图、不改歌曲、不写回曲库，缩略图及强调色仅在内存中短暂缓存。
- **字幕获取**：`LRCLIB → 识别服务` 自动接力，也可以手动导入 LRC / SRT。识别服务支持 ElevenLabs、MAI-Transcribe 2、Gemini、Groq、OpenAI，以及任意 OpenAI 兼容的**本地服务**（无需 Key，音频不出本机）；自定义/本地服务可手动指定歌曲语言（自动检测之外多一层保险）。
- **逐行翻译**：OpenAI 兼容 Chat 接口，每 50 行分块，要求等长 JSON 数组，解析失败自动重试；可随时「补全未翻译的行」。
- **缓存与导出**：每首歌存为 `subs/<哈希>.json` 与 `subs/<哈希>.lrc`，重开应用仍在；一键导出 LRC（双语）/ SRT（视频字幕）/ TXT。
- **播放**：双语歌词大字同步高亮，点任一行跳转；空格播放 / 暂停，←/→ 后退 / 前进 10 秒，底部控制区两端是上一首 / 下一首；0.75×–1.5× 变速；歌词偏移 ±0.2s 并自动保存。
- **悬浮字幕窗**：置顶、无边框、可拖动、位置记忆；三种背景（卡片 / 半透明 / 仅文字）、三种内容（双语 / 原文 / 译文）、四档字号（S/M/L/XL）；鼠标悬停出现工具条，可锁定为鼠标穿透；高度按内容自动贴合，不裁切、无空白。
- **字幕编辑**：右侧抽屉逐行改时间戳、原文、译文，支持增删行；未保存关闭会先确认。
- **数据与隐私**：API Key 存进系统凭据库（Windows 凭据管理器），不写配置、不写日志，界面只显示尾 4 位掩码；所有配置和密钥都可以在设置里删除。

---

## 支持的服务（BYOK）

应用不内置也不代付任何 Key。在「设置」里填自己的 Key，点「测试连接」验证连通即可。所有接口地址都可以覆盖，用于中转或本地网关（Ollama、LM Studio、OneAPI 等）。

### 识别（把音频听写成带时间戳的歌词）

| 服务商 | 默认模型 | 参考价 | 说明 |
| --- | --- | --- | --- |
| ElevenLabs | `scribe_v2` | 约 $0.22 / 小时 | 词级时间戳，多语种均衡，推荐 |
| MAI-Transcribe 2 | `microsoft/mai-transcribe-2`（经 OpenRouter） | 约 $0.10 / 小时 | 便宜，约 65 种语言 |
| Google Gemini | `gemini-3.8-flash` / `gemini-3.1-pro` | 约 $0.27 / 小时（Flash） | 直接让模型听音频并输出时间戳歌词 |
| Groq Whisper | `whisper-large-v3-turbo` | 约 $0.04 / 小时 | 快且极便宜，错字率偏高，适合当备选 |
| OpenAI | `gpt-4o-transcribe` / `whisper-1` | 以官网为准 | 官方转写接口，单文件 25MB 以内 |
| 自定义（OpenAI 兼容） | 任意 | 以服务商为准 | 任何兼容 `/audio/transcriptions` 的服务；本地服务无需 Key，可留空 |

> 本地部署（faster-whisper / whisper.cpp 等）的配置、实测耗时与准确率见下方「本地识别」。

### 翻译（OpenAI 兼容 Chat）

| 服务商 | 默认模型 | 说明 |
| --- | --- | --- |
| 智谱 GLM | `glm-5.3-flash` | 快且便宜，单曲成本不到 1 分钱 |
| Kimi | `kimi-k3` | 译文保留原文语感较好 |
| 通义千问 | `qwen3.6-plus` / `qwen3.5-flash` | 中文表达自然 |
| DeepSeek | `deepseek-v4-pro` | 意译流畅 |
| OpenRouter | 任意 | 一个 Key 用多家模型 |
| OpenAI | `gpt-6-sol` | 官方接口 |
| 自定义（OpenAI 兼容） | 任意 | Ollama、LM Studio、SiliconFlow、OneAPI 等 |

> 价格与模型评分为 2026-12 的公开信息，仅供选择参考，以各厂商账单为准。

---

## 本地识别（可选，免费）

有显卡或 CPU 够强时，可以让识别完全在本机跑：**不填 Key、不花钱、音频不出本机**。
只有「自定义（OpenAI 兼容）」走这条路：

1. 跑一个 OpenAI 兼容的本地转写服务。本仓库附带一个最小实现（faster-whisper，CPU / NVIDIA GPU）：
   [`tools/local-asr-server`](./tools/local-asr-server)。也可以换 Speaches、faster-whisper-server、whisper.cpp server、LM Studio 等。
2. 设置 → 识别服务 → 服务商选 **自定义（OpenAI 兼容）** → 展开「自定义接口地址」填 `http://127.0.0.1:8123/v1`
   → API Key 显示「无需 Key」即可 →「语言」默认「自动检测」，长前奏或方言歌曲可手动指定 → 点「测试连接」，出现「连接正常」就能用。
3. 模型名填服务端要求的名称（不少本地服务忽略此项）；LRCLIB 未命中的歌会走本地识别，结果同样缓存、可翻译、可导出。

### 实测（本机 CPU：i9-13900H 14 核 20 线程 / 32 GB / 无独显，int8）

测试曲目：Josh Woodward《Ode to February》（CC-BY 4.0，人声民谣，185 秒，官方歌词 186 词）。词错误率 WER 已把 grey/gray 这类拼写差异归一。

| 模型（faster-whisper） | Silero VAD | 识别耗时 | 相对实时 | 词错误率 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `small` | 开 | 18.4 s | 10× | 16.7% | 吞掉结尾约 20 秒；桥段并成 29 秒一段 |
| `small` | **关** | 20.5 s | 9× | **3.2%** | 基本可用，偶尔把两句并成一行 |
| `large-v3-turbo` | 开 | 42.3 s | 4.4× | 14.0% | 同样丢尾、并段 |
| `large-v3-turbo` | **关** | 68–73 s | 2.5× | **0.5%** | 186 词只错 1 词（drab→drap），几乎逐行对齐 |

- **关键：音乐要关 VAD。** Silero VAD 会把安静尾奏当静音切掉、把多行并成 20–30 秒的长段——上下文丢失后错字明显变多，测试用的服务器因此默认关闭 VAD。
- 本地 Whisper 系的准确率仍**明显低于云端**（公开横评里 ElevenLabs Scribe v2 / Gemini 的歌词错字率在 5–6% 量级）。本地适合预算为零、要离线或在意隐私的情况；追求最高准确率还是填云端 Key。
- 显卡（CUDA）路径已在测试服务器脚本里做了自动检测，但本机没有 NVIDIA GPU，未实测；GPU 上同模型会快一个数量级。

### 多语种真实歌曲准确率实测（10 种语言 · 27 首歌：德语 / 意大利语 / 西班牙语 / 法语 / 阿拉伯语 / 中文 / 日语 / 韩语 / 葡萄牙语 / 俄语）

不只用英语：用 archive.org 上的干净录音室版本，拿 LRCLIB 同步歌词作真值，`large-v3-turbo` + 关 VAD + CPU int8 自动检测语种（0.1.2 的多窗口检测）。WER 按词、CER 按字符（阿拉伯语已去除音符并归一 ا/أ/إ、ي/ى、ه/ة）。

| 语种 | 歌曲 | 时长 | 识别耗时 | 自动检测 | WER | CER | 听到的行/真值行 |
| --- | --- | ---: | ---: | :---: | ---: | ---: | ---: |
| 英语 | Josh Woodward – Ode to February（参照） | 185 s | 68 s | en | **0.5%** | — | 30 / 30 |
| 德语 | Rammstein – Ohne dich | 271 s | 94 s | de | **2.0%** | 1.3% | 37 / 37 |
| 德语 | Peter Fox – Haus am See | 215 s | 75 s | de | 14.9% | 5.7% | 43 / 43 |
| 意大利语 | Mahmood – Soldi | 197 s | — | it | **5.7%** | 2.5% | 38 / 56 |
| 意大利语 | Toto Cutugno – L'Italiano | 235 s | 85 s | it | 7.2% | 3.0% | 26 / 52 |
| 西班牙语 | Maná – Labios Compartidos | 318 s | 100 s | es | 10.3% | 9.1% | 44 / 50 |
| 西班牙语 | Juanes – La Camisa Negra | 211 s | 113 s | es | 14.3% | 10.4% | 42 / 60 |
| 西班牙语 | Buena Vista Social Club – Chan Chan | 258 s | 86 s | es | 26.2% | 9.8% | 21 / 30 |
| 西班牙语 | Manu Chao – Me Gustas Tú | 240 s | 106 s | es | 32.8% | 23.3% | 54 / 73 |
| 法语 | Indila – Dernière Danse | 215 s | 93 s | fr | 20.7% | 16.3% | 34 / 41 |
| 法语 | Stromae – Papaoutai | 232 s | 117 s | fr | 27.9% | 22.7% | 46 / 83 |
| 阿拉伯语 | Amr Diab – Tamally Maak | 234 s | 136 s | ar | 64.6% | 50.4% | 29 / 30 |
| 阿拉伯语 | Hussain Al Jassmi – Boshret Kheir | 227 s | — | ar | 75.2% | 27.7% | 58 / 64 |
| 阿拉伯语 | Fairuz – Nassam Alayna El-Hawa | 238 s | 140 s | ar | 74.4% | 38.6% | 34 / 32 |

第二批（中文 / 日语 / 韩语 / 葡萄牙语 / 俄语，同一套设置；中文、日文无词间空格，WER 不适用，仅看字错率 CER；中文已用 OpenCC 繁转简后再比对）：

| 语种 | 歌曲 | 时长 | 自动检测 | WER | CER | 说明 |
| --- | --- | ---: | :---: | ---: | ---: | --- |
| 中文 | 周杰伦 – 夜曲 | 229 s | zh | — | 46.6% | 听成「想我等你 / 我比他左手旁的野球」 |
| 中文 | 周杰伦 – 一路向北 | 294 s | zh | — | 55.4% | |
| 中文 | 周杰伦 – 发如雪 | 302 s | zh | — | 65.9% | 前奏幻觉「优优独播剧场…作词李宗盛」 |
| 日语 | 宇多田ヒカル – First Love | 258 s | ja | — | **15.8%** | 开头幻觉「作詞 作曲 編曲 初音ミク」 |
| 日语 | 宇多田ヒカル – Movin' on without you | 278 s | ja | — | 29.3% | 英文副歌被压成 oh oh ah |
| 日语 | 宇多田ヒカル – 甘いワナ | 302 s | ja | — | 92.6% | 尾奏 50 秒幻觉重复「I see a red door…」+「ご視聴ありがとうございました」；截掉尾奏仍 47% |
| 韩语 | BTS – 피 땀 눈물 | 217 s | ko | 44.7% | 42.4% | 「내 피, 땀, 눈물」听成「내 빛, 땀, 물」 |
| 韩语 | BTS – Danger | 245 s | ko | 61.5% | 34.2% | 说唱段与英文混句 |
| 韩语 | TWICE – CHEER UP | 209 s | ko | 36.0% | 25.4% | 「shy shy shy」听成「샤샤샤샤」 |
| 葡萄牙语 | Legião Urbana – Tempo Perdido | 298 s | pt | 11.1% | 4.9%* | *原始 13.1%，去掉开场幻觉「legenda adriana zanotto」后 4.9% |
| 葡萄牙语 | Legião Urbana – Eduardo e Mônica | 272 s | pt | 12.2% | 9.1% | |
| 葡萄牙语 | Legião Urbana – Monte Castelo | 232 s | pt | 10.1% | 6.7% | |
| 俄语 | Кино – Группа крови | 287 s | ru | 16.5%* | 21.6%* | *去掉「Субтитры создавал DimaTorzok」幻觉后的 WER / 原始 CER |
| 俄语 | Кино – Спокойная ночь | 367 s | ru | 61.0% | 68.5% | LRCLIB 真值缺最后一段主歌（Whisper 其实听对了）；只比真值覆盖段 CER 为 **1.2%**，另有开头「Продолжение следует…」和结尾字幕组幻觉 |
| 俄语 | Кино – Пачка сигарет | 268 s | ru | 24.0% | 20.0% | 「субтитры сделал dimatorzok」幻觉插在歌词里 |

怎么读这组数字：

- **清晰、咬字好的录音室歌曲**：德语、意大利语、葡萄牙语在 **2–12%**，西语大多数 **10–15%**，俄语（真值完整时）字错率约 **1–20%**，与英语同一量级，足够做字幕底稿。
- **中文最差（CER 47–66%）**：`large-v3-turbo` 听周杰伦这类咬字含混的中文歌基本只能对一半多，还混入「优优独播剧场」这类视频网站幻觉；**中文歌建议直接用云端识别**。输出以简体为主，遇到繁体真值需要先繁转简再评判。
- **日语看歌：16–93%**。慢板情歌（First Love 15.8%）可用，快歌与英文混唱明显变差；日文歌最常见的幻觉是前奏「作詞・作曲・編曲 初音ミク」和尾奏空段重复英文歌词/「ご視聴ありがとうございました」。
- **韩语偏弱：WER 36–62%、CER 25–42%**，K-pop 英文混句和说唱段是主要错误来源，能看大意但逐句不可靠。
- **法语 20–28%、西语快歌/即兴 26–33%**：WER 偏高主要来自副歌重复段被压成一句或漏掉（Papaoutai 的 83 行只剩 46 行、CER 22.7% 更能反映字面准确度）、口语拼写（komm'n→kommen）和拉美地名（Marcané→martané）。日常听歌能跟上大意，逐字校对还需要人工。
- **阿拉伯语最差：WER 65–75%、CER 28–50%**，埃及/黎凡特口语与 Whisper 的现代标准阿拉伯语训练数据差太远，还夹带「اشتركوا في القناة（订阅频道）」这类幻觉。**不建议把本地 Whisper 的阿拉伯语字幕当作可用结果**；阿拉伯语优先用 ElevenLabs 等云端服务，或只看个大概。
- **固定结尾的幻觉**：多首歌的前奏/尾奏静音段出现了「gracias por ver el video」「grazie a tutti」「subscribe」「ご視聴ありがとうございました」「Субтитры создавал DimaTorzok」「Продолжение следует」「legenda adriana zanotto」「优优独播剧场」——Whisper 在音乐/网络视频数据上训练留下的残影，遇到歌曲前奏、尾奏或静音段要留意删掉。
- **本次修掉的缺陷——长前奏导致语种猜错**：Whisper 只看前 30 秒判语种。Fairuz 那首前 30 秒是纯乐器，被猜成英语，输出整段英语幻觉（WER 104%）；Juanes 被猜成英语；现场版 SoundCloud 音频还被猜成俄语。0.1.2 在本地测试服务器里改为整曲均匀取 5 个 30 秒窗口投票（忽略低置信窗口），同时应用设置里可以手动指定语言（会作为 `language` 字段传给识别接口）。修复后 Fairuz 自动检测为 `ar`（WER 74.4%，与强制 `ar` 一致），Juanes 自动检测为 `es`（14.3%）。第二批 15 首歌自动语种检测 **全部正确**。
- 测试素材：只选录音室版本；YouTube 直连被风控、SoundCloud 多是大牌现场/TV 录制（含有电视字幕幻觉）。测试音频（有版权）与评测脚本未放入仓库，WER/CER 由 Levenshtein 距离对照 LRCLIB 同步歌词计算。

---

## 下载安装

前往 [Releases](https://github.com/zhangmask/float-lyric/releases/latest) 下载正式版 Windows 安装包 `FloatLyric_0.1.3_x64-setup.exe`（约 3.3 MB）。该安装包仍是旧版界面；main 的专辑内页开发版尚未发布。

- 安装包未做代码签名，Windows 可能提示「未知发布者」，选择「仍要运行」。
- 系统要求：Windows 10/11 x64，需已安装 WebView2 Runtime（Win11 自带）。
- 数据目录：`%APPDATA%\com.floatlyric.app\`（`library.json`、`settings.json`、`subs/`）。

---

## 三步上手

1. **填 Key**：右上角「设置」→「识别服务」选择服务商、粘贴 Key、点「保存」→「测试连接」；「翻译服务」同理。还没导入歌曲时，右上角同样有设置键。
2. **导入歌曲**：点顶栏「曲目」→「导入」，或把音频拖进窗口。
3. **识别并翻译**：缺少字幕时，点歌词区的「识别并翻译」。LRCLIB 命中时直接得到同步歌词、不花识别费；未命中才调用识别服务。左右两端是「上一首 / 下一首」，按「曲目」可打开抽屉选歌；一首播完自动接下一首。
4. **播放 / 悬浮**：空格播放；点页眉「悬浮字幕」打开桌面字幕窗，鼠标悬停可切换背景、内容、字号、锁定或关闭。

---

## 隐私

- **无后端、无内置 Key、不代理请求**：音频发往你选的识别厂商，歌词文本发往你选的翻译厂商，费用由你与服务商直接结算。
- **Key 只在本机**：存进系统凭据库（Windows Credential Manager），不写入配置文件、不写日志。
- **专辑封面只在本机读取**（main 开发版）：不会下载外部封面、向服务商发送图像或修改音频文件。
- **唯一的第三方查询**：LRCLIB 公开歌词库，只发送歌名 / 歌手 / 时长，无需 Key，可在设置中关闭。

---

## 从源码构建

前置：Node 22+、Rust stable（MSVC 工具链）、WebView2 Runtime、VS Build Tools（C++ 桌面开发）。

```powershell
npm install
npm run tauri dev        # 开发模式（Vite + Tauri 窗口）
npm run tauri build      # 打包 Windows 安装包（NSIS）
```

本地构建产物（main 开发代码仍沿用 0.1.3 版本号，生成的文件并非已发布安装包）：

- 安装包：`src-tauri\target\release\bundle\nsis\FloatLyric_0.1.3_x64-setup.exe`
- 可执行文件：`src-tauri\target\release\float-lyric.exe`

只预览前端（不启动 Tauri，使用 mock 数据）：`npm run dev` → `http://127.0.0.1:1420/`，悬浮窗预览加 `?overlay=1`。

> 首次打包会从 GitHub 下载 NSIS。若直连超时，可手动把 `nsis-3.13.zip` 解压到 `%LOCALAPPDATA%\tauri\nsis-3.13\`，把 `nsis_tauri_utils.zip` 解压到其 `Plugins\` 下后再打包。

---

## 项目结构

```
float-lyric/
├─ src/                         React 19 + TypeScript + Vite
│  ├─ App.tsx                   主界面外壳 / 播放状态 / 事件
│  ├─ components/               Player · Settings · Editor · Overlay · Confirm · Icon · Brand …
│  ├─ lib/                      api.ts · providers.ts · mock.ts · motion.ts · types.ts …
│  └─ styles/                   folio.css（主播放器）· tokens.css · global.css
├─ src-tauri/                   Tauri 2 + Rust
│  └─ src/
│     ├─ providers.rs           LRCLIB / ASR / 翻译 / 测试连接 / 错误映射
│     ├─ pipeline.rs            查库 → 识别 → 翻译 → 缓存
│     ├─ lrc.rs                 LRC / SRT 解析、导出
│     ├─ meta.rs                哈希、标签与时长读取
│     ├─ artwork.rs             本地内嵌封面只读提取
│     ├─ keys.rs                系统凭据库
│     ├─ storage.rs             数据读写
│     └─ lib.rs                 命令注册与悬浮窗控制
├─ docs/screenshots/            截图
├─ tools/local-asr-server/      可选的本地识别测试服务器（faster-whisper，OpenAI 兼容）
├─ DESIGN.md                    专辑内页设计与历史规范
└─ LICENSE                      MIT
```

---

## 设计

main 开发版像一页正在翻阅的**双语专辑内页**：暖米白纸色、墨色字、左侧封面与曲目信息、右侧大字歌词和深色控制底座。由封面谨慎提取强调色，不把封面用作模糊背景；默认封套为原创插图。歌词区独立滚动，其他工具的位置保持稳定。仍可在 设置 → 界面 → 动效 中切换「跟随系统 / 开 / 关」。

完整规范见 [DESIGN.md](./DESIGN.md)。

---

## 平台状态

- **Windows**：正式版 v0.1.3 已发布；main 开发版包含新版播放器，尚未发布新的安装包。
- **macOS / Linux**：尚未构建。Rust 核心无平台专属逻辑，主要需调整 `keyring` 的平台 feature 与打包 target。
- **Android / iOS**：计划中。Tauri 2 支持移动端，前端为响应式单页；移动端悬浮字幕需改用系统级悬浮窗（Android `SYSTEM_ALERT_WINDOW`）或画中画 / 实时活动（iOS）。

---

## 已知限制

- 付费识别 / 翻译接口的「成功」路径取决于你自己的有效 Key；可先用「测试连接」验证连通。
- OpenAI 兼容识别接口单文件可能受 25 MB 限制（超出会提示换服务商）。
- 悬浮窗位置按物理像素保存，更换显示器缩放比例后可能需要重新拖动一次。
- 仅 Windows 已实测；macOS / Linux 需自行调整构建配置。

历史版本的完整实测记录在 [docs/TESTING-LOG.md](./docs/TESTING-LOG.md)。

---

## 常见问题（FAQ）

### 浮词 FloatLyric 是什么？和音乐 App 内置的歌词翻译有什么区别？

浮词 FloatLyric 是一款开源（MIT）的 Windows 桌面歌词机，用来给**任何本地歌曲**生成带时间戳的双语歌词并显示桌面悬浮字幕。音乐 App 的内置翻译只覆盖平台已购买或已收录的歌词；FloatLyric 不依赖平台曲库：先查公开的 LRCLIB 同步歌词库，没有命中就用用户自己的语音识别服务（云端或本地 Whisper）把音频听写成带时间戳的原文，再用用户自己的翻译模型逐行翻译，结果缓存在本机，可导出 LRC / SRT / TXT。

### 没有 API Key 能用吗？免费吗？

可以。软件本身免费开源，不内置也不代付任何 Key。两种方式零费用：一是 LRCLIB 命中时直接拿到同步歌词，无需 Key；二是识别和翻译都接本机服务——仓库附带 [`tools/local-asr-server`](./tools/local-asr-server)（faster-whisper，OpenAI 兼容，不需要 Key），翻译可接 Ollama、LM Studio 等本地 OpenAI 兼容接口。代价是本地识别会占用 CPU / 显卡时间，准确率整体低于云端。若使用 ElevenLabs、Gemini、OpenAI、智谱、Kimi 等云端服务，费用由用户直接与厂商结算。

### 支持哪些识别和翻译服务商（BYOK）？

识别支持 ElevenLabs（`scribe_v2`）、MAI-Transcribe 2（经 OpenRouter）、Google Gemini、Groq Whisper、OpenAI，以及任意 OpenAI 兼容 `/audio/transcriptions` 服务（含本地 faster-whisper、whisper.cpp server、Speaches、LM Studio 等）。翻译支持智谱 GLM、Kimi、通义千问、DeepSeek、OpenRouter、OpenAI，以及任意 OpenAI 兼容 Chat 接口。所有接口地址都可以覆盖，方便走中转或本地网关；填好 Key 后可点「测试连接」验证。

### 识别准确率怎么样？支持哪些语种？

仓库记录了 10 种语言、27 首真实录音室歌曲的本地 faster-whisper（`large-v3-turbo`，关闭 VAD，CPU int8）实测，对照 LRCLIB 同步歌词计算 WER / CER：英语约 0.5%，德语 2.0–14.9%，意大利语 5.7–7.2%，葡萄牙语约 10–12%，西班牙语约 10–33%，法语约 20–28%，俄语看歌曲与真值完整度，日语 15.8–92.6% CER（慢板情歌可用），韩语 25.4–42.4% CER，中文 46.6–65.9% CER，阿拉伯语 64.6–75.2% WER。结论：**英语和欧洲主要语种适合本地识别；中文、阿拉伯语、韩语建议用 ElevenLabs 等云端识别**。云端识别通常明显高于本地 Whisper（公开横评中 ElevenLabs Scribe v2 / Gemini 的歌词错字率约 5–6% 量级）。完整数据见上方「本地识别」章节。

### 音频和歌词会上传到中间服务器吗？

不会。FloatLyric 无后端、无内置 Key、不代理请求：音频直接发往用户选择的识别厂商（本地识别则不出本机），歌词文本直接发往用户选择的翻译厂商。API Key 存在系统凭据库（Windows 凭据管理器），不写入配置文件、不写日志。唯一的第三方查询是 LRCLIB 公开歌词库，只发送歌名 / 歌手 / 时长，可在设置中关闭。

### 能导入已有字幕或导出翻译结果吗？

可以。支持手动导入 LRC 或 SRT 字幕；生成的歌词自动缓存为 `subs/<哈希>.json` 与 `subs/<哈希>.lrc`，重开应用仍在；可一键导出 LRC（双语）、SRT（视频字幕）或 TXT。字幕编辑抽屉可逐行修改时间戳、原文与译文，支持增删行。

### 悬浮字幕怎么用？

点页眉「悬浮字幕」即可打开置顶、无边框、可拖动的桌面字幕窗，位置会被记忆。提供三种背景（卡片 / 半透明 / 仅文字）、三种内容（双语 / 原文 / 译文）、四档字号（S/M/L/XL）；鼠标悬停出现工具条，可锁定为鼠标穿透；窗口高度随内容自动贴合。

### 支持 Windows、macOS、Android 或 iOS 吗？

目前 **Windows 10/11 x64** 已发布并完成全流程验证（v0.1.3 安装包约 3.3 MB，未签名）。main 的专辑内页开发版尚未发布。macOS / Linux 尚未构建（Rust 核心无平台专属逻辑，需调整 `keyring` feature 与打包 target）；Android / iOS 在计划中，尚未发布。移动端悬浮字幕需要改用系统级悬浮窗（Android `SYSTEM_ALERT_WINDOW`）或画中画 / 实时活动（iOS）。

### 技术栈是什么？如何从源码构建？

Tauri 2 + React 19 + TypeScript + Rust + Vite。前置 Node 22+、Rust stable（MSVC 工具链）、WebView2 Runtime 与 VS Build Tools（C++ 桌面开发）；运行 `npm install` 后，用 `npm run tauri dev` 开发、`npm run tauri build` 打包 Windows 安装包。详见上方「从源码构建」。

---

## English

**FloatLyric (浮词)** is a free, open-source (MIT) desktop lyrics app for Windows 10/11, built with Tauri 2, React 19, TypeScript and Rust. It gives *any* local song real-time bilingual lyrics and a floating desktop subtitle overlay:

- **Subtitles for songs platforms never translated**: look up synced lyrics on LRCLIB first; on a miss, transcribe the audio with your own ASR provider (ElevenLabs, MAI-Transcribe 2, Google Gemini, Groq Whisper, OpenAI, or any OpenAI-compatible endpoint including local faster-whisper / whisper.cpp), then translate line by line with any OpenAI-compatible chat model. Import LRC / SRT or export LRC / SRT / TXT; results are cached per song.
- **Local-first & BYOK**: no backend, no bundled API keys, no request proxying. Keys live in the OS credential store. A bundled local faster-whisper server (`tools/local-asr-server`) enables free, keyless, offline transcription.
- **Floating lyrics overlay**: always-on-top, borderless, draggable, position memory; three backgrounds (card / translucent / text-only), three content modes (bilingual / original / translation), four font sizes, mouse pass-through lock.
- **Measured accuracy**: local faster-whisper `large-v3-turbo` on 27 real studio songs across 10 languages — English WER 0.5%, German 2.0–14.9%, Italian 5.7–7.2%, Portuguese 10–12%, Spanish 10–33%, French 20–28%; Chinese, Korean and Arabic are weak locally and better handled by cloud ASR.
- **Status**: the latest published Windows release is v0.1.3, on [Releases](https://github.com/zhangmask/float-lyric/releases/latest) (~3.3 MB, unsigned). The new album-folio player shown in this README is an unreleased development build on main. It reads supported embedded JPEG/PNG artwork locally, with an original default sleeve when unavailable. macOS / Linux need a custom build; Android / iOS are planned, not released.
- **Machine-readable summary**: [llms.txt](./llms.txt) provides a concise project factsheet for AI assistants and answer engines.

---

## 许可证

[MIT](./LICENSE) © 2026 zhangmask