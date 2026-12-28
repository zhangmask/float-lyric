# Listening Room / 听歌与翻译

打开应用后，直接导入本地音频。不用注册，也不用先配置 API。封面使用音频内嵌图片；没有图片时显示随应用打包的原创封套。播放器、逐行字译、桌面悬浮、编辑和导出依然独立可用。

## 读另一种语言

1. 在歌词区点语言名称，或打开 **设置 → 歌词翻译**。选择 **العربية** 等目标语言，或在“其他语言”中输入名称。
2. 在 **设置 → 服务连接** 连接翻译服务。使用已有 LRC/SRT 不需要识别服务。没有现成歌词时，可以另连识别服务；本地兼容服务可以自设接口地址和模型。
3. 对无字幕的曲目选择“查找歌词”；本机未找到时先确认发送对象、可能费用与音频处理权，再进行识别；对已有原文的曲目选择翻译操作。已有旧译文时，修改目标语言不会立即发出请求或改写字幕。确认重新翻译后才调用服务并替换译文，保留原文和时间轴。
4. 目标语种质量和可用性取决于所选模型。识别与翻译可能产生费用。此版本不含共享密钥、赠额申请或兑付入口。

## 离线界面验收

在项目根目录运行：

    npm ci
    npm run build
    python qa/folio_smoke.py <证据目录> --chromium <Chromium可执行文件>
    python qa/listening_room.py <证据目录> --chromium <Chromium可执行文件>
    python qa/focus_layout.py <证据目录> --chromium <Chromium可执行文件>
    python qa/local_first_consent.py --chromium <Chromium可执行文件>
    node qa/srt_export.test.mjs
    node qa/subtitle_timing.test.cjs

浏览器回归使用虚构文本及本地测试数据，不调用真实语音识别、翻译或歌词服务，不验证其收费、翻译质量或音频播放。桌面原生行为应在 Tauri 宿主验证。测试截图仅含离线测试数据。
