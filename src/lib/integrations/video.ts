import crypto from 'crypto';
import type { provider_video } from '@prisma/client';

export interface VideoMeetingResult {
  url_meeting: string;
  id_meeting_esterno: string;
}

export async function createVideoMeetingWithRetry(
  params: {
    provider: provider_video;
    incaricoId: number;
    titolo: string;
    dataOraInizio: Date;
    durataMinuti: number;
  },
  maxRetries = 3
): Promise<VideoMeetingResult> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const providerMode = process.env.VIDEO_API_PROVIDER || 'mock';
      if (providerMode === 'mock') {
        const shortId = crypto.randomBytes(5).toString('hex');
        if (params.provider === 'zoom') {
          const zoomCode = `${100 + params.incaricoId}${shortId.slice(0, 6)}`;
          return {
            id_meeting_esterno: `zoom_${zoomCode}`,
            url_meeting: `https://zoom.local.linguadesk/j/${zoomCode}`,
          };
        }
        const meetSlug = `${shortId.slice(0, 3)}-${shortId.slice(3, 7)}-${shortId.slice(7, 10)}`;
        return {
          id_meeting_esterno: `gmeet_${meetSlug}`,
          url_meeting: `https://meet.local.linguadesk/${meetSlug}`,
        };
      }
      throw new Error(`Provider video non configurato: ${providerMode}`);
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries) {
        await new Promise((res) => setTimeout(res, 50 * Math.pow(2, attempt - 1)));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Errore creazione stanza video');
}
