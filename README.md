# 浮词 FloatLyric · Windows 本地音乐播放器与双语悬浮歌词

**简体中文** · [繁體中文](docs/readme/README.zh-Hant.md) · [English](README.en.md) · [日本語](docs/readme/README.ja.md) · [한국어](docs/readme/README.ko.md) · [Tiếng Việt](docs/readme/README.vi.md) · [ไทย](docs/readme/README.th.md) · [Bahasa Indonesia](docs/readme/README.id.md) · [Bahasa Melayu](docs/readme/README.ms.md) · [Filipino](docs/readme/README.fil.md) · [မြန်မာ](docs/readme/README.my.md) · [ខ្មែរ](docs/readme/README.km.md) · [ລາວ](docs/readme/README.lo.md) · [Deutsch](docs/readme/README.de.md) · [Español](docs/readme/README.es.md) · [Français](docs/readme/README.fr.md) · [Italiano](docs/readme/README.it.md) · [Polski](docs/readme/README.pl.md) · [Português](docs/readme/README.pt.md) · [Русский](docs/readme/README.ru.md) · [हिन्दी](docs/readme/README.hi.md) · [Türkçe](docs/readme/README.tr.md) · [فارسی](docs/readme/README.fa.md) · [العربية](docs/readme/README.ar.md)

