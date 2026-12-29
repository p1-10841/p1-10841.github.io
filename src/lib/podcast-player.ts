import { playbackRate, seekTo } from './podcasts.mjs';

const cards = [...document.querySelectorAll<HTMLElement>('[data-podcast-player]')];
const players = cards.map(card => card.querySelector<HTMLAudioElement>('audio')!);
cards.forEach((card, i) => {
  const audio = players[i];
  const controls = card.querySelector<HTMLElement>('.podcast-controls')!;
  const chapters = card.querySelector<HTMLElement>('.podcast-chapters');
  controls.hidden = false;
  if (chapters) chapters.hidden = false;
  const seek = (amount: number) => {
    const position = seekTo(audio.currentTime, audio.duration, amount);
    if (position !== null) audio.currentTime = position;
  };
  const jumps = [...card.querySelectorAll<HTMLButtonElement>('[data-seek], [data-chapter]')];
  const playable = () => jumps.forEach(button => { button.disabled = !Number.isFinite(audio.duration) || audio.duration <= 0; });
  playable();
  audio.addEventListener('loadedmetadata', playable);
  audio.addEventListener('durationchange', playable);
  for (const button of card.querySelectorAll<HTMLButtonElement>('[data-seek]')) {
    button.addEventListener('click', () => seek(Number(button.dataset.seek)));
  }
  for (const button of card.querySelectorAll<HTMLButtonElement>('[data-chapter]')) {
    button.addEventListener('click', () => seek(Number(button.dataset.chapter) - audio.currentTime));
  }
  const speed = card.querySelector<HTMLSelectElement>('[data-speed]')!;
  speed.addEventListener('change', () => {
    const rate = playbackRate(speed.value);
    if (rate !== null) audio.playbackRate = rate;
  });
  audio.addEventListener('ratechange', () => { speed.value = String(audio.playbackRate); });
  audio.addEventListener('play', () => players.forEach(other => { if (other !== audio) other.pause(); }));
});
