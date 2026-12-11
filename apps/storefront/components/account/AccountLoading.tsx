import { Skeleton } from '../shared/Loading';
import { accountSections, type AccountPage } from '../../lib/account/routes';

export function AccountLoading({ section }: { section: AccountPage['section'] }) {
  const title = accountSections[section].title;
  const orders = section === 'orders';

  return <div className="shell account-shell store-account-loading">
    <p className="shopping-sr-only" role="status">{orders ? 'Loading order history…' : 'Loading your account…'}</p>
    <div className="account-title"><h1>{title}</h1></div>
    <div className="account-layout" aria-hidden="true">
      <Skeleton className="account-aside store-account-nav-placeholder" />
      <div className="account-content store-skeleton-rows">
        {orders ? Array.from({ length: 3 }, (_, index) => (
          <div className="store-account-order-placeholder" key={index}>
            <Skeleton className="store-skeleton-title" />
            <Skeleton className="store-skeleton-meta" />
          </div>
        )) : <>
          <Skeleton className="store-skeleton-title" />
          <Skeleton className="store-skeleton-field" />
          <Skeleton className="store-skeleton-field" />
        </>}
      </div>
    </div>
  </div>;
}
