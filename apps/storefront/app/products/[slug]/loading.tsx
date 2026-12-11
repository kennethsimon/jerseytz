import { Skeleton } from '../../../components/shared/Loading';
import '../../shop.css';
import '../../product.css';

export default function ProductLoading() {
  return <div className="shell pdp-page">
    <p className="shopping-sr-only" role="status">Loading jersey details…</p>
    <div className="shop-breadcrumb" aria-hidden="true"><Skeleton className="store-skeleton-title" /></div>
    <div className="pdp-layout" aria-hidden="true">
      <div className="pdp-gallery has-thumbnails">
        <div className="pdp-thumbnails">
          <Skeleton className="pdp-thumb" />
          <Skeleton className="pdp-thumb" />
        </div>
        <div className="pdp-gallery-main"><div className="pdp-slide store-skeleton" /></div>
      </div>
      <div className="pdp-buy">
        <Skeleton className="pdp-skeleton-heading" />
        <Skeleton className="store-skeleton-meta" />
        <Skeleton className="store-skeleton-price" />
        <Skeleton className="store-skeleton-line" />
        <div className="pdp-sizes">{Array.from({ length: 6 }, (_, index) => <Skeleton key={index} />)}</div>
        <Skeleton className="store-skeleton-field" />
        <Skeleton className="store-skeleton-field" />
      </div>
    </div>
    <div className="pdp-information" aria-hidden="true">
      <Skeleton className="store-skeleton-title" />
      <Skeleton className="store-skeleton-field" />
    </div>
  </div>;
}
