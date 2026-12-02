'use client';

import { useContext, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Trash2, Upload } from 'lucide-react';
import type { Media } from '../../lib/catalogue/model';
import { BackendCatalogueContext } from './catalogue-context';
import { uploadCatalogueImage } from '../../lib/catalogue/backend-client';
import { Field, Thumbnail } from './Controls';

export function moved<T>(list: readonly T[], index: number, direction: number) {
  const target = index + direction;
  if (target < 0 || target >= list.length) return [...list];
  const updated = [...list];
  [updated[index], updated[target]] = [updated[target], updated[index]];
  return updated;
}

export function MediaEditor({
  images,
  assets,
  change,
  max = 20,
}: {
  images: Media[];
  assets: string[];
  change: (images: Media[]) => void;
  max?: number;
}) {
  const backend = useContext(BackendCatalogueContext);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [selected, setSelected] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const imageState = useRef(images);
  imageState.current = images;

  async function upload(files: FileList | File[]) {
    if (uploading) return;
    setError('');
    if (files.length > max || (max > 1 && files.length + images.length > max))
      return setError(`Choose up to ${max} image${max === 1 ? '' : 's'}.`);
    setUploading(true);
    const additions: Media[] = [];
    try {
      for (const image of Array.from(files)) {
        if (image.size > 5 * 1024 * 1024) throw new Error('Each image must be 5 MB or smaller.');
        if (backend) {
          additions.push({ key: await uploadCatalogueImage(image), alt: '' });
          continue;
        }
        const response = await fetch('/admin-api/catalogue/media', { method: 'POST', body: image });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        additions.push({ key: result.key, alt: '' });
      }
      const next = max === 1 ? additions : [...imageState.current, ...additions];
      change([...new Map(next.map(image => [image.key, image])).values()].slice(0, max));
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Image upload failed.');
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="catalog-media">
      <div
        className="catalog-drop"
        onDragOver={event => event.preventDefault()}
        onDrop={event => {
          event.preventDefault();
          void upload(event.dataTransfer.files);
        }}
      >
        <Upload size={19} aria-hidden="true" />
        <div>
          <button
            type="button"
            className="catalog-link"
            disabled={uploading}
            onClick={() => file.current?.click()}
          >
            {uploading ? 'Saving images…' : 'Choose files'}
          </button>{' '}
          or drop images here
          <small>
            {backend
              ? 'JPEG, PNG, WebP or AVIF. Up to 5 MB per image in this editor.'
              : 'JPEG, PNG, WebP or GIF. Up to 5 MB each. Stored on this development machine.'}
          </small>
        </div>
        <input
          hidden
          type="file"
          aria-label="Upload images"
          multiple={max > 1}
          accept={
            backend
              ? 'image/jpeg,image/png,image/webp,image/avif'
              : 'image/jpeg,image/png,image/webp,image/gif'
          }
          ref={file}
          onChange={event => {
            if (event.target.files?.length) void upload(event.target.files);
            event.target.value = '';
          }}
        />
      </div>
      {error && (
        <p role="alert" className="catalog-alert">
          {error}
        </p>
      )}
      {assets.length > 0 && (
        <div className="catalog-media-picker">
          <Field label="Existing local media">
            <select value={selected} onChange={event => setSelected(event.target.value)}>
              <option value="">Select an image</option>
              {assets.map(key => (
                <option key={key} value={key}>
                  {key.replace('/images/', '')}
                </option>
              ))}
            </select>
          </Field>
          <button
            type="button"
            className="catalog-button"
            disabled={
              !selected ||
              (max > 1 && (images.length >= max || images.some(image => image.key === selected)))
            }
            onClick={() => {
              const next = { key: selected, alt: '' };
              change(max === 1 ? [next] : [...images, next]);
              setSelected('');
            }}
          >
            {max === 1 ? 'Use image' : 'Add image'}
          </button>
        </div>
      )}
      {images.length > 0 && (
        <ul className="catalog-media-list">
          {images.map((image, index) => (
            <li key={image.key}>
              <Thumbnail media={image} assets={assets} decorative={false} />
              <Field label={max > 1 && index === 0 ? 'Primary image alt text' : 'Image alt text'}>
                <input
                  value={image.alt}
                  maxLength={300}
                  onChange={event =>
                    change(
                      images.map((entry, position) =>
                        position === index ? { ...entry, alt: event.target.value } : entry,
                      ),
                    )
                  }
                />
              </Field>
              <div className="catalog-actions">
                {max > 1 && index > 0 && (
                  <button
                    type="button"
                    className="catalog-button"
                    onClick={() => change([image, ...images.filter((_, i) => i !== index)])}
                  >
                    Make primary
                  </button>
                )}
                {max > 1 && (
                  <>
                    <button
                      type="button"
                      className="admin-icon"
                      aria-label={`Move image ${index + 1} up`}
                      disabled={index === 0}
                      onClick={() => change(moved(images, index, -1))}
                    >
                      <ArrowUp size={16} />
                    </button>
                    <button
                      type="button"
                      className="admin-icon"
                      aria-label={`Move image ${index + 1} down`}
                      disabled={index === images.length - 1}
                      onClick={() => change(moved(images, index, 1))}
                    >
                      <ArrowDown size={16} />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="admin-icon"
                  aria-label={`Remove image ${index + 1}`}
                  onClick={() => change(images.filter((_, i) => i !== index))}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
