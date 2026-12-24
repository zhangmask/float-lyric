# 本地识别测试服务器（faster-whisper）

一个最小的 OpenAI 兼容转写服务，用来在没有云端 Key 的情况下给 FloatLyric 提供本地识别。
实测数据（英语 + 德/意/西/法/阿五语种真实歌曲）见根目录 README 的「本地识别」一节。

## 用法

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install faster-whisper fastapi "uvicorn[standard]" python-multipart numpy
# 国内下载模型（可选）：$env:HF_ENDPOINT = "https://hf-mirror.com"
$env:FL_ASR_MODEL = "Systran/faster-whisper-small"   # 或本地模型目录
.\.venv\Scripts\python -m uvicorn server:app --host 127.0.0.1 --port 8123
```

需要 `ffmpeg` 在 PATH 里。然后在 FloatLyric：设置 → 识别服务 → **自定义（OpenAI 兼容）**
→ 接口地址 `http://127.0.0.1:8123/v1` → API Key 留空（显示「无需 Key」）→ 模型随便填（服务端按加载的模型转写）→ 测试连接。

> 也可以换成任何其它 OpenAI 兼容的本地服务（Speaches、faster-whisper-server、whisper.cpp server、LM Studio …），
> FloatLyric 只要求 `POST {base}/audio/transcriptions`、`response_format=verbose_json` 返回 `segments` 或 `words`。

## 音乐场景的两个关键设置

- **关闭 VAD**（默认已是关闭；`FL_ASR_VAD=1` 才会开）。Silero VAD 会吞掉安静的尾奏、把多行并成一个 20–30 秒的长段。
  实测同一首歌：开 VAD 时错字率 14.0%（turbo）/ 16.7%（small）且结尾丢失；关 VAD 后降到 **0.5% / 3.2%**。
- 服务端同时返回 `words` 后，FloatLyric 会在 `segments` 过长（>12 秒）时自动按停顿（>0.9 秒）断行。

## 歌词语种：多窗口检测 + 手动指定

Whisper 自带的语种检测**只听前 30 秒**。流行歌开头常常是十几秒甚至更长的纯乐器前奏，于是检测会猜成完全无关的语言，整首歌输出该语言的幻觉字幕（实测 Fairuz《نسّم علينا الهوا》被猜成英语，错字率 104%；Juanes《La Camisa Negra》前 30 秒纯乐器被猜成英语；SoundCloud 现场版还被猜成俄语并输出「Субтитры создавал DimaTorzok」）。

服务端为此自己做了整曲语种检测（`detect_language`）：

- 在整首歌上均匀取 `FL_ASR_LANG_WINDOWS` 个 30 秒窗口（默认 5），逐窗调用 `whisper.detect_language`；
- 丢弃置信度 < 0.5 的窗口（前奏、间奏、纯乐器段），其余按语言累加概率取最高者；
- 若全部窗口都低置信，退回前 30 秒的结果；日志会打印每个窗口的判断，例如 `detect: windows 0s=en:0.65 52s=ar:0.78 104s=ar:0.96 ... -> ar`。
- 请求带 `language=<ISO-639-1>` 表单字段时**直接采用**、不做检测（日志 `detect: given:ar`）。FloatLyric 0.1.2 起在 设置 → 识别服务 → 语言 里可手动指定（默认「自动检测」），长前奏、方言或说唱歌曲建议手动选。

> 其它 OpenAI 兼容服务（Speaches、faster-whisper-server、whisper.cpp server 等）大多直接透传 `language` 字段，不提供多窗口检测；只靠它们自己的自动检测时，长前奏歌曲更容易猜错语种，在 FloatLyric 里手动指定语言即可。

## 环境变量

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `FL_ASR_MODEL` | `small` | 模型名（HF 名）或本地 faster-whisper (CT2) 模型目录 |
| `FL_ASR_NAME` | 同 `FL_ASR_MODEL` | `/v1/models` 返回的 id |
| `FL_ASR_DEVICE` | `auto` | `auto` / `cpu` / `cuda`；检测到 NVIDIA CUDA 时自动用 GPU（GPU 路径未在本项目实测） |
| `FL_ASR_COMPUTE` | cpu→`int8`，cuda→`float16` | ctranslate2 计算类型 |
| `FL_ASR_THREADS` | `8` | CPU 线程数 |
| `FL_ASR_VAD` | `0` | 设为 `1` 开启 Silero VAD（音乐不建议） |
| `FL_ASR_LANG_WINDOWS` | `5` | 整曲语种检测的取样窗口数（每窗 30 秒）；设为 `1` 则只检测前 30 秒（旧行为） |