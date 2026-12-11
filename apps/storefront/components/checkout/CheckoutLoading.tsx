import { Skeleton } from '../shared/Loading';

export function CheckoutLoading() {
  return <>
    <p className="shopping-sr-only" role="status">Loading your checkout…</p>
    <div className="checkout-layout" aria-hidden="true">
      <div className="checkout-order store-skeleton-rows">
        <Skeleton className="store-skeleton-title" />
        <Skeleton className="store-skeleton-field" />
        <Skeleton className="store-skeleton-line" />
      </div>
      <div className="checkout-form">
        {[4, 2].map(fields => <div className="checkout-section store-skeleton-rows" key={fields}>
          <Skeleton className="store-skeleton-title" />
          <div className="checkout-fields">
            {Array.from({ length: fields }, (_, index) => <Skeleton className="store-skeleton-field" key={index} />)}
          </div>
        </div>)}
      </div>
    </div>
  </>;
}
