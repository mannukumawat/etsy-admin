import { Play } from 'lucide-react';
import type { MediaAsset } from '@/types';
import { isVideoAsset } from '@/utils/video';

/** Thumbnail for a media asset: an <img> for photos, a muted first-frame <video> with a play badge for videos. */
export function MediaThumb({ asset, alt, className }: { asset: Pick<MediaAsset, 'url' | 'mimeType' | 'alt' | 'fileName'>; alt?: string; className?: string }) {
  if (isVideoAsset(asset)) {
    return (
      <span className="relative block">
        <video src={`${asset.url}#t=0.1`} muted playsInline preload="metadata" className={className} aria-label={alt ?? asset.alt.en ?? asset.fileName} />
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden>
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-ink/70 text-white"><Play className="h-4 w-4" /></span>
        </span>
      </span>
    );
  }
  return <img src={asset.url} alt={alt ?? (asset.alt.en || asset.fileName)} className={className} loading="lazy" />;
}
