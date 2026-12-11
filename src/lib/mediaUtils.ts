/**
 * Media URL utility functions.
 *
 * The project uses Cloudflare R2 for all media storage.
 * R2 serves plain static URLs — no on-the-fly transforms.
 * These functions are pass-through: they return the URL unchanged.
 *
 * The functions are kept for call-site compatibility only.
 * No side-effects, no external dependencies.
 */

const rawBackend = process.env.EXPO_PUBLIC_BACKEND_URL || '';
const effectiveBackend = (!rawBackend || rawBackend.includes('loveworld-singers-backend.vercel.app'))
  ? 'https://rehearsalhub-api-production-6a17.up.railway.app'
  : rawBackend;
const BACKEND_BASE = effectiveBackend.replace(/\/+$/, '').replace(/\/api$/, '');

export function resolveMediaUrl(url: string | null | undefined): string {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  // Relative upload paths → proxy through Railway API
  if (trimmed.startsWith('/upload/file') || trimmed.startsWith('upload/file')) {
    const cleanPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
    return `${BACKEND_BASE}${cleanPath}`;
  }
  // R2 public URLs and all other absolute URLs → serve directly (do NOT reroute through Railway)
  return trimmed;
}

export function optimizeImage(
  url: string | null | undefined,
  _opts?: { width?: number; quality?: number }
): string {
  return resolveMediaUrl(url);
}

export function thumbnailImage(url: string | null | undefined): string {
  return resolveMediaUrl(url);
}

export function bannerImage(url: string | null | undefined): string {
  return resolveMediaUrl(url);
}

export function optimizeAudio(url: string | null | undefined): string {
  return resolveMediaUrl(url);
}

export function isPlayableAudioUrl(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  return (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('file://') ||
    trimmed.startsWith('/')
  );
}

/**
 * Resolves the primary playable audio URL for any song record,
 * scanning all known schema variants (audioUrl, audioFile, audioUrls.full, stems, etc.)
 * and ignoring internal metadata flags like "unheard" or "zone-001".
 */
export function resolveSongAudioUrl(song: any): string {
  if (!song) return '';
  if (typeof song === 'string') return isPlayableAudioUrl(song) ? song.trim() : '';

  const audioUrls = song.audioUrls || song.audio_urls || {};
  const candidates = [
    song.audioUrl,
    song.audio_url,
    song.audioFile,
    song.audio_file,
    song.url,
    audioUrls.full,
    audioUrls.main,
    audioUrls.master,
    audioUrls.lead,
    audioUrls.soprano,
    audioUrls.tenor,
    audioUrls.alto,
  ];

  const primary = candidates.find(isPlayableAudioUrl);
  if (primary) {
    return primary.trim();
  }

  if (typeof audioUrls === 'object' && audioUrls !== null) {
    const candidate = Object.entries(audioUrls).find(
      ([k, u]) => !k.startsWith('_') && isPlayableAudioUrl(u)
    );
    if (candidate) return (candidate[1] as string).trim();
  }

  return '';
}

/**
 * Resolves all vocal and instrumental stems into a unified map.
 */
export function resolveSongAudioUrls(song: any): Record<string, string> {
  if (!song) return {};
  const rawUrls: Record<string, any> = {};

  if (song.audioUrls && typeof song.audioUrls === 'object' && !Array.isArray(song.audioUrls)) {
    Object.assign(rawUrls, song.audioUrls);
  }
  if (song.audio_urls && typeof song.audio_urls === 'object' && !Array.isArray(song.audio_urls)) {
    Object.assign(rawUrls, song.audio_urls);
  }

  if (song.sopranoUrl || song.soprano_url) rawUrls.soprano = song.sopranoUrl || song.soprano_url;
  if (song.altoUrl || song.alto_url) rawUrls.alto = song.altoUrl || song.alto_url;
  if (song.tenorUrl || song.tenor_url) rawUrls.tenor = song.tenorUrl || song.tenor_url;
  if (song.bassUrl || song.bass_url) rawUrls.bass = song.bassUrl || song.bass_url;
  if (song.leadVocalUrl || song.lead_vocal_url) rawUrls.lead = song.leadVocalUrl || song.lead_vocal_url;
  if (song.instrumentalUrl || song.instrumental_url) rawUrls.instrumental = song.instrumentalUrl || song.instrumental_url;

  const primary = resolveSongAudioUrl(song);
  if (primary && !rawUrls.full) {
    rawUrls.full = primary;
  }

  const cleanUrls: Record<string, string> = {};
  for (const [key, val] of Object.entries(rawUrls)) {
    if (
      !key.startsWith('_') &&
      typeof val === 'string' &&
      val.trim().length > 0 &&
      (val.startsWith('http://') || val.startsWith('https://') || val.startsWith('file://') || val.startsWith('/'))
    ) {
      cleanUrls[key] = val;
    }
  }

  return cleanUrls;
}

