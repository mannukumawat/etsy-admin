import type { MediaAsset } from '@/types';

/** A product can carry this many videos (photos have their own cap of 20). Mirrors the backend constant. */
export const MAX_PRODUCT_VIDEOS = 2;
export const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'] as const;
export const VIDEO_ACCEPT = VIDEO_TYPES.join(',');
/** Hard client-side ceiling (Cloudinary limit). The API enforces the stricter limit of the active storage (25 MB when bytes live in the database). */
export const MAX_VIDEO_MB = 50;

export type GalleryVideo = { mediaId: string; position: number; posterMediaId: string | null };
export type GalleryEntry = { kind: 'image'; mediaId: string } | { kind: 'video'; mediaId: string };

export function isVideoMime(mimeType: string | null | undefined): boolean {
  return !!mimeType && mimeType.startsWith('video/');
}

export function isVideoAsset(asset: Pick<MediaAsset, 'mimeType'> | undefined | null): boolean {
  return isVideoMime(asset?.mimeType);
}

/** Message for a file that cannot be uploaded as a product video, or null when it looks fine. */
export function videoFileError(file: { name: string; type: string; size: number }): string | null {
  if (!(VIDEO_TYPES as readonly string[]).includes(file.type)) return `${file.name}: use an MP4, WebM or MOV video.`;
  if (file.size <= 0) return `${file.name}: the file is empty.`;
  if (file.size > MAX_VIDEO_MB * 1024 * 1024) return `${file.name}: videos must be ${MAX_VIDEO_MB} MB or smaller.`;
  return null;
}

/**
 * The combined gallery order: photos keep their order, and each video sits at index `position`
 * of the combined list (clamped, ties broken by the video's own order). This is exactly how the storefront builds it.
 */
export function galleryOrder(imageIds: string[], videos: GalleryVideo[]): GalleryEntry[] {
  const out: GalleryEntry[] = imageIds.map((mediaId) => ({ kind: 'image', mediaId }));
  [...videos]
    .sort((a, b) => a.position - b.position)
    .forEach((video) => out.splice(Math.min(Math.max(video.position, 0), out.length), 0, { kind: 'video', mediaId: video.mediaId }));
  return out;
}

/** Re-numbers the videos so each `position` equals its real index in the combined gallery (keeps saved data tidy). */
export function normalizeVideoPositions(imageIds: string[], videos: GalleryVideo[]): GalleryVideo[] {
  const order = galleryOrder(imageIds, videos);
  return videos.map((video) => ({ ...video, position: order.findIndex((entry) => entry.kind === 'video' && entry.mediaId === video.mediaId) }));
}

/** Moves one video up (-1) or down (+1) in the combined gallery; returns the new, normalized video list. */
export function moveVideoInGallery(imageIds: string[], videos: GalleryVideo[], mediaId: string, delta: -1 | 1): GalleryVideo[] {
  const order = galleryOrder(imageIds, videos);
  const from = order.findIndex((entry) => entry.kind === 'video' && entry.mediaId === mediaId);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= order.length) return normalizeVideoPositions(imageIds, videos);
  const [entry] = order.splice(from, 1);
  order.splice(to, 0, entry);
  return videos.map((video) => ({ ...video, position: order.findIndex((e) => e.kind === 'video' && e.mediaId === video.mediaId) }));
}

/** Best-effort still frame (JPEG blob) from a local video file, via a <video> element + canvas. Resolves null when the browser cannot decode it. */
export function captureVideoPoster(file: File): Promise<{ blob: Blob; width: number; height: number } | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    const done = (result: { blob: Blob; width: number; height: number } | null) => {
      URL.revokeObjectURL(url);
      resolve(result);
    };
    video.muted = true;
    video.preload = 'metadata';
    video.playsInline = true;
    video.onerror = () => done(null);
    video.onloadedmetadata = () => {
      video.currentTime = Math.min(0.5, Math.max(0, (video.duration || 1) / 4));
    };
    video.onseeked = () => {
      const width = video.videoWidth;
      const height = video.videoHeight;
      if (!width || !height) return done(null);
      const scale = Math.min(1, 960 / width);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      const context = canvas.getContext('2d');
      if (!context) return done(null);
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => done(blob ? { blob, width: canvas.width, height: canvas.height } : null), 'image/jpeg', 0.82);
    };
    video.src = url;
    window.setTimeout(() => done(null), 8000);
  });
}
