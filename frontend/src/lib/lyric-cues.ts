export interface LyricCue { time: number; lyric: string; duration: number }

// One timestamped lyric per line, for example 0:12 | Walking through the city.
export function parseLyricCues(text: string, trackDuration: number): LyricCue[] {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (!lines.length || lines.length > 20) throw new Error('Enter 1 to 20 timestamped lyric lines.');
  const cues = lines.map((line) => {
    const match = /^(\d{1,3}):([0-5]\d)(?:\.(\d{1,3}))?\s*\|\s*(.+)$/.exec(line);
    if (!match) throw new Error('Use one line per cue, such as 0:12 | Your lyric.');
    const time = Number(match[1]) * 60 + Number(`${match[2]}.${match[3] || '0'}`);
    if (time >= trackDuration) throw new Error('A cue is outside the soundtrack duration.');
    return { time, lyric: match[4].trim() };
  });
  if (cues.some((cue, i) => i > 0 && cue.time <= cues[i - 1].time)) throw new Error('Cue timestamps must increase.');
  return cues.map((cue, i) => ({ ...cue, duration: Math.max(1, Math.min(15, Math.round((cues[i + 1]?.time ?? Math.min(trackDuration, cue.time + 5)) - cue.time))) }));
}
