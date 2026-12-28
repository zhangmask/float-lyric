import type { PlaybackState } from './types';
import { EMPTY_PLAYBACK } from './playbackPreferences';

type Urgency='tick'|'seek'|'now';
const same=(a:PlaybackState,b:PlaybackState)=>a.trackId===b.trackId&&a.positionMs===b.positionMs;
/** Serialize atomic native saves. During playback checkpoint at most every
 * four seconds; seek uses trailing debounce; pause/track change/normal close
 * flush the newest exact time. Old slow writes never land after new ones. */
export class PlaybackMemory {
  private latest:PlaybackState={...EMPTY_PLAYBACK};
  private saved:PlaybackState={...EMPTY_PLAYBACK};
  private enabled=false;
  private ready=false;
  private timer:ReturnType<typeof setTimeout>|null=null;
  private pending:Promise<void>|null=null;
  private lastWrite=0;
  constructor(private readonly write:(p:PlaybackState)=>Promise<PlaybackState>, private readonly onError:(e:unknown)=>void) {}
  seed(saved:PlaybackState,enabled:boolean){this.saved={...saved};this.latest={...saved};this.ready=true;this.enabled=enabled;if(!enabled)void this.flush();}
  configure(enabled:boolean){if(!this.ready||enabled===this.enabled)return;this.enabled=enabled;void this.flush();}
  record(state:PlaybackState,urgency:Urgency='tick'){
    this.latest={...state};if(!this.ready||!this.enabled)return;
    if(urgency==='now'){void this.flush();return;}
    if(urgency==='seek')this.clearTimer();
    if(this.timer===null&&!same(this.latest,this.saved)){
      const delay=urgency==='seek'?300:Math.max(0,4000-(Date.now()-this.lastWrite));
      this.timer=setTimeout(()=>{this.timer=null;void this.flush();},delay);
    }
  }
  private clearTimer(){if(this.timer!==null)clearTimeout(this.timer);this.timer=null;}
  async flush():Promise<void>{
    this.clearTimer();if(!this.ready)return;
    if(this.pending){await this.pending;}
    const snapshot=this.enabled?{...this.latest}:{...EMPTY_PLAYBACK};
    if(same(snapshot,this.saved))return;
    if(this.pending){return this.flush();}
    const run=(async()=>{
      try{const result=await this.write(snapshot);this.saved={...result};this.lastWrite=Date.now();}
      catch(e){this.lastWrite=Date.now();this.onError(e);}
    })();
    this.pending=run;
    try{await run;}finally{if(this.pending===run)this.pending=null;}
  }
  stop(){this.clearTimer();}
}
