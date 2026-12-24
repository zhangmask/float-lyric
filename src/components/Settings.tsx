import { useEffect, useState, type CSSProperties } from 'react';
import type { KeyStatus, OverlaySettings, Settings as SettingsType } from '../lib/types';
import { TARGET_LANGS } from '../lib/types';
import { apiKeyDelete, apiKeySet, apiKeyStatus, testConnection } from '../lib/api';
import { ASR_LANGUAGES, ASR_PROVIDERS, TR_PROVIDERS, findAsr, findTr, type ProviderPreset } from '../lib/providers';
import { Icon } from './Icon';
import { Confirm } from './Confirm';

type Notify = (text: string, kind?: 'info' | 'error') => void;

interface Props {
  settings: SettingsType;
  onChange: (patch: Partial<SettingsType>) => void;
  onUpdateOverlay: (patch: Partial<OverlaySettings>) => void;
  onClose: () => void;
  notify: Notify;
}

function KeyInput({
  keyRef,
  hint,
  notify,
  onStatus,
  optional,
}: {
  keyRef: string;
  hint: string;
  notify: Notify;
  onStatus: (hasKey: boolean) => void;
  /** Custom / local servers usually have no API key: allow leaving it empty. */
  optional?: boolean;
}) {
  const [status, setStatus] = useState<KeyStatus | null>(null);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    let alive = true;
    setStatus(null);
    setEditing(false);
    setValue('');
    apiKeyStatus(keyRef)
      .then((s) => {
        if (alive) {
          setStatus(s);
          onStatus(s.hasKey);
        }
      })
      .catch(() => {
        if (alive) {
          setStatus({ hasKey: false, masked: '' });
          onStatus(false);
        }
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keyRef]);

  const save = async () => {
    const k = value.trim();
    if (!k && !optional) return;
    setBusy(true);
    try {
      const s = k ? await apiKeySet(keyRef, k) : await apiKeyDelete(keyRef);
      setStatus(s);
      onStatus(s.hasKey);
      setEditing(false);
      setValue('');
      notify(k ? 'API Key 已保存' : '已设为无需 Key');
    } catch (e) {
      notify(String(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setConfirmDelete(false);
    try {
      const s = await apiKeyDelete(keyRef);
      setStatus(s);
      onStatus(s.hasKey);
      setEditing(true);
      notify('已删除 API Key');
    } catch (e) {
      notify(String(e), 'error');
    }
  };

  return (
    <div className="field">
      <label className="field-label">API Key</label>
      <div className="field-ctl">
        {status?.hasKey && !editing ? (
          <div className="key-saved">
            <code className="key-mask" title="Key 只保存在系统凭据库，不写入配置文件、不写日志">
              {status.masked}
            </code>
            <span className="spacer" />
            <button className="btn sm" onClick={() => setEditing(true)} title="更换 API Key">
              更换
            </button>
            <button
              className="btn sm danger-outline"
              onClick={() => setConfirmDelete(true)}
              title="删除已保存的 API Key"
            >
              删除
            </button>
          </div>
        ) : optional && !editing ? (
          <div className="key-saved">
            <span className="key-none" title="本地或自建服务通常不需要 Key；直接使用接口地址即可">
              无需 Key
            </span>
            <span className="spacer" />
            <button className="btn sm" onClick={() => setEditing(true)} title="如果服务要求 Key，可在这里填写">
              填写 Key
            </button>
          </div>
        ) : (
          <div className="key-edit">
            <input
              className="input mono"
              type="password"
              autoComplete="off"
              spellCheck={false}
              placeholder={optional ? '本地服务无需 Key，可留空' : '粘贴 API Key'}
              aria-label="API Key"
              title={hint}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') save();
              }}
            />
            <button
              className="btn sm primary"
              onClick={save}
              disabled={busy || (!value.trim() && !optional)}
              title={`保存到系统凭据库（${hint}）`}
            >
              {busy ? <Icon name="spinner" size={14} className="spin" /> : null}
              保存
            </button>
            {(status?.hasKey || optional) && (
              <button
                className="btn sm"
                onClick={() => {
                  setEditing(false);
                  setValue('');
                }}
              >
                取消
              </button>
            )}
          </div>
        )}
      </div>
      {confirmDelete && (
        <Confirm
          title="删除 API Key？"
          message="已保存的 Key 会从系统凭据库移除，需要时请重新填写。"
          confirmLabel="删除"
          danger
          onCancel={() => setConfirmDelete(false)}
          onConfirm={remove}
        />
      )}
    </div>
  );
}

interface SectionProps {
  kind: 'asr' | 'translate';
  title: string;
  subtitle: string;
  providers: ProviderPreset[];
  preset: ProviderPreset;
  model: string;
  baseUrl: string;
  /** Only for ASR: ISO-639-1 hint for the recognition service; '' = auto detect. */
  language?: string;
  onChange: (patch: { provider?: string; model?: string; baseUrl?: string; language?: string }) => void;
  notify: Notify;
}

function ProviderSection({
  kind,
  title,
  subtitle,
  providers,
  preset,
  model,
  baseUrl,
  language,
  onChange,
  notify,
}: SectionProps) {
  const keyRef = `${kind === 'asr' ? 'asr' : 'tr'}:${preset.id}`;
  const optional = preset.id === 'custom';
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [hasKey, setHasKey] = useState(false);

  useEffect(() => {
    setResult(null);
  }, [preset.id]);

  const test = async () => {
    setTesting(true);
    setResult(null);
    try {
      const msg = await testConnection(kind, preset.id, baseUrl, model, keyRef);
      setResult({ ok: true, msg });
    } catch (e) {
      setResult({ ok: false, msg: String(e) });
    } finally {
      setTesting(false);
    }
  };

  return (
    <section className="settings-section">
      <div className="sec-head">
        <h3>{title}</h3>
        <p className="sec-desc">{subtitle}</p>
      </div>

      <div className="field">
        <label className="field-label" htmlFor={`${kind}-provider`}>
          服务商
        </label>
        <div className="field-ctl">
          <div className="select-wrap">
            <select
              id={`${kind}-provider`}
              className="input select"
              value={preset.id}
              title={`${preset.desc}（${preset.price}）`}
              onChange={(e) => {
                const p = providers.find((x) => x.id === e.target.value);
                if (p && p.id !== preset.id) {
                  onChange({ provider: p.id, model: p.defaultModel, baseUrl: '' });
                }
              }}
            >
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.tag ? ` · ${p.tag}` : ''}
                </option>
              ))}
            </select>
            <Icon name="chevronDown" size={14} className="select-chev" />
          </div>
          <div className="field-hint" title={preset.desc}>
            {preset.price}
          </div>
        </div>
      </div>

      <div className="field">
        <label className="field-label" htmlFor={`${kind}-model`}>
          模型
        </label>
        <div className="field-ctl">
          <input
            id={`${kind}-model`}
            key={`${preset.id}-model`}
            className="input mono"
            defaultValue={model}
            list={`${kind}-models`}
            spellCheck={false}
            placeholder="模型 ID"
            title="模型名：可手动修改，也可从下拉候选里选"
            onBlur={(e) => {
              const v = e.target.value.trim();
              if (v !== model) onChange({ model: v });
            }}
          />
          <datalist id={`${kind}-models`}>
            {preset.models.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
        </div>
      </div>

      {kind === 'asr' && optional && (
        <div className="field">
          <label className="field-label" htmlFor="asr-language">
            语言
          </label>
          <div className="field-ctl">
            <div className="select-wrap">
              <select
                id="asr-language"
                className="input select"
                value={language || ''}
                title="歌曲的语言；自动检测在长乐器前奏时可能猜错"
                onChange={(e) => onChange({ language: e.target.value })}
              >
                {ASR_LANGUAGES.map(([code, label]) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
              </select>
              <Icon name="chevronDown" size={14} className="select-chev" />
            </div>
            <div className="field-hint">长前奏或方言歌曲建议手动指定</div>
          </div>
        </div>
      )}

      <KeyInput
        key={keyRef}
        keyRef={keyRef}
        hint={preset.keyHint}
        optional={optional}
        notify={notify}
        onStatus={setHasKey}
      />

      <details className="advanced" open={!!baseUrl ? true : undefined}>
        <summary>自定义接口地址</summary>
        <div className="adv-body">
          <input
            id={`${kind}-base`}
            key={`${preset.id}-base`}
            className="input mono"
            defaultValue={baseUrl}
            placeholder={preset.baseUrl || (optional ? 'http://127.0.0.1:8000/v1' : 'https://你的中转地址/v1')}
            spellCheck={false}
            aria-label="自定义接口地址"
            title="留空使用官方地址；走中转、代理或本地网关时填写"
            onBlur={(e) => {
              const v = e.target.value.trim();
              if (v !== baseUrl) onChange({ baseUrl: v });
            }}
          />
          <div className="adv-note">
            {optional
              ? '填本地或自建服务的地址，例如 http://127.0.0.1:8123/v1。'
              : `留空使用官方地址${preset.baseUrl ? `（${preset.baseUrl}）` : ''}，仅在走中转或本地网关时填写。`}
          </div>
        </div>
      </details>

      <div className="field">
        <span className="field-label">连接测试</span>
        <div className="field-ctl">
          <div className="test-row">
            <button
              className="btn sm"
              onClick={test}
              disabled={testing || (!hasKey && !optional)}
              title={
                hasKey || optional
                  ? '向当前服务商发一次最小请求，验证 Key 与地址是否可用'
                  : '请先填写并保存 API Key'
              }
            >
              {testing ? <Icon name="spinner" size={13} className="spin" /> : <Icon name="zap" size={13} />}
              {testing ? '测试中…' : '测试连接'}
            </button>
            {result && (
              <span className={`test-result ${result.ok ? 'ok' : 'err'}`}>
                <Icon name={result.ok ? 'check' : 'x'} size={13} />
                {result.ok ? '连接正常' : '连接失败'}
              </span>
            )}
          </div>
          {result && !result.ok && (
            <div className="test-detail" title={result.msg}>
              {(() => {
                const clean = result.msg.replace(/[：:]\s*\{[\s\S]*$/, '').trim() || result.msg;
                return clean.length > 160 ? clean.slice(0, 160) + '…' : clean;
              })()}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export function Settings({ settings, onChange, onUpdateOverlay, onClose, notify }: Props) {
  const asrPreset = findAsr(settings.asrProvider);
  const trPreset = findTr(settings.translateProvider);
  const ov = settings.overlay;
  const bg = ['card', 'glass', 'text'].includes(ov.background) ? ov.background : 'card';

  const [opacityDraft, setOpacityDraft] = useState(ov.opacity);
  useEffect(() => {
    setOpacityDraft(ov.opacity);
  }, [ov.opacity]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.confirm-backdrop')) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const asrChange = (patch: { provider?: string; model?: string; baseUrl?: string; language?: string }) => {
    onChange({
      ...(patch.provider !== undefined ? { asrProvider: patch.provider } : {}),
      ...(patch.model !== undefined ? { asrModel: patch.model } : {}),
      ...(patch.baseUrl !== undefined ? { asrBaseUrl: patch.baseUrl } : {}),
      ...(patch.language !== undefined ? { asrLanguage: patch.language } : {}),
    });
  };
  const trChange = (patch: { provider?: string; model?: string; baseUrl?: string }) => {
    onChange({
      ...(patch.provider !== undefined ? { translateProvider: patch.provider } : {}),
      ...(patch.model !== undefined ? { translateModel: patch.model } : {}),
      ...(patch.baseUrl !== undefined ? { translateBaseUrl: patch.baseUrl } : {}),
    });
  };

  const langOptions = TARGET_LANGS.includes(settings.targetLang)
    ? TARGET_LANGS
    : [settings.targetLang, ...TARGET_LANGS];

  const fontSizeOptions: [string, string][] = [
    ['s', 'S'],
    ['m', 'M'],
    ['l', 'L'],
    ['xl', 'XL'],
  ];
  const showOptions: [string, string][] = [
    ['bilingual', '双语'],
    ['original', '原文'],
    ['translation', '译文'],
  ];
  const bgOptions: [string, string][] = [
    ['card', '卡片'],
    ['glass', '半透明'],
    ['text', '仅文字'],
  ];
  const motion = ['system', 'on', 'off'].includes(settings.motion) ? settings.motion : 'system';
  const motionOptions: [string, string][] = [
    ['system', '跟随系统'],
    ['on', '开'],
    ['off', '关'],
  ];

  const setBackground = (id: string) => {
    const patch: Partial<OverlaySettings> = { background: id };
    if (id === 'glass' && ov.opacity > 0.72) patch.opacity = 0.58;
    if (id === 'card' && ov.opacity < 0.7) patch.opacity = 0.94;
    onUpdateOverlay(patch);
  };

  const opacityPct = Math.round(opacityDraft * 100);
  const opacityFill = Math.min(100, Math.max(0, ((opacityDraft * 100 - 30) / 70) * 100));

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-label="设置">
        <div className="modal-head">
          <h2>设置</h2>
          <button className="icon-btn" onClick={onClose} title="关闭（Esc）" aria-label="关闭设置">
            <Icon name="x" size={18} />
          </button>
        </div>

        <div className="modal-body">
          <ProviderSection
            kind="asr"
            title="识别服务"
            subtitle="没有现成歌词时，把音频听写成带时间戳的原文"
            providers={ASR_PROVIDERS}
            preset={asrPreset}
            model={settings.asrModel}
            baseUrl={settings.asrBaseUrl}
            language={settings.asrLanguage}
            onChange={asrChange}
            notify={notify}
          />

          <ProviderSection
            kind="translate"
            title="翻译服务"
            subtitle="把原文逐行翻译成目标语言"
            providers={TR_PROVIDERS}
            preset={trPreset}
            model={settings.translateModel}
            baseUrl={settings.translateBaseUrl}
            onChange={trChange}
            notify={notify}
          />

          <section className="settings-section">
            <div className="sec-head">
              <h3>流程</h3>
              <p className="sec-desc">歌词获取与翻译的默认行为</p>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="target-lang">
                目标语言
              </label>
              <div className="field-ctl">
                <div className="select-wrap">
                  <select
                    id="target-lang"
                    className="input select"
                    value={settings.targetLang}
                    title="译文翻成哪种语言"
                    onChange={(e) => onChange({ targetLang: e.target.value })}
                  >
                    {langOptions.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                  <Icon name="chevronDown" size={14} className="select-chev" />
                </div>
              </div>
            </div>

            <div className="row">
              <div className="row-text">
                <div className="row-label">优先查 LRCLIB 歌词库</div>
                <div className="row-desc">免费同步歌词，未命中再用识别服务</div>
              </div>
              <button
                role="switch"
                aria-checked={settings.useLrclib}
                aria-label="优先查 LRCLIB 歌词库"
                className={`switch ${settings.useLrclib ? 'on' : ''}`}
                onClick={() => onChange({ useLrclib: !settings.useLrclib })}
              />
            </div>

            <div className="row">
              <div className="row-text">
                <div className="row-label">生成字幕后自动翻译</div>
                <div className="row-desc">关闭后只保存原文，可稍后在「⋯」里补全译文</div>
              </div>
              <button
                role="switch"
                aria-checked={settings.autoTranslate}
                aria-label="生成字幕后自动翻译"
                className={`switch ${settings.autoTranslate ? 'on' : ''}`}
                onClick={() => onChange({ autoTranslate: !settings.autoTranslate })}
              />
            </div>
          </section>

          <section className="settings-section">
            <div className="sec-head">
              <h3>界面</h3>
              <p className="sec-desc">动效与过渡</p>
            </div>

            <div className="row">
              <div className="row-text">
                <div className="row-label">动效</div>
                <div className="row-desc">系统关闭动画效果时，默认不播放过渡</div>
              </div>
              <div className="seg">
                {motionOptions.map(([id, label]) => (
                  <button
                    key={id}
                    className={motion === id ? 'active' : ''}
                    title={
                      id === 'system'
                        ? '跟随系统的「动画效果」设置'
                        : id === 'on'
                          ? '始终播放按键、歌词与面板的过渡'
                          : '关闭全部过渡'
                    }
                    onClick={() => onChange({ motion: id })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          <section className="settings-section">
            <div className="sec-head">
              <h3>悬浮字幕</h3>
              <p className="sec-desc">也可以把鼠标移到悬浮窗上，用悬浮工具栏快速切换</p>
            </div>

            <div className="row">
              <span className="row-label">字号</span>
              <div className="seg">
                {fontSizeOptions.map(([id, label]) => (
                  <button
                    key={id}
                    className={ov.fontSize === id ? 'active' : ''}
                    title={`悬浮字幕字号：${label}`}
                    onClick={() => onUpdateOverlay({ fontSize: id })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="row">
              <span className="row-label">显示内容</span>
              <div className="seg">
                {showOptions.map(([id, label]) => (
                  <button
                    key={id}
                    className={ov.show === id ? 'active' : ''}
                    title={`悬浮字幕显示：${label}`}
                    onClick={() => onUpdateOverlay({ show: id })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="row">
              <span className="row-label">背景</span>
              <div className="seg">
                {bgOptions.map(([id, label]) => (
                  <button
                    key={id}
                    className={bg === id ? 'active' : ''}
                    title={
                      id === 'card'
                        ? '白色卡片背景，适合叠在任何窗口上'
                        : id === 'glass'
                          ? '深色半透明背景、白色文字，适合看视频时叠加'
                          : '不要背景，只要文字，适合贴在桌面或视频上'
                    }
                    onClick={() => setBackground(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="row">
              <span className="row-label">不透明度</span>
              <div className={`range-ctl ${bg === 'text' ? 'disabled' : ''}`} aria-disabled={bg === 'text'}>
                <input
                  className="progress setting-range"
                  type="range"
                  min={30}
                  max={100}
                  step={1}
                  disabled={bg === 'text'}
                  value={opacityPct}
                  style={{ '--p': `${opacityFill}%` } as CSSProperties}
                  onChange={(e) => setOpacityDraft(Number(e.target.value) / 100)}
                  onPointerUp={() => onUpdateOverlay({ opacity: opacityDraft })}
                  onKeyUp={() => onUpdateOverlay({ opacity: opacityDraft })}
                  onBlur={() => onUpdateOverlay({ opacity: opacityDraft })}
                  title={bg === 'text' ? '仅文字模式没有背景，不需要设置不透明度' : `背景不透明度 ${opacityPct}%`}
                  aria-label="悬浮字幕背景不透明度"
                />
                <span className="pct">{bg === 'text' ? '—' : `${opacityPct}%`}</span>
              </div>
            </div>
          </section>

          <footer className="settings-foot">
            <span>浮词 FloatLyric 0.1.0</span>
            <span className="dot" />
            <span>配置自动保存</span>
            <span className="dot" />
            <span>API Key 存于系统凭据库</span>
            <span className="dot" />
            <span>无后端 · 不代理请求</span>
          </footer>
        </div>
      </div>
    </div>
  );
}