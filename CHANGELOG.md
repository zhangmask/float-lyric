# 更新日志 / Changelog

浮词 FloatLyric 的版本记录。已发布版本见 [GitHub Releases](https://github.com/zhangmask/float-lyric/releases)。最新可下载安装的版本仍是 v0.1.3。

## 未发布 / Unreleased（main 开发版）

- 专辑内页主播放器：当前曲目的封面、歌名与歌手在左侧，双语大字歌词在右侧，底部统一深色播放控制；悬浮字幕、曲目、编辑、导出和设置仍可使用。
- 只读本机静态 JPEG / PNG 内嵌封面；以明确标示的原创默认封套处理缺失、损坏、超限或不支持的图像。静态封面预览及受限强调色仅缓存于内存。
- 对 MP3、FLAC、M4A、WAV、AIFF、Ogg Vorbis、Opus（含 `.ogg` 容器）合成标签进行原生封面回归；不宣称所有音频格式或标签变体均支持封面。
- 编辑 SRT 的文字或译文时保留毫秒级起止时间和原有间隙；移动 SRT 起点时保留有效时长并避免与下一条重叠。SRT 播放在空白间隙及末尾结束后不再高亮旧句，悬浮字幕同步；LRC 的按起点跟随规则保持不变。
- 区分本地字幕不存在、正在读取与读取出错；仅真正缺失时提供识别入口。修复切歌迟到删除回调、读取与偏移保存竞态，取消按钮聚焦时 Enter 不再确认删除。
- 主窗口默认 1080×720、最小 640×600；保留键盘操作和减少动效设置。此次只更新开发代码，不发布新版本或安装包。

## [v0.1.3](https://github.com/zhangmask/float-lyric/releases/tag/v0.1.3) — 2026-12-24

**播放器优先布局，上一首 / 下一首上转盘**

- 主界面去掉常驻侧栏歌单：整窗是一块宽歌词屏，曲目列表收进顶栏「曲目」抽屉（316px，点遮罩或按 Esc 收起，选歌自动收起）。
- 底部五键转盘改为对称的 `上一首 · −10s · 播放 · +10s · 下一首`；图标改为符合直觉的上一首 / 下一首符号，±10 秒使用带「10」的圆箭头图标；键盘 ←/→ 仍是 ±10 秒。
- 播放中切歌不打断（上一首 / 下一首、抽屉选歌、播完自动接下一首）；暂停切歌保持暂停；单曲时两端按键置灰。
- 新增曲目抽屉与空库待机状态；右上角设置键常驻。
- 安装包：`FloatLyric_0.1.3_x64-setup.exe`（3,432,477 字节）。

## [v0.1.2](https://github.com/zhangmask/float-lyric/releases/tag/v0.1.2) — 2026-12-24

**多语种实测与语种检测修复**

- 本地识别语种检测改为整曲均匀取 5 个 30 秒窗口投票（忽略低置信窗口），修复长前奏 / 纯器乐前奏被误判为英语等问题；第二批 15 首歌曲自动语种检测全部正确。
- 设置中可手动指定歌曲语言（作为 `language` 字段传给识别接口）。
- 完成 10 种语言、27 首真实歌曲的本地识别准确率实测（英 / 德 / 意 / 西 / 法 / 阿 / 中 / 日 / 韩 / 葡 / 俄），数据见 README 与 [docs/TESTING-LOG.md](./docs/TESTING-LOG.md)。

## [v0.1.1](https://github.com/zhangmask/float-lyric/releases/tag/v0.1.1) — 2026-12-24

**本地识别，无需 Key**

- 识别服务新增「自定义（OpenAI 兼容）」，可接任意 `/audio/transcriptions` 服务；本地服务可留空 API Key，音频不出本机。
- 随仓库附带可选的本地转写测试服务器 [`tools/local-asr-server`](./tools/local-asr-server)（faster-whisper，CPU / NVIDIA GPU 自动检测），音乐场景默认关闭 VAD。
- 完成英语曲目本地识别实测（`small` 与 `large-v3-turbo`，含 VAD 开 / 关对比）。

## [v0.1.0](https://github.com/zhangmask/float-lyric/releases/tag/v0.1.0) — 2026-12-24

**初始版本：桌面双语歌词机**

- Tauri 2 + React 19 + Rust + Vite 桌面应用，Windows 安装包约 3.3 MB。
- 本地媒体库（MP3 / FLAC / WAV / M4A / OGG / AAC / OPUS / WMA / AIFF）、LRCLIB 同步歌词查询、BYOK 云端识别与翻译（ElevenLabs、MAI-Transcribe 2、Gemini、Groq、OpenAI；GLM、Kimi、通义千问、DeepSeek 等）。
- 逐行翻译、缓存 `subs/<哈希>.json` / `.lrc`、导出 LRC / SRT / TXT、字幕编辑抽屉。
- 桌面悬浮字幕窗：置顶、无边框、可拖动、位置记忆，三种背景 / 三种内容 / 四档字号 / 鼠标穿透锁定。
- API Key 存入系统凭据库。