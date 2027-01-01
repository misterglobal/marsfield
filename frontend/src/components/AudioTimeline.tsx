'use client';

import { useRef, useState } from 'react';

export interface AudioAnalysis {
  duration: number;
  waveform: number[];
  bpm: number | null;
  beats: number[];
}

export function AudioTimeline({ url, analysis }: { url: string; analysis: AudioAnalysis }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [position, setPosition] = useState(0);
  const width = 960;
  const seek = (time: number) => {
    if (audio.current) audio.current.currentTime = time;
    setPosition(time);
  };
  return <div style={{ display: 'grid', gap: '0.6rem' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap' }}>
      <strong>Song waveform</strong>
      <span>{analysis.bpm ? `Estimated ${analysis.bpm} BPM` : 'Tempo unavailable'} · {analysis.duration.toFixed(1)}s</span>
    </div>
    <svg viewBox={`0 0 ${width} 100`} role="img" aria-label="Audio waveform with estimated beat markers" preserveAspectRatio="none"
      style={{ width: '100%', height: 100, background: '#171523', borderRadius: 8 }}>
      {analysis.waveform.map((peak, i) => <line key={i} x1={i * 4 + 2} x2={i * 4 + 2} y1={50 - peak * 42} y2={50 + peak * 42} stroke="#ac91ff" strokeWidth="3" />)}
      {analysis.beats.map((beat, i) => <line key={i} x1={beat / analysis.duration * width} x2={beat / analysis.duration * width} y1="0" y2="100" stroke="#f5b94c" opacity="0.55" />)}
      <line x1={position / analysis.duration * width} x2={position / analysis.duration * width} y1="0" y2="100" stroke="white" strokeWidth="3" />
    </svg>
    <input aria-label="Seek soundtrack" type="range" min={0} max={analysis.duration} step={0.01} value={position} onChange={(event) => seek(Number(event.target.value))} />
    <audio ref={audio} controls src={url} onTimeUpdate={(event) => setPosition(event.currentTarget.currentTime)} />
    <small>Gold lines show estimated beats. Check the timing against the song before cutting.</small>
  </div>;
}
