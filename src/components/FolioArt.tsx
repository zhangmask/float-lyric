import { useState } from 'react';
import { BrandMark } from './Brand';
import fallbackCover from '../assets/folio-fallback.webp';

export function FolioBrand() {
  return <div className="folio-brand" aria-label="FloatLyric 浮词">
    <BrandMark size={30} />
    <span>FloatLyric <b lang="zh-CN">浮词</b></span>
  </div>;
}

/** Locally embedded artwork or an original, bundled sleeve. No network lookup. */
export function RecordArt({ src }: { src: string | null }) {
  const [failed, setFailed] = useState<string | null>(null);
  const embedded = !!src && failed !== src;
  return <figure className="folio-sleeve">
    <img className="folio-cover" src={embedded ? src : fallbackCover}
    alt={embedded ? '当前曲目的内嵌封面' : '浮词默认封面'} draggable={false}
    onError={embedded ? () => setFailed(src) : undefined} />
    {!embedded && <figcaption title="未找到可用的内嵌封面，显示浮词原创默认封套">默认封套</figcaption>}
  </figure>;
}
