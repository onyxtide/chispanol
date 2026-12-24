export const MEDIA_BASE_URL =
  (import.meta.env.VITE_MEDIA_BASE_URL as string | undefined)?.replace(/\/+$/, '') ||
  'https://media.chispanol.com';

export function storyAudioUrl(levelId: string, storyNum: number): string {
  const nn = String(storyNum).padStart(2, '0');
  return `${MEDIA_BASE_URL}/audio/${levelId}/${nn}.mp3`;
}

export function storyImageUrl(levelId: string, storyNum: number): string {
  const nn = String(storyNum).padStart(2, '0');
  return `${MEDIA_BASE_URL}/img/${levelId}/${nn}.webp?v=3`;
}

export function dictShardUrl(file: string): string {
  const suffix = file.startsWith('chars-zh-') ? '?v=2' : '';
  return `${MEDIA_BASE_URL}/dict/${file}${suffix}`;
}

export function soundscapeUrl(fileRelPath: string): string {
  return `${MEDIA_BASE_URL}/${fileRelPath.replace(/^\/+/, '')}`;
}

export function levelCoverUrl(levelId: string): string {
  return `/covers/${levelId}.webp?v=2`;
}
