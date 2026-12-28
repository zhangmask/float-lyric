import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { KeyStatus, OverlaySettings, Settings as SettingsType } from '../lib/types';
import { TARGET_LANGS } from '../lib/types';
import { apiKeyDelete, apiKeySet, apiKeyStatus, testConnection } from '../lib/api';
import { ASR_LANGUAGES, ASR_PROVIDERS, TR_PROVIDERS, findAsr, findTr, type ProviderPreset } from '../lib/providers';
import { Icon, type IconName } from './Icon';
import { PrefGroup, PlaybackPreferences, LyricDisplayPreferences, MotionPreview } from './PreferencePages';
import { PrivacyPreferences, AboutPreferences } from './DataPreferences';
import { isLocalService } from '../lib/playbackPreferences';
import { Confirm } from './Confirm';
import { OverlayPreview } from './Overlay';

type Notify = (text: string, kind?: 'info' | 'error') => void;

type Page = 'playback' | 'listening' | 'overlay' | 'appearance' | 'api' | 'privacy' | 'about';
export type SettingsPage = Page | 'asr' | 'translate' | 'custom-language';
const sections: ReadonlyArray<[Page, string, IconName]> = [
  ['playback','播放','play'], ['listening','歌词','lyrics'], ['overlay','悬浮窗','pip'],
  ['appearance','显示与动效','sliders'], ['api','服务连接','key'], ['privacy','数据与隐私','shield'],
  ['about','关于','info'],
];

interface Props {
  initialPage: SettingsPage;
  settings: SettingsType;
  onChange: (patch: Partial<SettingsType>) => void;
  onUpdateOverlay: (patch: Partial<OverlaySettings>) => void;
  onResetOverlayPosition: () => void;
  overlayOpen: boolean;
  onToggleOverlay: () => void;
  onBeforeRestore?: () => Promise<void>;
  onAfterRestore?: () => Promise<void>;
  onClose: () => void;
  notify: Notify;
}

