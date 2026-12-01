'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { bagItemKey, configuredTotal, orderLimit, variantCapacity, type BagItem } from '../../lib/bag';
import { formatPrice, type Product, type Size } from '../../lib/catalogue';
import { configuredItem, printSelection, productSelection, selectionPhotos, type PrintMode } from '../../lib/product-configuration';
import { useStorefront } from '../layout/StorefrontContext';
import { Photo } from '../shared/Photo';
import { useBag } from './BagProvider';
import { QuantityControl } from './ShoppingUI';

export function ConfigurationDrawer({ product, line, trigger, onClose }: {
  product: Product; line?: BagItem; trigger: HTMLElement; onClose: () => void;
}) {
  const { images } = useStorefront();
  const { items, add, edit, confirm } = useBag();
  const [editionId, setEditionId] = useState(line?.editionId ?? product.editions?.[0]?.id ?? 'standard');
  const [size, setSize] = useState<Size | undefined>(line?.size);
  const [quantity, setQuantity] = useState(line?.quantity ?? 1);
  const initialPrint = line?.personalization;
  const [mode, setMode] = useState<PrintMode>(initialPrint?.mode ?? 'none');
  const [name, setName] = useState(initialPrint?.name ?? '');
  const [number, setNumber] = useState(initialPrint?.number ?? '');
  const config = product.personalization;
  const initialPlayer = config?.players?.findIndex(entry => entry.name === initialPrint?.name && entry.number === initialPrint.number) ?? -1;
  const [player, setPlayer] = useState(initialPlayer >= 0 ? String(initialPlayer) : '');
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const sizeField = useRef<HTMLFieldSetElement>(null);
  const printField = useRef<HTMLDivElement>(null);
  const submitting = useRef(false);
  const id = useId();
  const replacing = line && bagItemKey(line);
  const selection = productSelection(product, editionId, size);
  const { edition, variants, price, variant, inventory } = selection;
  const image = selectionPhotos(product, edition, images)[0]?.src;
  const { printing } = printSelection(config, mode, name, number, player);
  const total = configuredTotal(price, mode === 'none' ? 0 : config?.fee ?? 0, quantity);

  function capacity(option: typeof variant) {
    return option ? variantCapacity(items, {
      productId: product.id, editionId, variantId: option.id, inventory: option.inventory ?? product.inventory,
    }, replacing) : orderLimit;
  }

  const maximum = capacity(variant);

  useEffect(() => {
    const node = dialog.current;
    if (node && !node.open) node.showModal();
  }, []);

  return <dialog ref={dialog} className="shopping-drawer shopping-config-drawer" aria-labelledby={`${id}-title`}
    onClose={() => {
      if (!submitting.current) trigger.focus();
      onClose();
    }} onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
    <form className="shopping-drawer-frame" onChange={() => setError('')} onSubmit={event => {
      event.preventDefault();
      if (!size) {
        setError('Select a size.');
        sizeField.current?.focus();
        return;
      }
      if (mode !== 'none' && !printing) {
        setError(mode === 'player' ? 'Select a player for printing.' : 'Enter a valid name and jersey number.');
        printField.current?.querySelector<HTMLElement>(mode === 'player' ? 'select' : 'input')?.focus();
        return;
      }
      const item = configuredItem(product, editionId, selection, quantity, image, printing);
      if (!item || !(replacing ? edit(replacing, item) : add(item))) {
        setError(inventory === 0 ? 'This size is unavailable.' : 'This selection exceeds the available stock or purchase limit, or the bag has changed. Review your selection.');
        return;
      }
      submitting.current = true;
      dialog.current?.close();
      if (!replacing) confirm(trigger, item);
    }}>
      <header className="shopping-drawer-header">
        <h2 id={`${id}-title`}>{line ? 'Edit jersey' : 'Add to Bag'}</h2>
        <button className="icon" type="button" aria-label="Close configuration" onClick={() => dialog.current?.close()}><X aria-hidden="true" /></button>
      </header>
      <div className="shopping-config">
        <div className="shopping-config-product">
          <div className="shopping-photo"><Photo src={image} alt="" fill sizes="72px" fallback="Photo unavailable" /></div>
          <div><strong>{product.name}</strong><p>{product.season} · {product.variant}</p><p>{formatPrice(price)} per jersey</p></div>
        </div>
        {(product.editions?.length ?? 0) > 1 && <label>Edition
          <select value={editionId} onChange={event => {
            setEditionId(event.target.value);
            setSize(undefined);
            setQuantity(1);
          }}>{product.editions?.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}</select>
        </label>}
        <fieldset className="shopping-sizes" ref={sizeField} tabIndex={-1}>
          <legend>Select size</legend>
          <div>{variants.map(option => <label key={option.id}>
            <input type="radio" name={`${id}-size`} checked={size === option.size} disabled={capacity(option) === 0}
              onChange={() => {
                setSize(option.size);
                setQuantity(Math.max(1, Math.min(quantity, capacity(option))));
              }} />
            <span>{option.size}</span>
          </label>)}</div>
        </fieldset>
        {config && <>
          <label>Personalization
            <select value={mode} onChange={event => setMode(event.target.value as PrintMode)}>
              <option value="none">No personalization</option>
              <option value="custom">Custom name and number</option>
              {!!config.players?.length && <option value="player">Player name and number</option>}
            </select>
          </label>
          {mode !== 'none' && <div ref={printField} className="shopping-config-print">
            {mode === 'player' ? <label>Player
              <select value={player} onChange={event => setPlayer(event.target.value)}>
                <option value="">Select a player</option>
                {config.players?.map((entry, index) => <option key={`${entry.name}-${entry.number}`} value={index}>{entry.name} · {entry.number}</option>)}
              </select>
            </label> : <div className="shopping-config-inputs">
              {config.allowName !== false && <label>Name<input value={name} maxLength={config.maxNameLength} autoComplete="off" onChange={event => setName(event.target.value)} /></label>}
              {config.allowNumber !== false && <label>Number<input value={number} inputMode="numeric" maxLength={String(config.maxNumber).length} autoComplete="off" onChange={event => setNumber(event.target.value)} /></label>}
            </div>}
            <p>{mode === 'custom' && [config.allowName !== false ? `Up to ${config.maxNameLength} characters.` : '', config.allowNumber !== false ? `Number ${config.minNumber}–${config.maxNumber}.` : ''].filter(Boolean).join(' ') + ' '}+{formatPrice(config.fee)} per jersey.</p>
            {config.instructions && <p>{config.instructions}</p>}
          </div>}
        </>}
        <div className="shopping-config-quantity">
          <span>Quantity</span>
          <QuantityControl label="Selected quantity" value={quantity} maximum={maximum} onChange={next => { setQuantity(next); setError(''); }} />
        </div>
        {error && <p className="shopping-error" role="alert">{error}</p>}
      </div>
      <div className="shopping-drawer-actions">
        <p><strong>Line total</strong><strong aria-live="polite">{formatPrice(total)}</strong></p>
        <button className="shopping-primary" type="submit">{line ? 'Save Changes' : 'Add to Bag'}</button>
      </div>
    </form>
  </dialog>;
}
