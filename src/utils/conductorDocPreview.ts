import { Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';

/**
 * Extracts a Conductor's Guide document URL from a song/track object.
 * Checks explicit `conductorDocUrl`, `audioUrls._conductorDocUrl`, or any
 * http(s) URL embedded inside `conductorGuide` / `solfa` / `solfas`.
 */
export function getConductorDocUrl(track: any): string | null {
  if (!track || typeof track !== 'object') return null;

  const explicit =
    track.conductorDocUrl ||
    track.audioUrls?._conductorDocUrl ||
    track.audio_urls?._conductorDocUrl ||
    '';

  if (typeof explicit === 'string' && explicit.trim().startsWith('http')) {
    return explicit.trim();
  }

  const candidateText =
    track.conductorGuide ||
    track.solfa ||
    track.solfas ||
    '';

  if (typeof candidateText === 'string' && candidateText.includes('http')) {
    const match = candidateText.match(/https?:\/\/[^\s"'<>]+/i);
    if (match && match[0]) {
      return match[0].replace(/[.,;)\]]+$/, '');
    }
  }

  return null;
}

/**
 * Formats a document URL so it can be previewed inline inside the in-app web viewer
 * rather than triggering a raw binary file download on mobile devices.
 */
export function getPreviewableDocUrl(rawUrl: string): string {
  const cleanUrl = (rawUrl || '').trim();
  if (!cleanUrl) return '';

  // Convert Google Docs / Sheets / Slides / Drive /edit or /view links to /preview
  // so it opens as an inline read-only document preview instead of launching external Docs editor
  if (
    cleanUrl.includes('docs.google.com/') ||
    cleanUrl.includes('drive.google.com/')
  ) {
    return cleanUrl.replace(/\/(edit|view)(\?.*|#.*|$)/i, '/preview');
  }

  const lower = cleanUrl.split('?')[0].toLowerCase();
  const isOfficeDoc =
    lower.endsWith('.doc') ||
    lower.endsWith('.docx') ||
    lower.endsWith('.ppt') ||
    lower.endsWith('.pptx') ||
    lower.endsWith('.xls') ||
    lower.endsWith('.xlsx');
  const isPdf = lower.endsWith('.pdf');

  // Office documents (and raw PDFs on Android) render inline via Google Docs Viewer
  if (isOfficeDoc || (isPdf && Platform.OS === 'android')) {
    return `https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(cleanUrl)}`;
  }

  return cleanUrl;
}

/**
 * Opens the document in an in-app web preview sheet without leaving the app.
 */
export async function openConductorDocPreview(rawUrl: string): Promise<void> {
  const previewUrl = getPreviewableDocUrl(rawUrl);
  if (!previewUrl) return;

  try {
    await WebBrowser.openBrowserAsync(previewUrl, {
      presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
      dismissButtonStyle: 'close',
      createTask: false,
      useProxyActivity: false,
      showInRecents: false,
      showTitle: true,
      toolbarColor: '#120924',
      secondaryToolbarColor: '#120924',
      controlsColor: '#a78bfa',
      enableBarCollapsing: true,
    });
  } catch (err) {
    console.warn('[openConductorDocPreview] Failed to open in-app preview:', err);
  }
}

