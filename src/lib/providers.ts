export interface ProviderPreset {
  id: string;
  name: string;
  /** short badge shown next to the name, e.g. 推荐 / 最便宜 */
  tag?: string;
  desc: string;
  models: string[];
  defaultModel: string;
  price: string;
  keyHint: string;
  /** fallback base URL shown as placeholder in the advanced field */
  baseUrl: string;
}

export const ASR_PROVIDERS: ProviderPreset[] = [
  {
    id: 'audioshake',
    name: 'AudioShake · 歌词识别',
    desc: '歌曲专用 alignment 接口，生成原文与词、句级时间戳；应用保存句级同步歌词。',
    models: ['alignment'],
    defaultModel: 'alignment',
    price: '1 credit / 分钟，向上取整；以账号余额和服务商为准',
    keyHint: 'AudioShake Dashboard → Settings → API Keys；使用自己的账号密钥，非内置免费额度',
    baseUrl: 'https://api.audioshake.ai',
  },
  {
    id: 'elevenlabs',
    name: 'ElevenLabs',
    tag: '推荐',
    desc: 'Scribe v2，词级时间戳，多语种歌词识别均衡，支持 90+ 语言。',
    models: ['scribe_v2'],
    defaultModel: 'scribe_v2',
    price: '约 $0.22 / 小时音频',
    keyHint: 'ElevenLabs 后台 → Developers → API Keys',
    baseUrl: 'https://api.elevenlabs.io/v1',
  },
  {
    id: 'mai',
    name: 'MAI-Transcribe 2',
    tag: '最便宜',
    desc: '微软模型，经 OpenRouter 调用；约 65 种语言，词级时间戳。',
    models: ['microsoft/mai-transcribe-2'],
    defaultModel: 'microsoft/mai-transcribe-2',
    price: '约 $0.10 / 小时音频',
    keyHint: 'OpenRouter → Keys 页面',
    baseUrl: 'https://openrouter.ai/api/v1',
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    tag: '高准确率',
    desc: '直接让 Gemini 听音频并输出带时间戳的歌词，行级时间戳，多语种表现好。',
    models: ['gemini-3.8-flash', 'gemini-3.1-pro', 'gemini-3.5-flash'],
    defaultModel: 'gemini-3.8-flash',
    price: '约 $0.27 / 小时音频（Flash 档）',
    keyHint: 'Google AI Studio → Get API key',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
  },
  {
    id: 'groq',
    name: 'Groq Whisper',
    desc: 'Whisper large-v3-turbo，速度很快、价格极低；歌词错字率偏高，适合当备选。',
    models: ['whisper-large-v3-turbo', 'whisper-large-v3'],
    defaultModel: 'whisper-large-v3-turbo',
    price: '约 $0.04 / 小时音频',
    keyHint: 'Groq Console → API Keys',
    baseUrl: 'https://api.groq.com/openai/v1',
  },
  {
    id: 'openai',
    name: 'OpenAI',
    desc: 'whisper-1 旧版支持 verbose_json 时间戳；官方计划 2027-02-26 停止此模型。其他无时间戳模型暂不支持。',
    models: ['whisper-1'],
    defaultModel: 'whisper-1',
    price: '以 OpenAI 官网价格为准',
    keyHint: 'OpenAI Platform → API keys',
    baseUrl: 'https://api.openai.com/v1',
  },
  {
    id: 'custom',
    name: '自定义（OpenAI 音频转写兼容）',
    desc: '任何兼容 /audio/transcriptions 的服务：本地 Speaches / faster-whisper-server、whisper.cpp server、vLLM、FunASR，或云端 SiliconFlow、自建网关等。返回词级时间戳时自动按停顿断行。',
    models: ['whisper-large-v3-turbo', 'whisper-large-v3', 'Systran/faster-whisper-large-v3-turbo', 'FunAudioLLM/SenseVoiceSmall'],
    defaultModel: 'whisper-large-v3',
    price: '本地运行免费；云端或自建以服务商价格为准',
    keyHint: '本地或自建服务通常无需 Key，可留空；云端服务按其要求填写',
    baseUrl: '',
  },
];

