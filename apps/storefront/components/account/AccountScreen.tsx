import Link from 'next/link';
import { ArrowRight, ChevronRight, Heart, MapPin, ShieldCheck, UserRound } from 'lucide-react';
import type { AccountData, AccountOrder, AccountState } from '../../lib/account/model';
import { accountHref, accountSections, type AccountPage } from '../../lib/account/routes';
import { AccountNav } from './AccountNav';
import { AccountAddresses } from './Addresses';
import { AccountOrders, OrderRows } from './Orders';
import { AccountOrderDetail } from './OrderDetail';
import { AccountReturnsSection, AccountSupportSection } from './AccountReturnsAndSupport';
import { AccountPreferences, AccountProfile, AccountSecurity } from './Settings';

const shortcuts = [
  ['profile', 'Personal information', UserRound],
  ['addresses', 'Saved addresses', MapPin],
  ['wishlist', 'Wishlist', Heart],
  ['security', 'Account security', ShieldCheck],
] as const;

export function AccountScreen({
  page,
  data,
  order,
  preview = false,
  state = 'ready',
  profileEditing = false,
}: {
  page: AccountPage;
  data: AccountData;
  order?: AccountOrder;
  preview?: boolean;
  state?: AccountState;
  profileEditing?: boolean;
}) {
  const detail = 'reference' in page;
  const title = detail
    ? page.tracking
      ? 'Track your order'
      : 'Order details'
    : accountSections[page.section].title;
  const overview = page.section === 'overview';
  const back = accountHref('overview', preview);

  return (
    <div className="shell account-shell">
      <nav className="account-breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link>
        <ChevronRight size={13} aria-hidden="true" />
        {overview ? (
          <span aria-current="page">My account</span>
        ) : (
          <>
            <Link href={back}>My account</Link>
            <ChevronRight size={13} aria-hidden="true" />
            {detail && (
              <>
                <Link href={accountHref('orders', preview)}>My orders</Link>
                <ChevronRight size={13} aria-hidden="true" />
              </>
            )}
            <span aria-current="page">{title}</span>
          </>
        )}
      </nav>
      {preview && (
        <div className="account-preview">
          <p>
            <strong>Development preview</strong>{' '}
            <span>Sample account. Changes apply to this visit only.</span>
          </p>
          <details>
            <summary>Preview states</summary>
            <nav aria-label="Account preview states">
              <Link href="/dev/account">Overview</Link>
              <Link href="/dev/account/new">New customer</Link>
              <Link href="/dev/account/orders">Order history</Link>
              <Link href="/dev/account/empty-orders">Empty order history</Link>
              <Link href="/dev/account/loading">Loading orders</Link>
              <Link href="/dev/account/error">Network error</Link>
              <Link href="/dev/account/addresses">Saved addresses</Link>
              <Link href="/dev/account/empty-addresses">Empty addresses</Link>
              <Link href="/dev/account/edit-profile">Profile editing</Link>
              <Link href="/dev/account/profile-loading">Loading profile</Link>
              <Link href="/dev/account/profile-error">Profile save error</Link>
              <Link href="/dev/account/security">Password validation</Link>
              <Link href="/dev/account/security-loading">Updating password</Link>
            </nav>
          </details>
        </div>
      )}
      <header className="account-title">
        <h1>{title}</h1>
        {overview && <p>Your JerseyTZ experience, all in one place.</p>}
      </header>
      <div className="account-layout">
        <AccountNav section={page.section} preview={preview} />
        <div className="account-content">
          {overview && (
            <>
              <section className="account-welcome">
                <h2>
                  {data.profile.firstName
                    ? `Welcome to the club, ${data.profile.firstName}.`
                    : 'Welcome to the club.'}
                </h2>
                <p>Your next matchday starts here.</p>
              </section>
              <section className="account-section">
                <header className="account-section-heading">
                  <h2>Recent orders</h2>
                  <Link className="account-text" href={accountHref('orders', preview)}>
                    View all orders
                  </Link>
                </header>
                <OrderRows orders={data.orders.slice(0, 2)} preview={preview} />
              </section>
              <section className="account-section">
                <h2>Manage your account</h2>
                <div className="account-shortcuts">
                  {shortcuts.map(([section, label, Icon]) => (
                    <Link href={accountHref(section, preview)} key={section}>
                      <Icon size={18} strokeWidth={1.6} aria-hidden="true" />
                      <span>{label}</span>
                      <ArrowRight size={16} aria-hidden="true" />
                    </Link>
                  ))}
                </div>
              </section>
            </>
          )}
          {page.section === 'orders' &&
            (detail && order ? (
              <AccountOrderDetail order={order} tracking={page.tracking} preview={preview} />
            ) : (
              <AccountOrders orders={data.orders} state={state} preview={preview} />
            ))}
          {page.section === 'addresses' && (
            <AccountAddresses addresses={data.addresses} preview={preview} />
          )}
          {page.section === 'profile' &&
            (state === 'loading' ? (
              <div className="account-state" role="status" aria-busy="true">
                Loading personal information…
              </div>
            ) : (
              <AccountProfile
                profile={data.profile}
                preview={preview}
                editing={profileEditing}
                fail={state === 'error'}
              />
            ))}
          {page.section === 'security' && (
            <AccountSecurity
              busy={state === 'loading'}
              preview={preview}
              sessions={data.sessions ?? []}
            />
          )}
          {page.section === 'preferences' && (
            <AccountPreferences preferences={data.preferences} preview={preview} />
          )}
          {page.section === 'returns' && (
            <AccountReturnsSection
              orders={data.orders}
              preview={preview}
              create={'create' in page && page.create}
            />
          )}
          {page.section === 'support' && (
            <AccountSupportSection
              orders={data.orders}
              preview={preview}
              ticketId={'ticketId' in page ? page.ticketId : undefined}
            />
          )}
        </div>
      </div>
    </div>
  );
}
