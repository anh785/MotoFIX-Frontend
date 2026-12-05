import { useEffect, useId, useRef, useState, type PointerEvent } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Film,
  Image as ImageIcon,
  LoaderCircle,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { createPortal } from 'react-dom';
import { useDialogA11y } from '@/hooks/useDialogA11y';
import type { UploadedMedia } from '@/types/media';
import { toSafeAvatarUrl, toSafeHttpUrl } from '@/utils/safeUrl';
import styles from './MediaLightbox.module.css';

export interface LightboxMedia extends UploadedMedia {
  label?: string;
  localPreview?: boolean;
}

function mediaSource(item: LightboxMedia) {
  return item.localPreview ? toSafeAvatarUrl(item.url) : toSafeHttpUrl(item.url);
}

function mediaLabel(item: LightboxMedia, index: number) {
  return item.label || (item.type === 'VIDEO' ? `Video ${index + 1}` : `Ảnh sự cố ${index + 1}`);
}

export function MediaThumbnail({ item, index }: { item: LightboxMedia; index: number }) {
  const src = mediaSource(item);
  const [failedSource, setFailedSource] = useState<string | null>(null);

  if (item.type === 'IMAGE' && src && src !== failedSource) {
    return <img src={src} alt="" loading="lazy" onError={() => setFailedSource(src)} />;
  }

  return (
    <span className={styles.placeholder} aria-hidden="true">
      {item.type === 'VIDEO' ? <Film size={20} /> : <ImageIcon size={20} />}
      <span>{item.type === 'VIDEO' ? `Video ${index + 1}` : `Ảnh ${index + 1}`}</span>
    </span>
  );
}

export function MediaGallery({ items }: { items: readonly LightboxMedia[] }) {
  const [selected, setSelected] = useState<number | null>(null);

  return (
    <>
      <div className={styles.gallery}>
        {items.map((item, index) => (
          <button
            key={`${item.url}-${index}`}
            type="button"
            className={styles.thumbnail}
            aria-label={`Mở ${mediaLabel(item, index)}`}
            onClick={() => setSelected(index)}
          >
            <MediaThumbnail item={item} index={index} />
          </button>
        ))}
      </div>
      {selected !== null && items[selected] && (
        <MediaLightbox
          items={items}
          index={selected}
          onSelect={setSelected}
          onClose={() => setSelected(null)}
        />
      )}
    </>
  );
}

interface MediaLightboxProps {
  items: readonly LightboxMedia[];
  index: number;
  onSelect: (index: number) => void;
  onClose: () => void;
}

export function MediaLightbox({ items, index, onSelect, onClose }: MediaLightboxProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const activeThumbnail = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const item = items[index];

  useDialogA11y(true, dialogRef);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    closeRef.current?.focus();
    return () => dialog.close();
  }, []);

  useEffect(() => {
    activeThumbnail.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [index]);

  const move = (offset: number) => {
    const next = index + offset;
    if (next >= 0 && next < items.length) onSelect(next);
  };

  return createPortal(
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          // The booking's detail modal also listens for Escape on window.
          event.stopPropagation();
          if (document.fullscreenElement) return;
          event.preventDefault();
          onClose();
        } else if (
          (event.key === 'ArrowLeft' || event.key === 'ArrowRight') &&
          !(event.target instanceof HTMLVideoElement)
        ) {
          event.preventDefault();
          move(event.key === 'ArrowLeft' ? -1 : 1);
        }
      }}
    >
      <div className={styles.viewer}>
        <header className={styles.header}>
          <h2 id={titleId}>{mediaLabel(item, index)}</h2>
          <span className={styles.counter} aria-live="polite">
            {index + 1} / {items.length}
          </span>
          <button
            ref={closeRef}
            type="button"
            className={styles.iconButton}
            onClick={onClose}
            aria-label="Đóng trình xem media"
          >
            <X size={22} />
          </button>
        </header>
        <div className={styles.stage}>
          <MediaFrame
            key={`${index}-${item.type}-${item.url}`}
            item={item}
            label={mediaLabel(item, index)}
            onSwipe={move}
          />
          {items.length > 1 && (
            <>
              <button
                type="button"
                className={styles.previous}
                aria-label="Tệp trước"
                aria-disabled={index === 0}
                onClick={() => move(-1)}
              >
                <ChevronLeft size={24} />
              </button>
              <button
                type="button"
                className={styles.next}
                aria-label="Tệp tiếp theo"
                aria-disabled={index === items.length - 1}
                onClick={() => move(1)}
              >
                <ChevronRight size={24} />
              </button>
            </>
          )}
        </div>
        <div className={styles.strip} role="group" aria-label="Danh sách ảnh và video">
          {items.map((entry, position) => (
            <button
              key={`${entry.url}-${position}`}
              ref={position === index ? activeThumbnail : undefined}
              type="button"
              className={styles.thumbnail}
              aria-label={mediaLabel(entry, position)}
              aria-current={position === index ? 'true' : undefined}
              onClick={() => onSelect(position)}
            >
              <MediaThumbnail item={entry} index={position} />
            </button>
          ))}
        </div>
      </div>
    </dialog>,
    document.body,
  );
}

