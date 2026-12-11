export function Skeleton({ className = '' }: { className?: string }) {
  return <span className={`store-skeleton ${className}`} aria-hidden="true" />;
}

export function ProductGridSkeleton({ count = 4 }: { count?: number }) {
  return <div className="product-grid store-skeleton-grid" aria-hidden="true">
    {Array.from({ length: count }, (_, index) => (
      <div className="product" key={index}>
        <div className="product-image store-skeleton">
          <Skeleton className="store-skeleton-heart" />
        </div>
        <div className="product-info">
          <Skeleton className="store-skeleton-title" />
          <Skeleton className="store-skeleton-meta" />
          <Skeleton className="store-skeleton-price" />
        </div>
      </div>
    ))}
  </div>;
}

export function BagSkeleton() {
  return <div className="shopping-bag-layout" aria-hidden="true">
    <div className="shopping-items">
      {Array.from({ length: 2 }, (_, index) => <div className="shopping-item" key={index}>
        <Skeleton className="shopping-photo" />
        <div className="shopping-item-info store-skeleton-rows">
          <Skeleton className="store-skeleton-title" />
          <Skeleton className="store-skeleton-meta" />
          <Skeleton className="store-skeleton-price" />
        </div>
      </div>)}
    </div>
    <div className="shopping-summary store-skeleton-rows">
      <Skeleton className="store-skeleton-title" />
      <Skeleton className="store-skeleton-line" />
      <Skeleton className="store-skeleton-field" />
    </div>
  </div>;
}
