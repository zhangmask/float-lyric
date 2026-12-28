import { nativeMessage } from "../lib/i18n";
import type { JobProgress } from '../lib/types';

/** Slim inline progress strip shown above the lyrics while a job runs. */
export function JobInline({ job }: { job: JobProgress }) {
  const pct = Math.max(0, Math.min(100, Math.round(job.percent || 0)));
  return (
    <div className="job-inline" title={nativeMessage(job.message,'status')}>
      <span className="job-inline-msg">{nativeMessage(job.message,'status')}</span>
      <div className="job-bar">
        <i style={{ width: `${Math.max(4, pct)}%` }} />
      </div>
      <span className="job-pct">{pct}%</span>
    </div>
  );
}

/** Centered progress block shown while the first subtitle is being generated. */
export function JobStage({ job }: { job: JobProgress }) {
  const pct = Math.max(0, Math.min(100, Math.round(job.percent || 0)));
  return (
    <div
      className="job-stage"
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      title={nativeMessage(job.message,'status')}
    >
      <div className="job-stage-num">
        {pct}
        <span>%</span>
      </div>
      <div className="job-bar lg">
        <i style={{ width: `${Math.max(4, pct)}%` }} />
      </div>
      <p className="job-stage-msg">{nativeMessage(job.message,'status')}</p>
    </div>
  );
}