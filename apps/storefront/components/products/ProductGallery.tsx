'use client';

import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from 'lucide-react';
import { Photo } from '../shared/Photo';
import type { ProductPhoto } from '../../lib/catalogue';

export function ProductGallery({ name, photos }: { name: string; photos: readonly ProductPhoto[] }) {
  const [active, setActive] = useState(0);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [magnified, setMagnified] = useState(false);
  const track = useRef<HTMLDivElement>(null);
  const viewer = useRef<HTMLDialogElement>(null);
  const photo = photos[active];
  const multiple = photos.length > 1;
  const description = (image: ProductPhoto) => image.alt || `${name} jersey · ${image.view.toLowerCase()} view`;

  function select(index: number) {
    const next = Math.max(0, Math.min(photos.length - 1, index));
    if (track.current) track.current.scrollLeft = next * track.current.clientWidth;
    setActive(next);
  }

  return (
    <section className={`pdp-gallery${multiple ? ' has-thumbnails' : ''}`} aria-label="Product gallery">
      {multiple && <div className="pdp-thumbnails" aria-label="Choose a product image">
        {photos.map((image, index) => (
          <button className="pdp-thumb" key={image.src} type="button" aria-label={`Show ${image.view.toLowerCase()} image`} aria-pressed={active === index} onClick={() => select(index)}>
            <Photo src={image.src} alt="" fill sizes="62px" />
          </button>
        ))}
      </div>}
      <div className="pdp-gallery-main">
        {photo ? <>
          <div ref={track} className="pdp-stage" tabIndex={multiple ? 0 : undefined}
            aria-label={multiple ? 'Product images. Use left or right arrow to browse.' : undefined}
            onScroll={event => {
              const element = event.currentTarget;
              if (element.clientWidth) setActive(Math.round(element.scrollLeft / element.clientWidth));
            }}
            onKeyDown={event => {
              if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
              event.preventDefault();
              select(active + (event.key === 'ArrowRight' ? 1 : -1));
            }}>
            {photos.map((image, index) => (
              <div className="pdp-slide" key={image.src} aria-hidden={active !== index}>
                <Photo src={image.src} alt={description(image)} fill sizes="(max-width: 740px) 92vw, (max-width: 1500px) 53vw, 785px"
                  loading={index === 0 ? 'eager' : 'lazy'} fetchPriority={index === 0 ? 'high' : undefined} fallback="Product photograph unavailable" />
              </div>
            ))}
          </div>
          <button className="pdp-zoom" type="button" aria-label="Zoom product image" onClick={() => { setViewerOpen(true); viewer.current?.showModal(); }}><ZoomIn size={20} /></button>
          {multiple && <div className="pdp-gallery-controls">
            <button type="button" aria-label="Previous image" disabled={!active} onClick={() => select(active - 1)}><ChevronLeft size={19} /></button>
            <span aria-live="polite">{active + 1} / {photos.length}</span>
            <button type="button" aria-label="Next image" disabled={active === photos.length - 1} onClick={() => select(active + 1)}><ChevronRight size={19} /></button>
          </div>}
          <dialog className="pdp-viewer" aria-label="Enlarged product image" ref={viewer} onClose={() => { setViewerOpen(false); setMagnified(false); }}
            onClick={event => { if (event.target === event.currentTarget) viewer.current?.close(); }}>
            <div className="pdp-viewer-toolbar">
              <span>{photo.view} view</span>
              <button type="button" className="icon" aria-label={magnified ? 'Zoom out' : 'Zoom in'} onClick={() => setMagnified(value => !value)}>{magnified ? <ZoomOut /> : <ZoomIn />}</button>
              <button type="button" className="icon" aria-label="Close image viewer" onClick={() => viewer.current?.close()}><X /></button>
            </div>
            <div className="pdp-viewer-scroll">
              <div className={`pdp-viewer-image${magnified ? ' is-magnified' : ''}`}>
                {viewerOpen ? <Photo key={photo.src} src={photo.src} alt={description(photo)} fill sizes={magnified ? '150vw' : '91vw'} fallback="Product photograph unavailable" /> : null}
              </div>
            </div>
          </dialog>
        </> : <div className="pdp-no-photo">Product photograph unavailable</div>}
      </div>
    </section>
  );
}
