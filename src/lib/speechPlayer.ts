// One app-wide voice channel: a newer request always silences older audio,
// including audio whose synthesis was still in flight when the new request started.
let currentAudio: HTMLAudioElement | null = null;
let generation = 0;

function silenceCurrent() {
  if (currentAudio) {
    currentAudio.pause();
    currentAudio = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

export function beginSpeech(): number {
  generation += 1;
  silenceCurrent();
  return generation;
}

export function isCurrentSpeech(token: number): boolean {
  return token === generation;
}

export function stopAllSpeech() {
  generation += 1;
  silenceCurrent();
}

export async function playExclusive(audio: HTMLAudioElement, token: number): Promise<boolean> {
  if (!isCurrentSpeech(token)) return false;
  silenceCurrent();
  currentAudio = audio;
  const release = () => {
    if (currentAudio === audio) currentAudio = null;
  };
  audio.addEventListener('ended', release);
  audio.addEventListener('error', release);
  await audio.play();
  return true;
}