function MediaFrame({
  item,
  label,
  onSwipe,
}: {
  item: LightboxMedia;
  label: string;
  onSwipe: (offset: number) => void;
}) {
  const src = mediaSource(item);
  const isVideo = item.type === 'VIDEO';
  const [loading, setLoading] = useState(!isVideo);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const imageViewport = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const swipeStart = useRef<{ id: number; x: number; y: number } | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !src) return;
    video.src = src;
    return () => {
      if (!video.paused) video.pause();
      // Release the media resource and cancel outstanding requests for the previous item.
      video.removeAttribute('src');
      video.load();
    };
  }, [src]);

  useEffect(() => {
    const viewport = imageViewport.current;
    if (!viewport) return;
    viewport.scrollLeft = (viewport.scrollWidth - viewport.clientWidth) / 2;
    viewport.scrollTop = (viewport.scrollHeight - viewport.clientHeight) / 2;
  }, [zoom]);

  const startSwipe = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'touch' || !event.isPrimary || zoom > 1) return;
    const video = videoRef.current;
    if (video && video.getBoundingClientRect().bottom - event.clientY < 56) return;
    swipeStart.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };

  const endSwipe = (event: PointerEvent<HTMLDivElement>) => {
    const start = swipeStart.current;
    swipeStart.current = null;
    if (!start || start.id !== event.pointerId) return;
    const x = event.clientX - start.x;
    const y = event.clientY - start.y;
    if (Math.abs(x) >= 48 && Math.abs(x) > 1.5 * Math.abs(y)) onSwipe(x < 0 ? 1 : -1);
  };

  const message = error || (!src ? 'Đường dẫn tệp không hợp lệ hoặc không còn khả dụng.' : null);

  return (
    <div
      className={styles.frame}
      data-zoomed={zoom > 1 || undefined}
      onPointerDown={startSwipe}
      onPointerUp={endSwipe}
      onPointerCancel={() => {
        swipeStart.current = null;
      }}
    >
      {message ? (
        <p className={styles.message} role="alert">
          <CircleAlert size={22} />
          {message}
        </p>
      ) : isVideo ? (
        <video
          ref={videoRef}
          className={styles.video}
          aria-label={label}
          controls
          playsInline
          preload="none"
          onPlay={(event) => setLoading(event.currentTarget.readyState < 3)}
          onWaiting={() => setLoading(true)}
          onLoadedMetadata={() => setLoading(false)}
          onCanPlay={() => setLoading(false)}
          onPlaying={() => setLoading(false)}
          onPause={() => setLoading(false)}
          onError={(event) => {
            const code = event.currentTarget.error?.code;
            setError(
              code === 3 || code === 4
                ? 'Không phát được video. Định dạng có thể không được trình duyệt hỗ trợ hoặc đường dẫn đã hết hiệu lực.'
                : 'Không tải được video. Vui lòng kiểm tra kết nối và thử mở lại.',
            );
          }}
        />
      ) : (
        <div ref={imageViewport} className={styles.imageViewport}>
          <img
            src={src || undefined}
            alt={label}
            draggable={false}
            className={styles.image}
            style={{ width: `${zoom * 100}%`, height: `${zoom * 100}%` }}
            onLoad={() => setLoading(false)}
            onError={() => setError('Không tải được ảnh. Đường dẫn có thể đã hết hiệu lực.')}
          />
        </div>
      )}
      {!message && loading && (
        <span className={styles.loading} role="status">
          <LoaderCircle size={20} />
          Đang tải…
        </span>
      )}
      {!message && !loading && !isVideo && (
        <div className={styles.zoom} role="group" aria-label="Thu phóng ảnh">
          <button
            type="button"
            className={styles.iconButton}
            aria-label="Thu nhỏ ảnh"
            disabled={zoom === 1}
            onClick={() => setZoom(zoom - 0.5)}
          >
            <ZoomOut size={19} />
          </button>
          <button
            type="button"
            className={styles.zoomReset}
            aria-label="Đặt lại tỷ lệ ảnh"
            onClick={() => setZoom(1)}
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            className={styles.iconButton}
            aria-label="Phóng to ảnh"
            disabled={zoom === 3}
            onClick={() => setZoom(zoom + 0.5)}
          >
            <ZoomIn size={19} />
          </button>
        </div>
      )}
    </div>
  );
}
