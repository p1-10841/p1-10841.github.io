import { playbackRate, seekTo, formatTime } from './podcasts.mjs';

const player = document.querySelector<HTMLElement>('[data-podcast-player]');
if (player) {
  const audio = player.querySelector<HTMLAudioElement>('[data-audio]')!;
  const play = player.querySelector<HTMLButtonElement>('[data-play]')!;
  const progress = player.querySelector<HTMLInputElement>('[data-progress]')!;
  const elapsed = player.querySelector<HTMLElement>('[data-elapsed]')!;
  const duration = player.querySelector<HTMLElement>('[data-duration]')!;
  const speed = player.querySelector<HTMLSelectElement>('[data-speed]')!;
  const jumps = [...player.querySelectorAll<HTMLButtonElement>('[data-seek]')];
  const title = player.querySelector<HTMLElement>('[data-episode-title]')!;
  const meta = player.querySelector<HTMLElement>('[data-episode-meta]')!;
  const details = player.querySelector<HTMLElement>('[data-episode-details]')!;
  const summary = player.querySelector<HTMLElement>('[data-episode-summary]')!;
  const source = player.querySelector<HTMLAnchorElement>('[data-episode-source]')!;
  const sourceTitle = player.querySelector<HTMLElement>('[data-source-title]')!;
  const download = player.querySelector<HTMLAnchorElement>('[data-episode-download]')!;
  const chapters = player.querySelector<HTMLElement>('[data-chapters]')!;
  const chapterList = player.querySelector<HTMLElement>('[data-chapter-list]')!;
  const error = player.querySelector<HTMLElement>('[data-error]')!;
  const tracks = [...document.querySelectorAll<HTMLButtonElement>('[data-podcast-select]')];
  interface Episode { id:string; title:string; displayDate:string; author:string; sourceTitle:string; sourceUrl:string; audioUrl:string; duration:number; summary:string; chapters?: {title:string;start:number}[] }
  let current: Episode | null = null;
  let generation = 0;
  let rate = 1;
  let chapterButtons: HTMLButtonElement[] = [];
  const ready = () => current !== null && Number.isFinite(audio.duration) && audio.duration > 0;
  const total = () => ready() ? audio.duration : current?.duration ?? 0;
  const display = () => {
    const secs = current ? Math.max(0, Math.min(total(), audio.currentTime || 0)) : 0;
    progress.max = String(Math.max(1, total()));
    progress.value = String(secs);
    progress.style.setProperty('--played', (total() ? secs / total() * 100 : 0) + '%');
    elapsed.textContent = formatTime(secs);
    duration.textContent = formatTime(total());
    progress.setAttribute('aria-valuetext', formatTime(secs) + ' / ' + formatTime(total()));
    progress.disabled = !ready();
    for (const button of [...jumps, ...chapterButtons]) button.disabled = !ready();
  };
  const playing = () => {
    const on = current !== null && !audio.paused && !audio.ended;
    player.classList.toggle('is-playing', on);
    const label = on ? player.dataset.pauseLabel! : player.dataset.playLabel!;
    play.setAttribute('aria-label', label);
    play.title = label;
  };
  const showError = () => { error.hidden = false; error.textContent = player.dataset.errorLabel!; };
  const seek = (by: number) => {
    if (!ready()) return;
    const target = seekTo(audio.currentTime, audio.duration, by);
    if (target !== null) { audio.currentTime = target; display(); }
  };
  function choose(button: HTMLButtonElement) {
    const next = JSON.parse(button.dataset.episode!) as Episode;
    if (current?.id === next.id) return;
    generation++;
    audio.pause();
    current = next;
    error.hidden = true;
    title.textContent = next.title;
    title.lang = 'it';
    meta.textContent = next.displayDate + ' · ' + next.author;
    meta.hidden = false;
    summary.textContent = next.summary;
    source.href = next.sourceUrl;
    source.title = next.sourceTitle;
    sourceTitle.textContent = '· ' + next.sourceTitle;
    download.href = next.audioUrl;
    details.hidden = false;
    chapterList.replaceChildren();
    chapterButtons = [];
    for (const chapter of next.chapters ?? []) {
      const row = document.createElement('li');
      const control = document.createElement('button');
      control.type = 'button';
      control.textContent = formatTime(chapter.start) + ' · ' + chapter.title;
      control.disabled = true;
      control.addEventListener('click', () => seek(chapter.start - audio.currentTime));
      row.append(control);
      chapterList.append(row);
      chapterButtons.push(control);
    }
    chapters.hidden = !chapterButtons.length;
    tracks.forEach(track => track === button ? track.setAttribute('aria-current','true') : track.removeAttribute('aria-current'));
    audio.src = next.audioUrl;
    audio.load();
    audio.playbackRate = rate;
    play.disabled = false;
    speed.disabled = false;
    display();
    playing();
  }
  play.addEventListener('click', async () => {
    if (!current) return;
    if (!audio.paused && !audio.ended) { audio.pause(); return; }
    const selected = generation;
    error.hidden = true;
    try { await audio.play(); } catch { if (selected === generation) { showError(); playing(); } }
  });
  for (const button of jumps) button.addEventListener('click', () => seek(Number(button.dataset.seek)));
  progress.addEventListener('input', () => seek(Number(progress.value) - audio.currentTime));
  speed.addEventListener('change', () => {
    const value = playbackRate(speed.value);
    if (value !== null && current) { rate = value; audio.playbackRate = rate; }
  });
  audio.addEventListener('ratechange', () => { speed.value = String(audio.playbackRate); });
  audio.addEventListener('loadedmetadata', () => { audio.playbackRate = rate; display(); });
  for (const name of ['durationchange','timeupdate','seeking','seeked','emptied']) audio.addEventListener(name, display);
  for (const name of ['play','pause','ended']) audio.addEventListener(name, playing);
  audio.addEventListener('error', () => { if (current) { showError(); display(); playing(); } });
  for (const button of tracks) {
    button.disabled = false;
    button.addEventListener('click', () => choose(button));
  }
  if (tracks.length) choose(tracks[0]);
  else { display(); playing(); }
}
