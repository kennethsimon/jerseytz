'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ChevronDown, Minus, Plus, Shirt, Truck, X } from 'lucide-react';
import { brands, formatPrice, sizes, type Product, type Size } from '../../lib/catalogue';
import { productTitle } from '../../lib/product-details';
import { measurements, measurementUnits, tapeFit, type Measurement } from '../../lib/sizing';
import { configuredTotal, orderLimit } from '../../lib/bag';
import {
  configuredItem,
  printSelection,
  productSelection,
  selectionPhotos,
} from '../../lib/product-configuration';
import { useBag } from '../bag/BagProvider';
import { useStorefront } from '../layout/StorefrontContext';
import { WishlistButton } from './ProductGrid';
import { ProductGallery } from './ProductGallery';

export function PurchasePanel({ product }: { product: Product }) {
  const { images, liveCatalogue } = useStorefront();
  const { add, confirm, settleCommerce } = useBag();
  const fieldId = useId();
  const [editionId, setEditionId] = useState(product.editions?.[0]?.id ?? 'standard');
  const [size, setSize] = useState<Size>();
  const [quantity, setQuantity] = useState(1);
  const [mode, setMode] = useState<'none' | 'custom' | 'player'>('none');
  const [name, setName] = useState('');
  const [number, setNumber] = useState('');
  const [player, setPlayer] = useState('');
  const [error, setError] = useState<'size' | 'printing' | 'stock' | 'cart'>();
  const [adding, setAdding] = useState(false);
  const addingRef = useRef(false);
  const [showSticky, setShowSticky] = useState(false);
  const [unit, setUnit] = useState<'cm' | 'in'>('cm');
  const [measurement, setMeasurement] = useState<Measurement>('chest');

  const mainButton = useRef<HTMLButtonElement>(null);
  const sizeOptions = useRef<HTMLFieldSetElement>(null);
  const printOptions = useRef<HTMLDetailsElement>(null);
  const guide = useRef<HTMLDialogElement>(null);
  const selection = productSelection(product, editionId, size);
  const { edition, variants, variant, inventory, price } = selection;
  const limit = Math.max(1, Math.min(orderLimit, inventory ?? orderLimit));
  const title = productTitle(product);
  const config = product.personalization;
  const total = configuredTotal(price, mode === 'none' ? 0 : (config?.fee ?? 0), quantity);
  const brandLabel = product.brandLabel ?? brands.find(([key]) => key === product.brand)?.[1];
  const allowName = config?.allowName !== false;
  const allowNumber = config?.allowNumber !== false;
  const photos = selectionPhotos(product, edition, images);
  const back = photos.find(photo => photo.view === 'Back');
  const { printing, printName, printNumber } = printSelection(config, mode, name, number, player);
  const printValid = !!printing;

  useEffect(() => {
    if (!mainButton.current) return;
    const observer = new IntersectionObserver(([entry]) => setShowSticky(!entry.isIntersecting), {
      threshold: 0,
    });
    observer.observe(mainButton.current);
    return () => observer.disconnect();
  }, []);

  function chooseSize(next: Size) {
    setSize(next);
    const stock = variants.find(option => option.size === next)?.inventory ?? product.inventory;
    setQuantity(current => Math.max(1, Math.min(current, stock ?? orderLimit)));
    if (error === 'size' || error === 'stock') setError(undefined);
  }

  function changePrintMode(next: typeof mode) {
    setMode(next);
    if (error === 'printing') setError(undefined);
  }

  async function addToBag(trigger: HTMLButtonElement) {
    if (addingRef.current) return;
    if (!variant) {
      setError('size');
      sizeOptions.current?.focus();
      sizeOptions.current?.scrollIntoView({ block: 'center' });
      return;
    }
    if (mode !== 'none' && !printValid) {
      setError('printing');
      if (printOptions.current) {
        printOptions.current.open = true;
        printOptions.current
          .querySelector<HTMLElement>(
            mode === 'player' ? '.pdp-player select' : 'input[type="text"]',
          )
          ?.focus();
      }
      return;
    }
    const item = configuredItem(product, editionId, selection, quantity, photos[0]?.src, printing);
    if (!item || !add(item)) {
      setError('stock');
      sizeOptions.current?.focus();
      sizeOptions.current?.scrollIntoView({ block: 'center' });
      return;
    }
    addingRef.current = true;
    setAdding(true);
    try {
      if (!(await settleCommerce())) {
        setError('cart');
        return;
      }
      setError(undefined);
      confirm(trigger, item);
    } finally {
      addingRef.current = false;
      setAdding(false);
    }
  }

  return (
    <>
      <article className="pdp-layout">
        <ProductGallery key={editionId} name={product.name} photos={photos} />
        <div className="pdp-buy">
          <div className="pdp-heading">
            {brandLabel && product.brand && (
              <p className="pdp-kicker">
                <Link href={`/shop/brand/${product.brand}`}>{brandLabel}</Link>
              </p>
            )}
            <h1>{title}</h1>
            {edition ? (
              <p className="pdp-variant">{edition.label}</p>
            ) : (
              /^stadium\b/i.test(product.variant) && <p className="pdp-variant">Stadium edition</p>
            )}
            <p className="pdp-price">
              {formatPrice(price)}
              {product.compareAtPrice != null && product.compareAtPrice > price && (
                <del>{formatPrice(product.compareAtPrice)}</del>
              )}
            </p>
            {!liveCatalogue && (
              <p className="pdp-muted">
                Product preview · Sample prices and sizes · Stock unverified
              </p>
            )}
          </div>

          {product.editions && product.editions.length > 1 && (
            <fieldset className="pdp-options">
              <legend>Edition</legend>
              <div className="pdp-editions">
                {product.editions.map(option => (
                  <label key={option.id}>
                    <input
                      type="radio"
                      name={`${fieldId}-edition`}
                      checked={editionId === option.id}
                      onChange={() => {
                        setEditionId(option.id);
                        setSize(undefined);
                        setQuantity(1);
                        setError(undefined);
                      }}
                    />
                    <span>{option.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          <div className="pdp-size">
            <button
              type="button"
              className="pdp-underlined pdp-size-guide"
              onClick={() => guide.current?.showModal()}
            >
              Size guide
            </button>
            <fieldset
              className="pdp-options"
              ref={sizeOptions}
              tabIndex={-1}
              aria-describedby={
                error === 'size' || error === 'stock' ? `${fieldId}-size-error` : undefined
              }
            >
              <legend>Select size</legend>
              <div className="pdp-sizes">
                {sizes
                  .filter(value => variants.some(option => option.size === value))
                  .map(value => {
                    const option = variants.find(candidate => candidate.size === value);
                    return (
                      <label key={value}>
                        <input
                          type="radio"
                          name={`${fieldId}-size`}
                          disabled={(option?.inventory ?? product.inventory) === 0}
                          checked={size === value}
                          onChange={() => chooseSize(value)}
                        />
                        <span>{value}</span>
                      </label>
                    );
                  })}
              </div>
              {(error === 'size' || error === 'stock') && (
                <p className="pdp-error" id={`${fieldId}-size-error`} role="alert">
                  {error === 'size'
                    ? 'Select a size to add this jersey to your bag.'
                    : 'This quantity exceeds the available stock or purchase limit for your size.'}
                </p>
              )}
            </fieldset>
          </div>

          {config && (
            <details className="pdp-details pdp-personalization" ref={printOptions}>
              <summary>
                <Shirt className="pdp-print-icon" size={20} strokeWidth={1.6} aria-hidden="true" />
                <span className="pdp-print-label">
                  Make it yours <small>Add your name and number</small>
                </span>
                <span className="pdp-print-fee">
                  +{formatPrice(config.fee)}
                  <small>per jersey</small>
                </span>
                <ChevronDown className="pdp-print-chevron" size={17} aria-hidden="true" />
              </summary>
              <div className="pdp-print-fields">
                {config.players?.length ? (
                  <label>
                    Printing option
                    <select
                      value={mode}
                      onChange={event => changePrintMode(event.target.value as typeof mode)}
                    >
                      <option value="none">No personalization</option>
                      <option value="player">Player name and number</option>
                      <option value="custom">Custom name and number</option>
                    </select>
                  </label>
                ) : (
                  <button
                    type="button"
                    className="pdp-underlined pdp-print-toggle"
                    onClick={() => changePrintMode(mode === 'none' ? 'custom' : 'none')}
                  >
                    {mode === 'none' ? 'Add custom printing' : 'Remove personalization'}
                  </button>
                )}
                {mode === 'player' && (
                  <label className="pdp-player">
                    Player
                    <select value={player} onChange={event => setPlayer(event.target.value)}>
                      <option value="">Select a player</option>
                      {config.players?.map((entry, index) => (
                        <option key={`${entry.name}-${entry.number}`} value={index}>
                          {entry.name} · {entry.number}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {mode === 'custom' && (
                  <div className="pdp-print-inputs">
                    {allowName && (
                      <label>
                        Name
                        <input
                          type="text"
                          value={name}
                          maxLength={config.maxNameLength}
                          autoComplete="off"
                          placeholder="e.g. SIMON"
                          aria-describedby={`${fieldId}-print-help`}
                          onChange={event => setName(event.target.value)}
                        />
                      </label>
                    )}
                    {allowNumber && (
                      <label>
                        Number
                        <input
                          type="text"
                          value={number}
                          inputMode="numeric"
                          maxLength={String(config.maxNumber).length}
                          autoComplete="off"
                          placeholder="10"
                          aria-describedby={`${fieldId}-print-help`}
                          onChange={event => setNumber(event.target.value)}
                        />
                      </label>
                    )}
                  </div>
                )}
                {mode === 'custom' && (
                  <p className="pdp-muted" id={`${fieldId}-print-help`}>
                    {[
                      allowName ? `Up to ${config.maxNameLength} characters.` : '',
                      allowNumber ? `Number ${config.minNumber}–${config.maxNumber}.` : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  </p>
                )}
                {config.instructions && <p className="pdp-muted">{config.instructions}</p>}
                {mode !== 'none' &&
                  printValid &&
                  (back ? (
                    <div className="pdp-print-preview">
                      <div>
                        <ProductGallery name={product.name} photos={[back]} />
                        <span aria-hidden="true">
                          {printName}
                          {printName && printNumber ? <br /> : null}
                          {printNumber}
                        </span>
                      </div>
                      <p className="pdp-muted">Illustrative placement</p>
                    </div>
                  ) : (
                    <p className="pdp-print-summary">
                      Print summary{' '}
                      <strong>
                        {[printName, printNumber ? `No. ${printNumber}` : '']
                          .filter(Boolean)
                          .join(' · ')}
                      </strong>
                    </p>
                  ))}
                {error === 'printing' && !printValid && (
                  <p className="pdp-error" role="alert">
                    {mode === 'player'
                      ? 'Select a player for printing.'
                      : `Enter a valid ${[allowName ? 'name' : '', allowNumber ? 'jersey number' : ''].filter(Boolean).join(' and ')}.`}
                  </p>
                )}
                {!liveCatalogue && (
                  <p className="pdp-muted">
                    Sample printing fee per jersey. Printing is part of the bag preview.
                  </p>
                )}
              </div>
            </details>
          )}

          <div className="pdp-quantity-row">
            <div className="pdp-quantity-control">
              <span id={`${fieldId}-quantity`}>Quantity</span>
              <div className="pdp-quantity" role="group" aria-labelledby={`${fieldId}-quantity`}>
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  disabled={quantity <= 1}
                  onClick={() => setQuantity(quantity - 1)}
                >
                  <Minus size={16} />
                </button>
                <output aria-label="Selected quantity">{quantity}</output>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  disabled={quantity >= limit}
                  onClick={() => setQuantity(quantity + 1)}
                >
                  <Plus size={16} />
                </button>
              </div>
            </div>
            <p className="pdp-total">
              Total <strong aria-live="polite">{formatPrice(total)}</strong>
            </p>
          </div>

          <div className="pdp-action-row">
            <button
              type="button"
              className="pdp-primary"
              ref={mainButton}
              aria-disabled={adding}
              aria-busy={adding}
              onClick={event => void addToBag(event.currentTarget)}
            >
              {adding ? 'Adding…' : 'Add to Bag'} <ArrowRight size={18} aria-hidden="true" />
            </button>
            <WishlistButton product={product} className="pdp-save" />
          </div>
          {error === 'cart' && <p className="pdp-error" role="alert">Couldn’t update your bag. Check your connection or try again.</p>}
          <p className="pdp-delivery">
            <Truck size={18} aria-hidden="true" /> Delivery options and charges confirmed during
            checkout.
          </p>
        </div>
      </article>

      {showSticky && (
        <div className="pdp-sticky" aria-label="Quick purchase">
          <p>
            <span>Total</span>
            <strong>{formatPrice(total)}</strong>
          </p>
          <button
            type="button"
            className="pdp-primary"
            aria-disabled={adding}
              aria-busy={adding}
              onClick={event => void addToBag(event.currentTarget)}
          >
            {adding ? 'Adding…' : 'Add to Bag'}
          </button>
        </div>
      )}

      <dialog
        className="pdp-sheet"
        ref={guide}
        aria-labelledby={`${fieldId}-guide`}
        onClick={event => {
          if (event.target === event.currentTarget) guide.current?.close();
        }}
      >
        <div className="pdp-sheet-content">
          <div className="pdp-dialog-heading">
            <h2 id={`${fieldId}-guide`}>Size guide</h2>
            <button
              type="button"
              className="icon"
              aria-label="Close size guide"
              onClick={() => guide.current?.close()}
            >
              <X />
            </button>
          </div>
          <p>
            A verified manufacturer size chart is unavailable for this jersey. Use these steps to
            take your measurements.
          </p>
          <div className="pdp-guide-options">
            <label>
              Measurement
              <select
                value={measurement}
                onChange={event => setMeasurement(event.target.value as typeof measurement)}
              >
                {Object.entries(measurements).map(([key, { label }]) => (
                  <option value={key} key={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Unit
              <select value={unit} onChange={event => setUnit(event.target.value as typeof unit)}>
                <option value="cm">Centimetres</option>
                <option value="in">Inches</option>
              </select>
            </label>
          </div>
          <p>
            {measurements[measurement].instruction}
            {measurement !== 'length' && ` ${tapeFit}`}
          </p>
          <p className="pdp-muted">
            Record your measurement in {measurementUnits[unit]}. Catalogue labels:{' '}
            {variants.map(option => option.size).join(', ')}.
          </p>
          <Link
            href="/size-guide"
            className="pdp-underlined"
            onClick={() => guide.current?.close()}
          >
            Open the full size guide
          </Link>
        </div>
      </dialog>
    </>
  );
}
