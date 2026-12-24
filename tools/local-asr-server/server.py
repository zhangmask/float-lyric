"""FloatLyric 本地识别服务器 —— 最小 OpenAI 兼容实现（faster-whisper，CPU / NVIDIA GPU）。

给 FloatLyric 的「识别服务 → 自定义（OpenAI 兼容）」用：填 http://127.0.0.1:8123/v1，
API Key 留空即可。只依赖 fastapi / uvicorn / python-multipart / faster-whisper / numpy 与 ffmpeg。

接口：
  GET  /v1/models
  POST /v1/audio/transcriptions   （json / verbose_json / text / srt / vtt；verbose_json 含 segments 与 words）

环境变量：
  FL_ASR_MODEL        模型名或本地目录（默认 small；例：Systran/faster-whisper-small、large-v3-turbo 的 CT2 目录）
  FL_ASR_NAME         /v1/models 返回的模型 id（默认取 FL_ASR_MODEL）
  FL_ASR_DEVICE       auto / cpu / cuda（默认 auto：检测到 CUDA 用 cuda）
  FL_ASR_COMPUTE      int8 / float16 / float32 …（默认：cpu→int8，cuda→float16）
  FL_ASR_THREADS      CPU 线程数（默认 8）
  FL_ASR_VAD          设为 1 才开启 Silero VAD（默认关闭 —— 音乐请关闭，见 README）
  FL_ASR_LANG_WINDOWS 自动检测语言时采样几个 30 秒窗口（默认 5；设为 1 只按开头 30 秒判断，即 Whisper 默认行为）

语言检测：歌曲开头常有 20–40 秒纯乐器前奏，Whisper 默认只看前 30 秒来判断语言，会猜成
无关语言，后面整段输出成另一种语言的幻觉文字（实测 Fairuz、Juanes 遇过）。这里改为在
整首歌上均匀取 5 个 30 秒窗口分别判断，忽略低置信度（<0.5，多半是纯乐器）的窗口后按概率求和。

启动：
  uvicorn server:app --host 127.0.0.1 --port 8123
国内下载模型可先设置：HF_ENDPOINT=https://hf-mirror.com
"""
import os
import subprocess
import tempfile
import time

import numpy as np
from fastapi import FastAPI, File, Form, UploadFile
from fastapi.responses import JSONResponse, PlainTextResponse
from faster_whisper import WhisperModel

MODEL = os.environ.get("FL_ASR_MODEL", "small")
NAME = os.environ.get("FL_ASR_NAME", MODEL)
THREADS = int(os.environ.get("FL_ASR_THREADS", "8"))
VAD = os.environ.get("FL_ASR_VAD", "0") == "1"
LANG_WINDOWS = max(1, int(os.environ.get("FL_ASR_LANG_WINDOWS", "5")))
SR = 16000


def pick_device() -> tuple[str, str]:
    dev = os.environ.get("FL_ASR_DEVICE", "auto")
    if dev == "auto":
        dev = "cpu"
        try:
            import ctranslate2

            if ctranslate2.get_cuda_device_count() > 0:
                dev = "cuda"
        except Exception:
            pass
    comp = os.environ.get("FL_ASR_COMPUTE", "float16" if dev == "cuda" else "int8")
    return dev, comp


DEVICE, COMPUTE = pick_device()
print(f"loading {MODEL} on {DEVICE}/{COMPUTE} ...", flush=True)
t0 = time.time()
whisper = WhisperModel(MODEL, device=DEVICE, compute_type=COMPUTE, cpu_threads=THREADS)
print(f"model loaded in {time.time() - t0:.1f}s, threads={THREADS}, vad={VAD}, lang_windows={LANG_WINDOWS}", flush=True)

app = FastAPI()


@app.get("/v1/models")
def models():
    return {"object": "list", "data": [{"id": NAME, "object": "model", "owned_by": "local"}]}


