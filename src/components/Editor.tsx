import { useEffect, useRef, useState } from 'react';
import type { Line, SubtitleDoc } from '../lib/types';
import { fmtLrcStamp, parseStamp } from '../lib/format';
import { Icon } from './Icon';
import { Confirm } from './Confirm';

interface Row {
  t: string;
  text: string;
  translation: string;
}

interface Props {
  doc: SubtitleDoc;
  onClose: () => void;
  onSave: (doc: SubtitleDoc) => Promise<boolean>;
}

export function Editor({ doc, onClose, onSave }: Props) {
  const [rows, setRows] = useState<Row[]>(() =>
    doc.lines.map((l) => ({ t: fmtLrcStamp(l.t), text: l.text, translation: l.translation })),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const baseline = useRef(JSON.stringify(rows));
  const dirty = JSON.stringify(rows) !== baseline.current;

  const update = (i: number, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  const remove = (i: number) => setRows((rs) => rs.filter((_, k) => k !== i));
  const addRow = () =>
    setRows((rs) => {
      const last = rs.length ? (parseStamp(rs[rs.length - 1].t) ?? 0) : 0;
      return [...rs, { t: fmtLrcStamp(Math.max(0, last + 4000)), text: '', translation: '' }];
    });

  const requestClose = () => {
    if (dirty) setConfirmDiscard(true);
    else onClose();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (confirmDiscard) setConfirmDiscard(false);
        else if (dirty) setConfirmDiscard(true);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dirty, confirmDiscard, onClose]);

  const save = async () => {
    setError(null);
    const lines: Line[] = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const t = parseStamp(r.t);
      if (t === null) {
        setError(`第 ${i + 1} 行时间格式不对，应像 01:23.45`);
        return;
      }
      if (!r.text.trim() && !r.translation.trim()) continue;
      lines.push({ t, end: 0, text: r.text.trim(), translation: r.translation.trim() });
    }
    if (lines.length === 0) {
      setError('至少要保留一行字幕');
      return;
    }
    setSaving(true);
    const ok = await onSave({ ...doc, lines });
    setSaving(false);
    if (ok) onClose();
  };

  return (
    <div
      className="drawer-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <aside className="drawer" role="dialog" aria-modal="true" aria-label="编辑字幕">
        <div className="drawer-head">
          <div className="drawer-title">
            <h2>编辑字幕</h2>
            <small>
              {doc.title}
              {doc.artist ? ` — ${doc.artist}` : ''} · {rows.length} 行
            </small>
          </div>
          <button className="icon-btn" onClick={requestClose} title="关闭（Esc）" aria-label="关闭">
            <Icon name="x" size={18} />
          </button>
        </div>

        <div className="drawer-body">
          {rows.map((r, i) => (
            <div className="ed-row" key={i}>
              <div className="ed-gutter">
                <input
                  className="ed-time"
                  value={r.t}
                  spellCheck={false}
                  title="时间戳 mm:ss.xx"
                  aria-label="时间戳"
                  onChange={(e) => update(i, { t: e.target.value })}
                />
                <button
                  className="ed-del"
                  title="删除这一行"
                  aria-label="删除这一行"
                  onClick={() => remove(i)}
                >
                  <Icon name="trash" size={13} />
                </button>
              </div>
              <div className="ed-fields">
                <textarea
                  className="ed-textarea orig"
                  rows={1}
                  value={r.text}
                  placeholder="原文"
                  aria-label="原文"
                  onChange={(e) => update(i, { text: e.target.value })}
                />
                <textarea
                  className="ed-textarea tr"
                  rows={1}
                  value={r.translation}
                  placeholder="译文"
                  aria-label="译文"
                  onChange={(e) => update(i, { translation: e.target.value })}
                />
              </div>
            </div>
          ))}
          {error && <div className="ed-error">{error}</div>}
        </div>

        <div className="drawer-foot">
          <button className="btn sm" onClick={addRow} title="在末尾添加一行">
            <Icon name="plus" size={14} />
            添加一行
          </button>
          <span className="spacer" />
          <button className="btn sm" onClick={requestClose}>
            取消
          </button>
          <button className="btn sm primary" onClick={save} disabled={saving} title="保存修改">
            {saving ? <Icon name="spinner" size={14} className="spin" /> : <Icon name="check" size={14} />}
            保存
          </button>
        </div>
      </aside>

      {confirmDiscard && (
        <Confirm
          title="放弃修改？"
          message="你还有未保存的修改，关闭后将不会保留。"
          confirmLabel="放弃"
          danger
          onCancel={() => setConfirmDiscard(false)}
          onConfirm={() => {
            setConfirmDiscard(false);
            onClose();
          }}
        />
      )}
    </div>
  );
}