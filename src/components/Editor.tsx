import { t, nativeMessage } from "../lib/i18n";
import { useEffect, useRef, useState } from 'react';
import type { SubtitleDoc } from '../lib/types';
import { appendEditorRow, editedCueLines, editorRows, type EditableCue } from '../lib/subtitleTiming';
import { Icon } from './Icon';
import { Confirm } from './Confirm';

interface Props {
  doc: SubtitleDoc;
  onClose: () => void;
  onSave: (doc: SubtitleDoc) => Promise<boolean>;
}

export function Editor({ doc, onClose, onSave }: Props) {
  const [rows, setRows] = useState<EditableCue[]>(() => editorRows(doc.lines));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const baseline = useRef(JSON.stringify(rows));
  const dirty = JSON.stringify(rows) !== baseline.current;

  const update = (i: number, patch: Partial<EditableCue>) =>
    setRows((rs) => rs.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  const remove = (i: number) => setRows((rs) => rs.filter((_, k) => k !== i));
  const addRow = () => setRows((rs) => appendEditorRow(rs, doc.source));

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
    const result = editedCueLines(doc, rows);
    if (result.error !== undefined) {
      setError(result.error);
      return;
    }
    setSaving(true);
    const ok = await onSave({ ...doc, lines: result.lines });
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
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={t("编辑字幕")}>
        <div className="drawer-head">
          <div className="drawer-title">
            <h2>{t("编辑字幕")}</h2>
            <small>
              {doc.title}
              {doc.artist ? ` — ${doc.artist}` : ''} · {t("行数：{0}",rows.length)}</small>
          </div>
          <button className="icon-btn" onClick={requestClose} title={t("关闭（Esc）")} aria-label={t("关闭")}>
            <Icon name="x" size={18} />
          </button>
        </div>

        <div className="drawer-body">
          {rows.map((r, i) => (
            <div className="ed-row" key={i}>
              <div className="ed-gutter">
                <input
                  className="ed-time" dir="ltr"
                  value={r.t}
                  spellCheck={false}
                  title={t("时间戳 mm:ss.xx 或 mm:ss.xxx")}
                  aria-label={t("时间戳")}
                  onChange={(e) => update(i, { t: e.target.value })}
                />
                <button
                  className="ed-del"
                  title={t("删除这一行")}
                  aria-label={t("删除这一行")}
                  onClick={() => remove(i)}
                >
                  <Icon name="trash" size={13} />
                </button>
              </div>
              <div className="ed-fields">
                <textarea
                  className="ed-textarea orig" dir="auto"
                  rows={1}
                  value={r.text}
                  placeholder={t("原文")}
                  aria-label={t("原文")}
                  onChange={(e) => update(i, { text: e.target.value })}
                />
                <textarea
                  className="ed-textarea tr" dir="auto"
                  rows={1}
                  value={r.translation}
                  placeholder={t("译文")}
                  aria-label={t("译文")}
                  onChange={(e) => update(i, { translation: e.target.value })}
                />
              </div>
            </div>
          ))}
          {error && <div className="ed-error" role="alert">{nativeMessage(error)}</div>}
        </div>

        <div className="drawer-foot">
          <button className="btn sm" onClick={addRow} title={t("在末尾添加一行")}>
            <Icon name="plus" size={14} />
            {t("添加一行")}</button>
          <span className="spacer" />
          <button className="btn sm" onClick={requestClose}>
            {t("取消")}</button>
          <button className="btn sm primary" onClick={save} disabled={saving} title={t("保存修改")}>
            {saving ? <Icon name="spinner" size={14} className="spin" /> : <Icon name="check" size={14} />}
            {t("保存")}</button>
        </div>
      </aside>

      {confirmDiscard && (
        <Confirm
          title={t("放弃修改？")}
          message={t("你还有未保存的修改，关闭后将不会保留。")}
          confirmLabel={t("放弃")}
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