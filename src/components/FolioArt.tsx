import { t, getUiLocale } from "../lib/i18n";
import { useState } from 'react';
import { BrandMark } from './Brand';
import fallbackCover from '../assets/folio-fallback.webp';

export function FolioBrand() {
  return <div className="folio-brand" aria-label="FloatLyric">
    <BrandMark size={30} />
    <span>FloatLyric {getUiLocale().startsWith('zh')&&<b lang={getUiLocale()}>{getUiLocale()==='zh-Hant'?'浮詞':'浮词'}</b>}</span>
  </div>;
}

/** Locally embedded artwork or an original, bundled sleeve. No network lookup. */
export function RecordArt({ src }: { src: string | null }) {
  const [failed, setFailed] = useState<string | null>(null);
  const embedded = !!src && failed !== src;
  return <figure className="folio-sleeve">
    <img className="folio-cover" src={embedded ? src : fallbackCover}
    alt={embedded ? t("当前曲目的内嵌封面") : t("浮词默认封面")} draggable={false}
    onError={embedded ? () => setFailed(src) : undefined} />
    {!embedded && <figcaption title={t("未找到可用的内嵌封面，显示浮词原创默认封套")}>{t("默认封套")}</figcaption>}
  </figure>;
}