[官方网站](https://zhangmask.github.io/float-lyric/zh/) · [听歌指南](https://zhangmask.github.io/float-lyric/zh/guide/) · [下载 Windows 正式版](https://github.com/zhangmask/float-lyric/releases/tag/v0.1.3) · [版本记录](CHANGELOG.md) · [MIT](LICENSE)

听外语歌曲时，不一定需要一套新的音乐服务。**浮词播放你已有的本地录音，把原文和译文按时间显示在播放器或桌面悬浮窗里。** 有 LRC 或 SRT 就导入；需要文字翻译或音频识别时，再选择自己的服务。

![浮词开发版：左侧专辑封套、右侧双语歌词和底部播放控件](website/previews/zh-Hans.webp)

*开发版预览，使用演示曲目与字幕；并非 v0.1.3 安装包界面。*

## 下载什么？哪些是开发中的功能？

| | 已发布：Windows v0.1.3 | 当前源码：尚无新版安装包 |
| --- | --- | --- |
| 获取 | [GitHub Release：Windows 10/11 x64 安装包](https://github.com/zhangmask/float-lyric/releases/tag/v0.1.3) | 从本分支源码构建 |
| 播放与字幕 | 本地播放、桌面悬浮双语字幕、LRC/SRT 导入、编辑及 LRC/SRT/TXT 导出 | 保留上述功能，精简工具栏、专注歌词布局和独立悬浮窗设置 |
| 查找歌词 | 可查询 LRCLIB；未命中后可转入已配置的识别服务 | 查本机缓存及音频旁同名 LRC/SRT；不自动查在线曲库 |
| 云处理 | 开始任务前核对识别和翻译接口 | 发送音频或文本前给出单曲确认；33 个目标选项及自定义语言 |

正式版安装包名为 `FloatLyric_0.1.3_x64-setup.exe`，未签名。请核对仓库所有者和版本；不要因为下载提示而关闭系统安全功能。运行需要 WebView2 Runtime。此项目尚无正式的 macOS、Linux 或移动端安装包。

已用原创样本实测：AudioShake 同步原文、DeepSeek Flash 德语→阿拉伯语云端翻译、本机兼容模型英→中文翻译。云识别、云翻译各使用自己的服务凭据，可能收费；并非免费云服务承诺。

[API 实测与配置说明](docs/API-Verification.md)：单份原创合成音频的 AudioShake 原生适配器识别、时间轴、缓存及 SRT 导出已通过；单独部署的本机英语→中文文本模型、官方 DeepSeek Flash 德语→阿拉伯语云端文本翻译也通过原创样本实测。其他外部云端文本服务未验证成功；语种覆盖、模型质量和价格不可由预设或单次实测推断。

**开发版设置：** 播放位置恢复（保持暂停）、歌词显示、悬浮窗、动效及服务连接分区；离线模式可阻止外部识别与翻译请求。数据与隐私支持本机曲库文件夹导入、字幕导出、脱敏诊断和备份。备份仅含曲库索引、歌词和可移植设置，不含音频或 API Key；恢复保留现有数据，不自动打开备份中的路径。

**开发版多语言：** 界面、歌词译文和网站语言独立设置。开发版界面支持 18 种语言（简/繁中、英、阿拉伯语 RTL、西、葡、德、波、俄、意、法、日、韩、印尼语、越南语、泰语、马来语、菲律宾语）；歌词译文有 33 个标准目标选项及自定义语言，包括阿拉伯语、西班牙语和葡萄牙语的地区变体。网站有独立的 24 种语言、48 个静态页面的源文件；请勿将源码和已上线的网站混为一谈。设置内两处独立语言列表按规范英语名称 A–Z 排序，阿拉伯语地区变体集中在末尾；以原语名称、地区或代表性旗帜、选中状态呈现，并支持本机语言名称和代码搜索。搜索内容不发送给任何服务。切换界面或译文目标不自动改写歌词、上传或收费；译文及方言质量取决于模型。[界面语言](docs/Interface-Languages.md) · [歌词译文目标](docs/Translation-Languages.md)

## 我的第一首歌

1. **先播放。** 导入一份自己有权使用的本地音频。只听歌不需要 API Key。
2. **再选字幕来源。** 有同一录音的 LRC/SRT 就手动导入；只想翻译原文，无需重新识别整首音频。没有可用字幕时，再考虑配置语音识别。
3. **校对并显示字幕。** 在编辑器校对译文或时间，打开桌面悬浮窗。需要在别处使用时，可导出 LRC、SRT 或 TXT。

**例如：德语录音 → 阿拉伯语译文。** 若已持有与该录音匹配的德语同步歌词，在开发版中可沿用它的时间戳，直接选择阿拉伯语作为文本翻译目标，不必先做德语转写或转成英语。目标语支持和准确度取决于所选模型。

## 常见问题

**一定要上传音频吗？** 不必。本地播放、手动导入及读取缓存不需要云识别。使用云识别时，对应服务会收到音频；使用云文本翻译时，服务会收到文本。旧版可向 LRCLIB 查询曲目信息；二者的数据路径见上表。浮词没有为这些任务中转音频的项目后端。

**新版服务连接说明（仅开发候选）。** AudioShake 专用歌曲 alignment 接口可用自己的账号密钥，按分钟向上取整扣减服务商积分；当前只缓存句级同步时间，未内置平台免费额度。旧版升级必须在设置中重新保存 API Key 一次（密钥按实际地址隔离）。本机兼容服务可以不填 Key；必须自行安装运行。兼容识别模型须返回真实时间戳；OpenAI 旧版 `whisper-1` 支持此格式，但官方计划 2027-02-26 停用，纯文本转写模型不适用。

**软件免费，识别也一定免费吗？** 浮词按 MIT 许可免费开源，未附赠云额度。BYOK 表示使用自己的服务凭据，云服务方可能收费。系统凭据库保存密钥。若需要离线运行，可单独部署[兼容的本机转写服务](tools/local-asr-server/README.md)及文本模型；模型和计算资源不随安装包附送。

**字幕跟不上怎么办？** 开头、中段和末尾都慢相同时间时可调整偏移；越听越不齐常是现场版、剪辑版或别的录音时间轴不同。应更换匹配文件或逐行编辑。纯文本没有时间轴，不等于同步歌词。

**能从网上直接下载音乐吗？** 本应用不是音乐商店，也不会附带歌曲。请使用自己有权处理的文件；能够导出不代表获得了公开分发音频、歌词或译文的权利。

## 开发与资料

Windows 构建需要 Node.js 22+、Rust stable 的 MSVC 工具链、Visual Studio C++ 桌面开发工具及 WebView2。克隆所需分支后执行：

```sh
npm ci
npm run tauri dev
# 构建桌面安装包
npm run tauri build
```

[界面说明](docs/Listening-Room.md) · [查找与授权流程](docs/Local-First-Routing.md) · [历史测试记录与限制](docs/TESTING-LOG.md) · [历史完整技术手册](https://github.com/zhangmask/float-lyric/blob/279d743e643cd57a7555528f3952893dfad8139b/README.md) · [多语种静态项目站构建说明](website/README.md)