function KeyInput({
  keyRef,
  baseUrl,
  hint,
  notify,
  onStatus,
  optional,
}: {
  keyRef: string;
  baseUrl: string;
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
    apiKeyStatus(keyRef, baseUrl)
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
  }, [keyRef,baseUrl]);

  const save = async () => {
    const k = value.trim();
    if (!k && !optional) return;
    setBusy(true);
    try {
      const s = k ? await apiKeySet(keyRef, k, baseUrl) : await apiKeyDelete(keyRef, baseUrl);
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
      const s = await apiKeyDelete(keyRef, baseUrl);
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
      <label className="field-label" htmlFor={`key-${keyRef}`} title="密钥仅保存在本机系统凭据库，绑定当前服务地址；地址变更时须重新配置。">API Key</label>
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
        ) : (
          <div className="key-edit">
            <input
              id={`key-${keyRef}`}
              className="input mono"
              type="password"
              autoComplete="off"
              spellCheck={false}
              placeholder={optional?'可选':'粘贴 API Key'}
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
              disabled={busy || !value.trim()}
              title={`保存到系统凭据库（${hint}）`}
            >
              {busy ? <Icon name="spinner" size={14} className="spin" /> : null}
              保存
            </button>
            {status?.hasKey && (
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
  providers: ProviderPreset[];
  preset: ProviderPreset;
  model: string;
  baseUrl: string;
  offlineMode?: boolean;
  /** Only for ASR: ISO-639-1 hint for the recognition service; '' = auto detect. */
  language?: string;
  onChange: (patch: { provider?: string; model?: string; baseUrl?: string; language?: string }) => void;
  notify: Notify;
}

function ProviderSection({
  kind,
  providers,
  preset,
  model,
  baseUrl,
  offlineMode=false,
  language,
  onChange,
  notify,
}: SectionProps) {
  const keyRef = `${kind === 'asr' ? 'asr' : 'tr'}:${preset.id}`;
  const optional=preset.id==='custom';
  const offlineBlocked=offlineMode&&!isLocalService(preset.id,baseUrl);
  const format=kind==='translate'?'OpenAI Chat Completions':preset.id==='audioshake'?'AudioShake 原生歌词 Alignment Tasks':preset.id==='elevenlabs'?'ElevenLabs 原生 Speech to Text':preset.id==='gemini'?'Gemini 原生 generateContent':'OpenAI 兼容 Audio Transcriptions';
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [hasKey, setHasKey] = useState(false);
  const route = [preset.id, baseUrl, model, hasKey, offlineBlocked].join('\u001f');
  const routeRef = useRef(route);
  routeRef.current = route;

  useEffect(() => {
    setResult(null);
  }, [preset.id, model, baseUrl, hasKey, offlineBlocked]);
  useEffect(() => {setHasKey(false);}, [keyRef,baseUrl]);

  const test = async () => {
    if(offlineBlocked)return;
    setTesting(true);
    setResult(null);
    try {
      const msg = await testConnection(kind, preset.id, baseUrl, model, keyRef);
      if (routeRef.current === route) setResult({ ok: true, msg });
    } catch (e) {
      if (routeRef.current === route) setResult({ ok: false, msg: String(e) });
    } finally {
      setTesting(false);
    }
  };

  return (
    <section className="settings-section">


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
              title={preset.name}
              onChange={(e) => {
                const p = providers.find((x) => x.id === e.target.value);
                if (p && p.id !== preset.id) {
                  onChange({ provider: p.id, model: p.defaultModel, baseUrl: '' });
                }
              }}
            >
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {kind==='asr'&&(p.id==='audioshake'||p.id==='elevenlabs'||p.id==='gemini')?`${p.name} · 原生接口`:p.name}

                </option>
              ))}
            </select>
            <Icon name="chevronDown" size={14} className="select-chev" />
          </div>
        </div>
      </div>

      <KeyInput
        key={keyRef+":"+baseUrl}
        keyRef={keyRef}
        baseUrl={baseUrl}
        hint={preset.keyHint}
        optional={optional}
        notify={notify}
        onStatus={setHasKey}
      />

      {!hasKey&&!optional&&<p className="provider-note">密钥按接口地址独立保存。旧版升级或更换地址后需重新填写一次。</p>}
      <details className="advanced" key={preset.id} open={optional||!!baseUrl?true:undefined}>
        <summary>模型与接口地址{!optional&&<span className="advanced-model">{model}</span>}</summary>
      <div className="field"><span className="field-label">API 协议</span><span className="field-value">{format}</span></div>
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

      {kind === 'asr' && (optional || preset.id === 'audioshake') && (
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
          </div>
        </div>
      )}

        <div className="field"><label className="field-label" htmlFor={`${kind}-base`}>接口地址</label><div className="field-ctl">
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
        </div></div>
      </details>

      {kind==='asr'&&<p className="provider-note">{preset.id==='audioshake' ? '歌曲歌词专用：alignment 返回同步歌词。按分钟向上取整消耗积分，使用自己的账号。' : '歌声识别、时间戳能力依模型而异；连接测试不等于识别精度测试。'}</p>}
      <div className="field service-test"><span aria-hidden="true" />
        <div className="field-ctl">
          <div className="test-row">
            <button
              className="btn sm"
              onClick={test}
              disabled={offlineBlocked||testing||(!hasKey&&!optional)||(optional&&!baseUrl.trim())||(kind==='translate'&&!model.trim())}
              title={
                offlineBlocked ? '仅使用本机已开启，外部连接测试停用' : hasKey || optional
                  ? '向当前服务商发一次最小请求，验证 Key 与地址是否可用'
                  : '请先填写并保存 API Key'
              }
            >
              {testing ? <Icon name="spinner" size={13} className="spin" /> : <Icon name="zap" size={13} />}
              {testing ? '测试中…' : '测试连接'}
            </button>
            {offlineBlocked?<small className="fee-note">仅使用本机</small>:kind==='translate'&&<small className="fee-note">可能计费</small>}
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

export function Settings({ initialPage, settings, onChange, onUpdateOverlay, onResetOverlayPosition, overlayOpen, onToggleOverlay, onBeforeRestore, onAfterRestore, onClose, notify }: Props) {
  const [page, setPage] = useState<Page>(initialPage === 'asr' || initialPage === 'translate' ? 'api' : initialPage === 'custom-language' ? 'listening' : initialPage);
  const [compact,setCompact] = useState(()=>window.matchMedia('(max-width:620px)').matches);
  const [indexOpen,setIndexOpen] = useState(initialPage==='playback'||initialPage==='listening');
  const navOnly=compact&&indexOpen;
  const navRef=useRef<HTMLElement|null>(null);
  const heading=useRef<HTMLHeadingElement|null>(null);
  useEffect(()=>{
    const mq=window.matchMedia('(max-width:620px)');
    const sync=()=>setCompact(mq.matches);
    mq.addEventListener('change',sync);
    return()=>mq.removeEventListener('change',sync);
  },[]);
  const [service, setService] = useState<'asr'|'translate'|null>(initialPage === 'asr' || initialPage === 'translate' ? initialPage : null);
  const [custom, setCustom] = useState(initialPage === 'custom-language' || !TARGET_LANGS.includes(settings.targetLang));
  const [serviceStatus, setServiceStatus] = useState<Record<string, string>>({});
  const content = useRef<HTMLDivElement>(null);
  const openPage = (next: Page) => {
    setPage(next);setService(null);setIndexOpen(false);
    if(compact) requestAnimationFrame(()=>heading.current?.focus());
  };
  const backToIndex=()=>{
    setService(null);setIndexOpen(true);
    requestAnimationFrame(()=>navRef.current?.querySelector<HTMLButtonElement>('[aria-current="page"]')?.focus());
  };
  const openService = (next: 'asr'|'translate'|null) => {
    const previous = service;
    setService(next);
    requestAnimationFrame(() => {
      if (next) content.current?.querySelector<HTMLButtonElement>('.service-back')?.focus();
      else content.current?.querySelector<HTMLButtonElement>(`[data-service="${previous}"]`)?.focus();
    });
  };
  useEffect(() => {
    if (page !== 'api' || service) return;
    let active = true;
    const entries = [['asr', settings.asrProvider, settings.asrBaseUrl], ['tr', settings.translateProvider, settings.translateBaseUrl]];
    setServiceStatus({});
    for (const [kind, id, base] of entries) {
      apiKeyStatus(`${kind}:${id}`,base).then(result => {
        if (active) setServiceStatus(prev => ({...prev, [kind]: result.hasKey ? '已存密钥' : id === 'custom' && base.trim() ? '已填地址' : '待配置'}));
      }).catch(() => { if (active) setServiceStatus(prev => ({...prev,[kind]:'状态未知'})); });
    }
    return () => { active = false; };
  }, [page, service, settings.asrProvider, settings.asrBaseUrl, settings.translateProvider, settings.translateBaseUrl]);
  const [draft, setDraft] = useState(initialPage === 'custom-language' ? '' : settings.targetLang);
  const syncedTarget=useRef(settings.targetLang);
  useEffect(()=>{
    if(syncedTarget.current===settings.targetLang)return;
    syncedTarget.current=settings.targetLang;
    setDraft(settings.targetLang);
    setCustom(!TARGET_LANGS.includes(settings.targetLang));
  },[settings.targetLang]);
  const panel = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement|null>(document.activeElement instanceof HTMLElement ? document.activeElement : null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const applyCustom = () => {
    const value = draft.trim();
    if (value && value !== settings.targetLang) onChange({targetLang: value});
    else if (!value) setDraft(settings.targetLang);
  };
  const asrPreset = findAsr(settings.asrProvider);
  const trPreset = findTr(settings.translateProvider);
  const ov = settings.overlay;
  const bg = ['card', 'glass', 'text'].includes(ov.background) ? ov.background : 'card';

  const [opacityDraft, setOpacityDraft] = useState(ov.opacity);
  const [widthDraft,setWidthDraft]=useState(ov.width);
  useEffect(()=>setWidthDraft(ov.width),[ov.width]);
  useEffect(() => {
    setOpacityDraft(ov.opacity);
  }, [ov.opacity]);

  useEffect(() => {
    const opener = openerRef.current;
    if (initialPage === 'custom-language') panel.current?.querySelector<HTMLInputElement>('.custom-language')?.focus();
    else if (initialPage === 'asr' || initialPage === 'translate') panel.current?.querySelector<HTMLSelectElement>(`#${initialPage}-provider`)?.focus();
    else if(navOnly) navRef.current?.querySelector<HTMLButtonElement>('[aria-current="page"]')?.focus();
    else if(compact) heading.current?.focus();
    else navRef.current?.querySelector<HTMLButtonElement>('[aria-current="page"]')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('.confirm-backdrop')) return;
      if (e.key === 'Escape') { e.preventDefault(); closeRef.current(); }
      if (e.key === 'Tab') {
        const visible = Array.from(panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),summary') ?? [])
          .filter(el => el.getClientRects().length && !el.closest('[hidden]'));
        const first = visible[0], last = visible.at(-1);
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); if (opener?.isConnected) opener.focus(); };
  }, []);

  useLayoutEffect(()=>{
    const active=document.activeElement;
    if(active&&panel.current?.contains(active)&&active.getClientRects().length) return;
    if(navOnly) navRef.current?.querySelector<HTMLButtonElement>('[aria-current="page"]')?.focus();
    else heading.current?.focus();
  },[navOnly,compact]);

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

  const fontSizeOptions: [string, string][] = [
    ['s', '小'],
    ['m', '中'],
    ['l', '大'],
    ['xl', '特大'],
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
    if (id === 'glass' && ov.opacity > 0.72) patch.opacity = 0.66;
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
      <div ref={panel} className="modal pref-sheet settings-hub" data-compact={compact} data-index={navOnly}
        role="dialog" aria-modal="true" aria-label="设置">
        <header className="pref-titlebar">
          <div className="hub-title-leading">
            {compact&&!navOnly&&<button className="quiet-close hub-back" onClick={backToIndex} title="返回设置分类" aria-label="返回设置分类"><Icon name="chevronLeft" size={18}/></button>}
            <h2>设置</h2>
          </div>
          <button className="quiet-close" onClick={onClose} title="关闭（Esc）" aria-label="关闭设置"><Icon name="x" size={17}/></button>
        </header>
        <div className="pref-layout">
          <nav ref={navRef} className="pref-nav" aria-label="设置分类" hidden={compact&&!navOnly}>
            <div className="hub-nav-main">
              {sections.slice(0,-1).map(([id,label,icon])=><button key={id} type="button" aria-current={id===page?'page':undefined} onClick={()=>openPage(id)}>
                <Icon name={icon} size={17}/><span>{label}</span><Icon name="chevronRight" className="hub-nav-chevron" size={15}/>
              </button>)}
            </div>
            <div className="hub-nav-footer">
              <button type="button" aria-current={page==='about'?'page':undefined} onClick={()=>openPage('about')}>
                <Icon name="info" size={17}/><span>关于</span><Icon name="chevronRight" className="hub-nav-chevron" size={15}/>
              </button>
            </div>
          </nav>
          <div className="modal-body pref-content" ref={content} key={page+(service||'')} hidden={navOnly}>
            <div className="pane-heading">
              {page==='api'&&service&&<button className="service-back" onClick={()=>openService(null)}><Icon name="chevronLeft" size={13}/>服务连接</button>}
              <h3 ref={heading} tabIndex={-1}>{page==='api'&&service?(service==='asr'?'歌词识别':'歌词翻译'):sections.find(([id])=>id===page)?.[1]}</h3>
              {service&&page==='api'&&<p>{service==='asr'?'上传音频前逐首确认。':'仅发送歌词文本，保留时间轴。'}</p>}
            </div>
            {page==='playback'&&<PlaybackPreferences settings={settings} onChange={onChange}/>}
            {page==='privacy'&&<PrivacyPreferences settings={settings} onChange={onChange} notify={notify} onBeforeRestore={onBeforeRestore} onAfterRestore={onAfterRestore}/>}
            {page==='about'&&<AboutPreferences notify={notify}/>}
          {page === 'api' && <>
          {!service && <div className="service-list">{([
            ['translate', '歌词翻译', trPreset.name, serviceStatus.tr, 'globe'],
            ['asr', '歌词识别', asrPreset.name, serviceStatus.asr, 'mic'],
          ] as const).map(([id,label,provider,status,icon]) => <button key={id} data-service={id} className="service-link" onClick={() => openService(id)}><Icon name={icon} size={19}/><span><strong>{label}</strong><small>{id==='asr'?'歌声 → 带时间戳的原文':'原文 → 目标语言译文'}</small></span><span className="service-value"><small>{provider}</small><em>{status||'读取中…'}</em></span><Icon name="chevronRight" size={15}/></button>)}</div>}
          {service === 'translate' &&           <ProviderSection
            kind="translate"
            providers={TR_PROVIDERS}
            preset={trPreset}
            model={settings.translateModel}
            baseUrl={settings.translateBaseUrl}
            offlineMode={settings.offlineMode}
            onChange={trChange}
            notify={notify}
          />

          }
          {service === 'asr' &&
          <ProviderSection
            kind="asr"
            providers={ASR_PROVIDERS}
            preset={asrPreset}
            model={settings.asrModel}
            baseUrl={settings.asrBaseUrl}
            offlineMode={settings.offlineMode}
            language={settings.asrLanguage}
            onChange={asrChange}
            notify={notify}
          />

          }
          </>}
          {page === 'listening' && <>
          <LyricDisplayPreferences settings={settings} onChange={onChange}/>
          <PrefGroup label="翻译">
            <div className="field">
              <label className="field-label" htmlFor="target-lang">
                目标语言
              </label>
              <div className="field-ctl">
                <div className="select-wrap">
                  <select
                    id="target-lang"
                    className="input select"
                    value={custom ? '__custom__' : settings.targetLang}
                    title="译文翻成哪种语言"
                    onChange={(e) => {
                      if (e.target.value === '__custom__') { setCustom(true); setDraft(''); }
                      else { setCustom(false); setDraft(e.target.value); onChange({ targetLang: e.target.value }); }
                    }}
                  >
                    {TARGET_LANGS.map((l) => (
                      <option key={l} value={l} dir="auto">
                        {l}
                      </option>
                    ))}
                  <option value="__custom__">其他语言…</option>
                  </select>
                  <Icon name="chevronDown" size={14} className="select-chev" />
                </div>
                {custom && <input className="input custom-language" aria-label="自定义目标语言" placeholder="输入语言名称，如 Wolof" dir="auto" maxLength={64} value={draft} onChange={e => setDraft(e.target.value)} onBlur={applyCustom} onKeyDown={e => { if(e.key === 'Enter') e.currentTarget.blur(); }} />}

              </div>
            </div>


            <div className="row">
              <div className="row-text">
                <div className="row-label">识别后翻译</div>
              </div>
              <button
                role="switch"
                aria-checked={settings.autoTranslate}
                aria-label="识别后翻译"
                className={`switch ${settings.autoTranslate ? 'on' : ''}`}
                onClick={() => onChange({ autoTranslate: !settings.autoTranslate })}
              />
            </div>
          </PrefGroup>

          <p className="hub-essential-note">联网识别或翻译前会询问。</p>
          </>}
          {page === 'overlay' && <section className="settings-section overlay-preferences">
            <OverlayPreview settings={{...ov,opacity:opacityDraft,width:widthDraft}}/>
            <div className="row"><span className="row-label">显示悬浮窗</span><button role="switch" aria-checked={overlayOpen} aria-label="显示悬浮窗" className={`switch ${overlayOpen?'on':''}`} onClick={onToggleOverlay}/></div>


            <div className="row">
              <span className="row-label">字号</span>
              <div className="seg">
                {fontSizeOptions.map(([id, label]) => (
                  <button
                    key={id}
                    aria-pressed={ov.fontSize === id} className={ov.fontSize === id ? 'active' : ''}
                    title={`悬浮字幕字号：${label}`}
                    onClick={() => onUpdateOverlay({ fontSize: id })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="row">
              <span className="row-label">宽度</span>
              <div className="range-ctl">
                <input className="progress setting-range" type="range" min={320} max={900} step={20}
                  value={widthDraft} style={{'--p':`${(widthDraft-320)/580*100}%`} as CSSProperties}
                  onChange={e=>{const width=Number(e.target.value);setWidthDraft(width);onUpdateOverlay({width});}}
                  aria-label="悬浮窗宽度" title={`悬浮窗宽度 ${widthDraft} 像素`}/>
                <span className="pct">{widthDraft}</span>
              </div>
            </div>
            <div className="row">
              <span className="row-label">对齐</span>
              <div className="seg">
                <button aria-pressed={ov.alignment==='center'} className={ov.alignment==='center'?'active':''} onClick={()=>onUpdateOverlay({alignment:'center'})}>居中</button>
                <button aria-pressed={ov.alignment==='start'} className={ov.alignment==='start'?'active':''} onClick={()=>onUpdateOverlay({alignment:'start'})} title="按每行语言的正常书写方向对齐">随语言</button>
              </div>
            </div>

            <div className="row">
              <span className="row-label">显示内容</span>
              <div className="seg">
                {showOptions.map(([id, label]) => (
                  <button
                    key={id}
                    aria-pressed={ov.show === id} className={ov.show === id ? 'active' : ''}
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
                    aria-pressed={bg === id} className={bg === id ? 'active' : ''}
                    title={
                      id === 'card'
                        ? '深色卡片，清晰阅读'
                        : id === 'glass'
                          ? '深色半透明背景'
                          : '无背景文字'
                    }
                    onClick={() => setBackground(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {bg !== 'text' && <div className="row">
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
                  onChange={e=>{const opacity=Number(e.target.value)/100;setOpacityDraft(opacity);onUpdateOverlay({opacity});}}
                  title={bg === 'text' ? '仅文字模式没有背景，不需要设置不透明度' : `背景不透明度 ${opacityPct}%`}
                  aria-label="悬浮字幕背景不透明度"
                />
                <span className="pct">{bg === 'text' ? '—' : `${opacityPct}%`}</span>
              </div>
            </div>}
            <div className="row">
              <span className="row-label">鼠标穿透</span>
              <button role="switch" aria-checked={ov.locked} aria-label="悬浮字幕鼠标穿透" className={`switch ${ov.locked?'on':''}`} onClick={()=>onUpdateOverlay({locked:!ov.locked})}/>
            </div>
            <div className="row">
              <span className="row-label">位置</span>
              <button className="btn sm" onClick={onResetOverlayPosition} title="将悬浮字幕移回屏幕下方中央"><Icon name="refresh" size={13}/>重置</button>
            </div>
          </section>}
          {page === 'appearance' && <PrefGroup label="动效">
            <MotionPreview motion={motion}/>
            <div className="row">
              <div className="row-text">
                <div className="row-label">动效</div>
              </div>
              <div className="seg">
                {motionOptions.map(([id, label]) => (
                  <button
                    key={id}
                    aria-pressed={motion === id} className={motion === id ? 'active' : ''}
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
          </PrefGroup>}
        </div>
        </div>
      </div>
    </div>
  );
}
