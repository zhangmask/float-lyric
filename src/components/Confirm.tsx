import { t } from "../lib/i18n";
import { useId } from 'react';

interface Props {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  secondaryLabel?: string;
  onSecondary?: () => void;
  onCancel: () => void;
  onConfirm: () => void;
}

export function Confirm({ title, message, confirmLabel = t("确定"), danger = false, secondaryLabel, onSecondary, onCancel, onConfirm }: Props) {

  const descriptionId = useId();
  return (
    <div
      className="confirm-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="confirm" role="alertdialog" aria-modal="true" aria-label={title} aria-describedby={descriptionId}
        onKeyDown={(e) => {
          // Enter belongs to the focused button; the safe default is Cancel.
          if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCancel(); }
          if (e.key === 'Tab') {
            const buttons = e.currentTarget.querySelectorAll('button');
            const first = buttons[0], last = buttons[buttons.length - 1];
            if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
            if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
          }
        }}>
        <h3 className="confirm-title">{title}</h3>
        <p id={descriptionId} className="confirm-msg">{message}</p>
        <div className="confirm-actions">
          {secondaryLabel && onSecondary && <button className="confirm-config" onClick={onSecondary}>{secondaryLabel}</button>}
          <button className="btn sm" onClick={onCancel} autoFocus>
            {t("取消")}</button>
          <button className={`btn sm ${danger ? 'danger' : 'primary'}`} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}