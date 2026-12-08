import { describe, expect, it } from 'vitest';
import { MAX_PRODUCT_VIDEOS, galleryOrder, isVideoMime, moveVideoInGallery, normalizeVideoPositions, videoFileError } from './video';

const v = (mediaId: string, position: number) => ({ mediaId, position, posterMediaId: null });

describe('video helpers', () => {
  it('detects video mime types and enforces 2 videos', () => {
    expect(MAX_PRODUCT_VIDEOS).toBe(2);
    expect(isVideoMime('video/mp4')).toBe(true);
    expect(isVideoMime('image/jpeg')).toBe(false);
    expect(isVideoMime(undefined)).toBe(false);
  });

  it('validates a video file before upload', () => {
    expect(videoFileError({ name: 'a.mp4', type: 'video/mp4', size: 1000 })).toBeNull();
    expect(videoFileError({ name: 'a.avi', type: 'video/x-msvideo', size: 1000 })).toMatch(/MP4, WebM or MOV/);
    expect(videoFileError({ name: 'a.mp4', type: 'video/mp4', size: 0 })).toMatch(/empty/);
    expect(videoFileError({ name: 'a.mp4', type: 'video/mp4', size: 51 * 1024 * 1024 })).toMatch(/50 MB/);
  });

  it('builds the combined gallery: videos sit at their position among the photos', () => {
    const order = galleryOrder(['i1', 'i2', 'i3'], [v('v1', 1), v('v2', 99)]);
    expect(order.map((e) => `${e.kind[0]}:${e.mediaId}`)).toEqual(['i:i1', 'v:v1', 'i:i2', 'i:i3', 'v:v2']);
    expect(galleryOrder([], [v('v1', 0)])).toEqual([{ kind: 'video', mediaId: 'v1' }]);
  });

  it('normalizes positions to real indexes', () => {
    expect(normalizeVideoPositions(['i1', 'i2'], [v('v1', 50), v('v2', 0)])).toEqual([v('v1', 3), v('v2', 0)]);
  });

  it('moves a video one step up or down and stays inside the gallery', () => {
    const images = ['i1', 'i2', 'i3'];
    expect(moveVideoInGallery(images, [v('v1', 0)], 'v1', 1)[0].position).toBe(1);
    expect(moveVideoInGallery(images, [v('v1', 1)], 'v1', -1)[0].position).toBe(0);
    expect(moveVideoInGallery(images, [v('v1', 0)], 'v1', -1)[0].position).toBe(0); // already first
    expect(moveVideoInGallery(images, [v('v1', 3)], 'v1', 1)[0].position).toBe(3); // already last
    const two = moveVideoInGallery(images, [v('v1', 0), v('v2', 1)], 'v2', -1);
    expect(galleryOrder(images, two).map((e) => e.mediaId)).toEqual(['v2', 'v1', 'i1', 'i2', 'i3']);
  });
});
