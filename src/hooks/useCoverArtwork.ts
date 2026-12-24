import { useEffect, useState } from 'react';
import { getSongArtwork } from '../lib/api';
import { createCoverLoader, EMPTY_COVER, type CoverArtwork } from '../lib/artwork';

const loadCover = createCoverLoader(getSongArtwork);

export function useCoverArtwork(songId: string | null): CoverArtwork {
  const [loaded, setLoaded] = useState<{ id: string; cover: CoverArtwork } | null>(null);
  useEffect(() => {
    let active = true;
    if (songId) {
      void loadCover(songId, () => active).then(cover => {
        if (active) setLoaded({ id: songId, cover });
      });
    }
    return () => { active = false; };
  }, [songId]);
  // Effects run after paint; key the render as well, so not even a single frame
  // shows the last song's artwork (or color) next to a new title.
  return loaded && loaded.id === songId ? loaded.cover : EMPTY_COVER;
}
