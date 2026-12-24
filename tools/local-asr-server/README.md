# 本地识别测试服务器（faster-whisper）

一个最小的 OpenAI 兼容转写服务，用来在没有云端 Key 的情况下给 FloatLyric 提供本地识别。
实测数据见根目录 README 的「本地识别」一节。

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

## 环境变量

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `FL_ASR_MODEL` | `small` | 模型名（HF 名）或本地 faster-whisper (CT2) 模型目录 |
| `FL_ASR_NAME` | 同 `FL_ASR_MODEL` | `/v1/models` 返回的 id |
| `FL_ASR_DEVICE` | `auto` | `auto` / `cpu` / `cuda`；检测到 NVIDIA CUDA 时自动用 GPU（GPU 路径未在本项目实测） |
| `FL_ASR_COMPUTE` | cpu→`int8`，cuda→`float16` | ctranslate2 计算类型 |
| `FL_ASR_THREADS` | `8` | CPU 线程数 |
| `FL_ASR_VAD` | `0` | 设为 `1` 开启 Silero VAD（音乐不建议） |