def fmt_ts(sec: float) -> str:
    h = int(sec // 3600)
    m = int(sec % 3600 // 60)
    s = sec % 60
    return f"{h:02d}:{m:02d}:{s:06.3f}".replace(".", ",")


def decode(path: str) -> np.ndarray:
    """用 ffmpeg 解成 16 kHz 单声道 float32（不依赖 PyAV）。"""
    p = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", "16000", "-f", "f32le", "pipe:1"],
        capture_output=True,
        check=True,
    )
    return np.frombuffer(p.stdout, dtype=np.float32)


def detect_language(audio: np.ndarray) -> tuple[str, str]:
    """整首歌多窗口语言检测。返回 (语言代码, 调试说明)。"""
    dur = len(audio) / SR
    if LANG_WINDOWS <= 1 or dur <= 31.0:
        lang, prob, _ = whisper.detect_language(audio=audio[: 30 * SR])
        return lang, f"first30 {lang}:{prob:.2f}"
    n = LANG_WINDOWS
    offsets = [max(0.0, min(dur - 30.0, (dur - 30.0) * i / (n - 1))) for i in range(n)]
    scores: dict[str, float] = {}
    log = []
    for off in offsets:
        seg = audio[int(off * SR) : int((off + 30.0) * SR)]
        lang, prob, _ = whisper.detect_language(audio=seg)
        log.append(f"{int(off)}s={lang}:{prob:.2f}")
        if prob >= 0.5:  # 低置信度的窗口多半是纯乐器/静音，忽略
            scores[lang] = scores.get(lang, 0.0) + float(prob)
    if not scores:
        lang, prob, _ = whisper.detect_language(audio=audio[: 30 * SR])
        return lang, "fallback " + " ".join(log) + f" -> {lang}:{prob:.2f}"
    lang = max(scores.items(), key=lambda kv: kv[1])[0]
    return lang, "windows " + " ".join(log) + f" -> {lang}"


@app.post("/v1/audio/transcriptions")
async def transcriptions(
    file: UploadFile = File(...),
    model: str = Form("whisper"),
    response_format: str = Form("json"),
    language: str | None = Form(None),
    prompt: str | None = Form(None),
):
    data = await file.read()
    suffix = os.path.splitext(file.filename or "a.wav")[1] or ".wav"
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as f:
        f.write(data)
        tmp = f.name
    try:
        audio = decode(tmp)
    finally:
        os.unlink(tmp)
    duration = len(audio) / SR
    if language:
        lang_code, lang_log = language, f"given:{language}"
    else:
        lang_code, lang_log = detect_language(audio)
    t0 = time.time()
    segments, info = whisper.transcribe(
        audio,
        language=lang_code,
        initial_prompt=prompt or None,
        vad_filter=VAD,
        vad_parameters={"min_silence_duration_ms": 500},
        beam_size=5,
        condition_on_previous_text=False,
        word_timestamps=True,
    )
    segs, words = [], []
    for i, s in enumerate(segments):
        segs.append(
            {
                "id": i,
                "seek": 0,
                "start": round(s.start, 2),
                "end": round(s.end, 2),
                "text": s.text.strip(),
                "tokens": [],
                "temperature": getattr(s, "temperature", 0.0),
                "avg_logprob": getattr(s, "avg_logprob", 0.0),
                "compression_ratio": getattr(s, "compression_ratio", 0.0),
                "no_speech_prob": getattr(s, "no_speech_prob", 0.0),
            }
        )
        for w in getattr(s, "words", None) or []:
            words.append({"word": w.word, "start": round(w.start, 2), "end": round(w.end, 2)})
    elapsed = time.time() - t0
    full = " ".join(x["text"] for x in segs).strip()
    print(
        f"[asr] file={file.filename} dur={duration:.1f}s lang={info.language} segs={len(segs)} "
        f"took={elapsed:.1f}s rt={duration / max(elapsed, 0.01):.1f}x | detect: {lang_log}",
        flush=True,
    )
    if response_format == "text":
        return PlainTextResponse(full)
    if response_format == "srt":
        body = "\n\n".join(
            f"{i + 1}\n{fmt_ts(s['start'])} --> {fmt_ts(s['end'])}\n{s['text']}" for i, s in enumerate(segs)
        )
        return PlainTextResponse(body)
    if response_format == "verbose_json":
        return JSONResponse(
            {
                "task": "transcribe",
                "language": info.language,
                "duration": round(duration, 2),
                "text": full,
                "segments": segs,
                "words": words,
            }
        )
    return JSONResponse({"text": full})