/** ISO-639-1 language hint for recognition (value, label). '' = auto detect. */
export const ASR_LANGUAGES: [string, string][] = [
  ['', '自动检测'],
  ['zh', '中文'],
  ['en', '英语'],
  ['de', '德语'],
  ['it', '意大利语'],
  ['es', '西班牙语'],
  ['fr', '法语'],
  ['ar', '阿拉伯语'],
  ['ja', '日语'],
  ['ko', '韩语'],
  ['ru', '俄语'],
  ['pt', '葡萄牙语'],
  ['tr', '土耳其语'],
  ['hi', '印地语'],
  ['id', '印尼语'],
  ['nl', '荷兰语'],
  ['pl', '波兰语'],
  ['vi', '越南语'],
  ['th', '泰语'],
];

export const TR_PROVIDERS: ProviderPreset[] = [
  {
    id: 'glm',
    name: '智谱 GLM',
    tag: '推荐',
    desc: 'GLM-5.3-Flash，歌词翻译横评 0.79 分（满分 1），快且便宜。',
    models: ['glm-5.3-flash', 'glm-5.3'],
    defaultModel: 'glm-5.3-flash',
    price: '按量计费，单曲不到 1 分钱',
    keyHint: '智谱开放平台 → API Key',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
  },
  {
    id: 'kimi',
    name: 'Kimi',
    tag: '高分',
    desc: 'Kimi K3，横评 0.80 分，译文保留原文语感较好。',
    models: ['kimi-k3', 'kimi-k2.6'],
    defaultModel: 'kimi-k3',
    price: '按量计费，单曲几分钱',
    keyHint: 'Moonshot 开放平台 → API Key',
    baseUrl: 'https://api.moonshot.cn/v1',
  },
  {
    id: 'qwen',
    name: '通义千问',
    desc: 'Qwen3.6-Plus / Qwen3.5-Flash，横评 0.71 分，中文表达自然。',
    models: ['qwen3.6-plus', 'qwen3.5-flash', 'qwen-plus'],
    defaultModel: 'qwen3.6-plus',
    price: '按量计费，单曲几分钱',
    keyHint: '阿里云百炼 → API Key',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    desc: '官方 DeepSeek Flash / V4 Pro，歌词文本翻译使用非思考模式与有界输出。',
    models: ['deepseek-flash', 'deepseek-v4-pro'],
    defaultModel: 'deepseek-flash',
    price: '按服务商官方价格与账号余额计费',
    keyHint: 'DeepSeek 开放平台 → API keys',
    baseUrl: 'https://api.deepseek.com',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    tag: '最高分',
    desc: '一个 Key 用 GPT-6-Sol（横评最高 0.88 分）等多家模型。',
    models: ['openai/gpt-6-sol', 'google/gemini-3.8-flash', 'z-ai/glm-5.3-flash'],
    defaultModel: 'openai/gpt-6-sol',
    price: '按所选模型计费',
    keyHint: 'OpenRouter → Keys 页面',
    baseUrl: 'https://openrouter.ai/api/v1',
  },
  {
    id: 'openai',
    name: 'OpenAI',
    desc: 'GPT-6-Sol，横评最高 0.88 分。',
    models: ['gpt-6-sol'],
    defaultModel: 'gpt-6-sol',
    price: '按 OpenAI 官网价格为准',
    keyHint: 'OpenAI Platform → API keys',
    baseUrl: 'https://api.openai.com/v1',
  },
  {
    id: 'custom',
    name: '自定义（OpenAI Chat 兼容）',
    desc: '任何兼容 /chat/completions 的服务：本地 Ollama、LM Studio、vLLM，或 SiliconFlow、OneAPI 网关等。',
    models: ['qwen3:8b', 'llama3.3'],
    defaultModel: '',
    price: '本地运行免费；云端或自建以服务商价格为准',
    keyHint: '本地服务无需 Key，可留空；云端服务按其要求填写',
    baseUrl: '',
  },
];

export function findAsr(id: string): ProviderPreset {
  return ASR_PROVIDERS.find((p) => p.id === id) ?? ASR_PROVIDERS[ASR_PROVIDERS.length - 1];
}

export function findTr(id: string): ProviderPreset {
  return TR_PROVIDERS.find((p) => p.id === id) ?? TR_PROVIDERS[TR_PROVIDERS.length - 1];
}