import { useMemo } from "react";

export default function useAvatar(clips) {
  return useMemo(() => {
    if (!Array.isArray(clips)) {
      return [];
    }
    return clips.map((clip) => ({
      clip_id: clip.clip_id,
      duration_ms: Number(clip.duration_ms ?? 600),
      nmm: clip.nmm ?? {},
      gloss: clip.gloss ?? ""
    }));
  }, [clips]);
}
