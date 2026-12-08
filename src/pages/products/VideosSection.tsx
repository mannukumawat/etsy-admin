import { useRef, useState } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import { ArrowDown, ArrowUp, Film, Trash2, Upload } from 'lucide-react';
import { MediaThumb } from '@/components/media/MediaThumb';
import { useMediaMap } from '@/components/media/MediaPicker';
import { Button, IconButton } from '@/components/ui/Button';
import { EmptyState, Notice } from '@/components/ui/Feedback';
import { Card } from '@/components/ui/Page';
import { invalidate } from '@/hooks/useQuery';
import { errorMessage } from '@/services/api';
import { mediaService } from '@/services/contentServices';
import { toast } from '@/store';
import { MAX_PRODUCT_VIDEOS, VIDEO_ACCEPT, captureVideoPoster, galleryOrder, moveVideoInGallery, normalizeVideoPositions, videoFileError } from '@/utils/video';
import type { ProductForm } from './ProductEditorPage';

/**
 * Product videos (up to 2) — second card of the Photo & Video tab. Videos live in one combined gallery order with the
 * photos (`position` = index in that list). A poster frame is captured in the browser (no server transcoding).
 */
export function VideosSection() {
  const { control, setValue } = useFormContext<ProductForm>();
  const videos = useWatch({ control, name: 'videos' }) ?? [];
  const images = useWatch({ control, name: 'images' }) ?? [];
  const { map } = useMediaMap();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const imageIds = images.map((i) => i.mediaId);
  const atCap = videos.length >= MAX_PRODUCT_VIDEOS;
  const order = galleryOrder(imageIds, videos);

  const commit = (next: ProductForm['videos']) => setValue('videos', next, { shouldDirty: true, shouldValidate: false });

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    setErrors([]);
    const problems: string[] = [];
    let current = [...videos];
    try {
      for (const file of Array.from(files)) {
        if (current.length >= MAX_PRODUCT_VIDEOS) {
          problems.push(`Only ${MAX_PRODUCT_VIDEOS} videos fit on a product — ${file.name} was skipped.`);
          continue;
        }
        const problem = videoFileError(file);
        if (problem) { problems.push(problem); continue; }
        try {
          const asset = await mediaService.uploadVideo(file, file.name.replace(/\.[^.]+$/, ''));
          // Poster: best effort. A failed frame grab or poster upload never blocks the video itself.
          let posterMediaId: string | null = null;
          const frame = await captureVideoPoster(file);
          if (frame) {
            try {
              const [poster] = await mediaService.add([{
                url: URL.createObjectURL(frame.blob), fileName: `${asset.fileName}-poster.jpg`, mimeType: 'image/jpeg', sizeBytes: frame.blob.size,
                width: frame.width, height: frame.height, alt: { en: '' },
              }]);
              posterMediaId = poster?.id ?? null;
            } catch { /* poster is optional */ }
          }
          current = normalizeVideoPositions(imageIds, [...current, { mediaId: asset.id, position: imageIds.length + current.length, posterMediaId }]);
          commit(current);
          invalidate('media');
        } catch (error) {
          problems.push(`${file.name}: ${errorMessage(error)}`);
        }
      }
      if (current.length > videos.length) toast(`${current.length - videos.length} video${current.length - videos.length === 1 ? '' : 's'} added to this product.`, 'success');
    } finally {
      setErrors(problems);
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  const remove = (mediaId: string) => commit(normalizeVideoPositions(imageIds, videos.filter((v) => v.mediaId !== mediaId)));
  const move = (mediaId: string, delta: -1 | 1) => commit(moveVideoInGallery(imageIds, videos, mediaId, delta));

  return (
    <Card
      className="min-w-0"
      title={`Videos (${videos.length}/${MAX_PRODUCT_VIDEOS})`}
      description="Optional. MP4, WebM or MOV. Videos never autoplay on the store; shoppers press play. Use the arrows to place a video among the photos."
      actions={
        <>
          <input ref={input} type="file" accept={VIDEO_ACCEPT} multiple className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void upload(e.target.files)} />
          <Button size="sm" variant="outline" loading={busy} disabled={atCap} title={atCap ? `At most ${MAX_PRODUCT_VIDEOS} videos per product.` : undefined} icon={<Upload className="h-4 w-4" aria-hidden />} onClick={() => input.current?.click()}>
            Add video
          </Button>
        </>
      }
    >
      {errors.map((e) => <p key={e} className="mb-2 text-[13px] text-red-700" role="alert">{e}</p>)}
      {videos.length === 0 ? (
        <EmptyState icon={<Film className="h-6 w-6" aria-hidden />} title="No videos yet" body="A short clip of the product in use helps shoppers decide." className="py-6" />
      ) : (
        <ol className="space-y-4">
          {videos.map((video) => {
            const asset = map.get(video.mediaId);
            const poster = video.posterMediaId ? map.get(video.posterMediaId) : undefined;
            const slot = order.findIndex((entry) => entry.kind === 'video' && entry.mediaId === video.mediaId);
            return (
              <li key={video.mediaId} className="flex flex-col gap-3 rounded-lg border border-sand-200 p-3 sm:flex-row">
                <div className="h-28 w-48 shrink-0 overflow-hidden rounded-md bg-black">
                  {asset
                    ? <video src={asset.url} poster={poster?.url} controls playsInline preload="metadata" className="h-full w-full object-contain" />
                    : <span className="flex h-full items-center justify-center text-xs text-red-300">Missing</span>}
                </div>
                <div className="min-w-0 flex-1 text-sm">
                  <p className="truncate font-medium text-ink">{asset?.fileName ?? 'Video'}</p>
                  <p className="text-xs text-ink-muted">
                    Shows as #{slot + 1} of {order.length} in the gallery{asset ? ` · ${(asset.sizeBytes / (1024 * 1024)).toFixed(1)} MB` : ''}{video.posterMediaId ? ' · poster frame saved' : ' · no poster frame'}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1 sm:flex-col">
                  <IconButton size="sm" label={`Move video up in the gallery`} disabled={slot <= 0} onClick={() => move(video.mediaId, -1)}>
                    <ArrowUp className="h-4 w-4" aria-hidden />
                  </IconButton>
                  <IconButton size="sm" label={`Move video down in the gallery`} disabled={slot >= order.length - 1} onClick={() => move(video.mediaId, 1)}>
                    <ArrowDown className="h-4 w-4" aria-hidden />
                  </IconButton>
                  <IconButton size="sm" label="Remove video" onClick={() => remove(video.mediaId)}>
                    <Trash2 className="h-4 w-4 text-red-700" aria-hidden />
                  </IconButton>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {order.length > 1 && videos.length > 0 && (
        <div className="mt-4">
          <p className="mb-1 text-xs font-medium text-ink-muted">Gallery order on the store</p>
          <ul className="flex flex-wrap gap-1.5" aria-label="Gallery order">
            {order.map((entry, index) => {
              const asset = map.get(entry.mediaId);
              return (
                <li key={`${entry.kind}-${entry.mediaId}`} className="h-12 w-12 overflow-hidden rounded border border-sand-200 bg-sand-100" title={`#${index + 1} ${entry.kind}`}>
                  {asset ? <MediaThumb asset={asset} alt="" className="h-12 w-12 object-cover" /> : null}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <Notice className="mt-4">
        Large videos are stored by the server. When Cloudinary is not configured the limit is 25 MB per video; keep clips short (under 30 seconds).
      </Notice>
    </Card>
  );
}
