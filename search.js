// Song search on Wikimedia Commons: freely licensed MIDI files only.
import { parseMidi } from './importers.js';

const API = 'https://commons.wikimedia.org/w/api.php';
const FILES = 'https://upload.wikimedia.org/';
const MAX = 1e6;
const plain = (html) => String(html || '').replace(/<[^>]*>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
export const cleanTitle = (t) => String(t).replace(/^File:/, '').replace(/\.(midi?|MIDI?)$/, '').replace(/_/g, ' ').replace(/[\[\]]/g, '').trim().slice(0, 60);

export function toResults(json) {
  return Object.values(json?.query?.pages || {})
    .sort((a, b) => a.index - b.index)
    .map((p) => {
      const info = p.imageinfo?.[0];
      return info && { title: cleanTitle(p.title), url: info.url, size: info.size,
        license: plain(info.extmetadata?.LicenseShortName?.value), artist: plain(info.extmetadata?.Artist?.value) };
    })
    .filter((r) => r && r.size > 200 && r.size <= MAX && r.url.startsWith(FILES));
}

export async function searchOnline(term, signal) {
  const params = new URLSearchParams({ action: 'query', generator: 'search', gsrsearch: `filemime:audio/midi ${term}`,
    gsrnamespace: '6', gsrlimit: '20', prop: 'imageinfo', iiprop: 'url|size|extmetadata',
    iiextmetadatafilter: 'LicenseShortName|Artist', format: 'json', origin: '*' });
  const res = await fetch(`${API}?${params}`, { signal });
  if (!res.ok) throw new Error('The song search is not answering. Try again in a moment.');
  return toResults(await res.json());
}

export async function fetchSong(result) {
  if (!result.url.startsWith(FILES)) throw new Error('Unexpected file address.');
  const res = await fetch(result.url);
  if (!res.ok) throw new Error('The file could not be downloaded.');
  const buf = await res.arrayBuffer();
  if (buf.byteLength > MAX) throw new Error('This file is too large.');
  const song = parseMidi(buf);
  song.title = result.title;
  song.source = ['Wikimedia Commons', result.artist, result.license].filter(Boolean).join(', ');
  return song;
}
