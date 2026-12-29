// Public export only. Never read or synchronize Ascolta, private storage or draft metadata.
const required = ['id','title','sourceTitle','author','sourceUrl','date','duration','summary','audioUrl','approved','releasedAt'];
const allowed = new Set([...required,'chapters']);
const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const audioRoot = '/podcast/audio/';
const rates = [0.75, 1, 1.25, 1.5, 1.75, 2];
const plainText = (value) => typeof value === 'string' && value.trim().length > 0 && value === value.trim() && !/[\u0000-\u001f\u007f]/.test(value);
function dateValid(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
function releaseValid(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().replace('.000Z','Z') === value;
}
function publicSource(value) {
  if (typeof value !== 'string' || value !== value.trim() || /[\u0000-\u0020\\]/.test(value)) return false;
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.username && !u.password && !u.port && !u.search && !u.hash &&
      /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(u.hostname) && /[a-z]/i.test(u.hostname.split('.').at(-1)) &&
      !/(^|\.)(localhost|local|internal|test|invalid|chatgpt\.site|r2\.dev|r2\.cloudflarestorage\.com)$/i.test(u.hostname);
  } catch { return false; }
}
const fail = (index, field) => { throw new Error('Invalid public podcast entry ' + index + ': ' + field); };

export function validatePodcasts(input) {
  if (!Array.isArray(input)) throw new Error('Public podcast catalogue must be an array');
  const ids = new Set();
  return input.map((row, i) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) fail(i,'object');
    if (Object.keys(row).some(k => !allowed.has(k))) fail(i,'unexpected field');
    if (required.some(k => !Object.hasOwn(row,k))) fail(i,'required field');
    if (row.approved !== true) fail(i,'explicit release approval');
    if (typeof row.id !== 'string' || !idPattern.test(row.id) || ids.has(row.id)) fail(i,'unique id');
    ids.add(row.id);
    for (const k of ['title','sourceTitle','author','summary']) if (!plainText(row[k])) fail(i,k);
    if (!publicSource(row.sourceUrl)) fail(i,'original public HTTPS source');
    if (!dateValid(row.date)) fail(i,'date');
    if (!releaseValid(row.releasedAt)) fail(i,'releasedAt UTC timestamp');
    if (!Number.isInteger(row.duration) || row.duration < 1) fail(i,'duration seconds');
    if (row.audioUrl !== audioRoot + row.id + '.mp3') fail(i,'same-origin approved MP3 path');
    if (Object.hasOwn(row,'chapters')) {
      if (!Array.isArray(row.chapters)) fail(i,'chapters array');
      let last = -1;
      for (const chapter of row.chapters) {
        if (!chapter || Object.getPrototypeOf(chapter) !== Object.prototype ||
            Object.keys(chapter).length !== 2 || !Object.hasOwn(chapter,'title') ||
            !Object.hasOwn(chapter,'start') || !plainText(chapter.title) ||
            !Number.isInteger(chapter.start) || chapter.start <= last || chapter.start >= row.duration) fail(i,'chapter title and ordered seconds');
        last = chapter.start;
      }
    }
    return row;
  }).sort((a,b) => b.releasedAt.localeCompare(a.releasedAt) || a.id.localeCompare(b.id));
}

export function formatTime(s) {
  const secs = Math.max(0, Math.floor(s));
  return Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2,'0');
}

export function seekTo(current, duration, amount) {
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(current) || !Number.isFinite(amount)) return null;
  return Math.max(0, Math.min(duration, current + amount));
}

export function playbackRate(value) {
  const speed = Number(value);
  return rates.includes(speed) ? speed : null;
}
export { rates };
