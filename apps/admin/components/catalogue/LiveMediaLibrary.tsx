'use client';

import { useEffect, useState } from 'react';
import type { components } from '@jerseytz/api-client/schema';
import { callStaffApi } from '../../lib/auth/browser-client';
import { uploadCatalogueImage } from '../../lib/catalogue/backend-client';
import { ConfirmDialog, Field, PageHeading, Section } from './Controls';

type Asset = components['schemas']['MediaAssetResponseDto'];

export function LiveMediaLibrary({
  canUpload,
  canDelete,
}: {
  canUpload: boolean;
  canDelete: boolean;
}) {
  const [rows, setRows] = useState<Asset[]>([]);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [grid, setGrid] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState(false);
  const [revision, reload] = useState(0);
  const [feedback, setFeedback] = useState('');
  const [selected, inspect] = useState<Asset>();
  const [alt, setAlt] = useState('');
  const [remove, confirmRemove] = useState(false);

  useEffect(() => {
    let current = true;
    const timer = setTimeout(async () => {
      const search = new URLSearchParams({ page: String(page), limit: '24' });
      if (query.trim()) search.set('q', query.trim());
      if (status) search.set('status', status);
      const result = await callStaffApi<{ items: Asset[]; total: number }>(
        '/admin/media?' + search,
      );
      if (!current) return;
      if (result.ok && result.data) {
        setRows(result.data.items);
        setTotal(result.data.total);
      } else setFeedback(result.errorMessage || 'Media library is unavailable.');
    }, 200);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [query, status, page, revision]);

  async function upload(files: FileList | null) {
    if (!files?.length || busy) return;
    setBusy(true);
    try {
      let count = 0;
      for (const file of files) {
        setFeedback(`Processing image ${count + 1} of ${files.length}…`);
        await uploadCatalogueImage(file);
        count++;
      }
      setFeedback(`${count} image(s) ready to use.`);
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Upload failed.');
    } finally {
      reload(previous => previous + 1);
      setBusy(false);
    }
  }

  async function action(method: 'PATCH' | 'POST' | 'DELETE', suffix = '', body?: unknown) {
    if (!selected) return;
    setBusy(true);
    const result = await callStaffApi<Asset>(`/admin/media/${selected.id}${suffix}`, {
      method,
      body,
    });
    setBusy(false);
    if (!result.ok) {
      setFeedback(result.errorMessage || 'This action failed.');
      return;
    }
    confirmRemove(false);
    inspect(method === 'DELETE' ? undefined : result.data);
    reload(previous => previous + 1);
    setFeedback(method === 'DELETE' ? 'Asset archived.' : 'Asset updated.');
  }

  return (
    <>
      <PageHeading
        title="Media library"
        description="Manage catalogue images and inspect where each image is used."
        actions={
          <button type="button" className="catalog-button" onClick={() => setGrid(!grid)}>
            {grid ? 'List view' : 'Grid view'}
          </button>
        }
      />
      {feedback && (
        <p className="catalog-feedback" role="status">
          {feedback}
        </p>
      )}
      <Section title="Assets">
        {canUpload && (
          <div
            className="catalog-drop"
            onDragOver={event => event.preventDefault()}
            onDrop={event => {
              event.preventDefault();
              void upload(event.dataTransfer.files);
            }}
          >
            <Field label="Upload images or drop them here">
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif"
                multiple
                disabled={busy}
                onChange={event => {
                  void upload(event.target.files);
                  event.currentTarget.value = '';
                }}
              />
            </Field>
          </div>
        )}
        <div className="catalog-two">
          <Field label="Search assets">
            <input
              type="search"
              value={query}
              onChange={event => {
                setQuery(event.target.value);
                setPage(1);
              }}
            />
          </Field>
          <Field label="Processing status">
            <select
              value={status}
              onChange={event => {
                setStatus(event.target.value);
                setPage(1);
              }}
            >
              <option value="">All statuses</option>
              {['ready', 'processing', 'failed', 'archived'].map(value => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </Field>
        </div>
        {!rows.length && <p>No assets match.</p>}
        <ul className={grid ? 'catalog-three' : 'catalog-associations'}>
          {rows.map(asset => (
            <li key={asset.id}>
              <button
                className="catalog-button"
                type="button"
                onClick={() => {
                  inspect(asset);
                  setAlt(asset.altText);
                }}
              >
                {grid && asset.status === 'ready' && (
                  <img
                    alt={asset.altText}
                    width={74}
                    height={74}
                    style={{ objectFit: 'contain' }}
                    src={`/api/v1/media/public/${encodeURIComponent(asset.key)}?variant=thumb`}
                  />
                )}
                <span>
                  {asset.originalFilename} · {asset.status}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <div className="catalog-actions">
          <button
            type="button"
            className="catalog-button"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            Previous
          </button>
          <span>
            Page {page} · {total} assets
          </span>
          <button
            type="button"
            className="catalog-button"
            disabled={page * 24 >= total}
            onClick={() => setPage(page + 1)}
          >
            Next
          </button>
        </div>
      </Section>
      {selected && (
        <Section title={selected.originalFilename}>
          <p>
            {selected.mimeType} · {selected.byteSize} bytes ·{' '}
            {typeof selected.width === 'number' && typeof selected.height === 'number'
              ? `${selected.width} × ${selected.height}`
              : 'Dimensions unavailable'}{' '}
            · {selected.status}
          </p>
          <Field label="Image alternative text">
            <input maxLength={300} value={alt} onChange={event => setAlt(event.target.value)} />
          </Field>
          <ul>
            {selected.usageReferences.map((row, index) => (
              <li key={index}>{row.label}</li>
            ))}
          </ul>
          <div className="catalog-actions">
            <button type="button" className="catalog-button" onClick={() => inspect(undefined)}>
              Close details
            </button>
            {canUpload && (
              <button
                type="button"
                className="catalog-button"
                disabled={busy}
                onClick={() => void action('PATCH', '', { altText: alt })}
              >
                Save alternative text
              </button>
            )}
            {canUpload && selected.status === 'failed' && (
              <button
                type="button"
                className="catalog-button"
                disabled={busy}
                onClick={() => void action('POST', '/retry')}
              >
                Retry processing
              </button>
            )}
            {canDelete && selected.status !== 'archived' && (
              <button
                type="button"
                className="catalog-button"
                disabled={busy || selected.usageReferences.length > 0}
                onClick={() => confirmRemove(true)}
              >
                Archive asset
              </button>
            )}
          </div>
        </Section>
      )}
      {remove && (
        <ConfirmDialog
          title="Archive asset?"
          action="Archive"
          danger
          pending={busy}
          cancel={() => confirmRemove(false)}
          confirm={() => void action('DELETE')}
        >
          <p>Only unused assets may be archived.</p>
        </ConfirmDialog>
      )}
    </>
  );
}
