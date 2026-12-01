import Link from 'next/link';
import type { PublicStorefrontCms } from '../../lib/local-cms';
import { editorialRoutes, photoCredits } from '../../lib/storefront-config';

const defaultColumns = [
  { title: 'Shop', links: [
    ['National teams', '/shop/national-teams'], ['Club jerseys', '/shop/club-jerseys'],
    ['Retro jerseys', editorialRoutes['retro-jerseys']], ['New arrivals', editorialRoutes['new-arrivals']],
    ['Collections', editorialRoutes.collections],
  ] },
  { title: 'Customer Service', links: [
    ['Help Center', '/help'], ['Contact', '/contact'], ['Delivery information', '/delivery'],
    ['Returns and exchanges', '/returns'], ['Size guide', '/size-guide'],
  ] },
  { title: 'About JerseyTZ', links: [['Our story', '/our-story'], ['Privacy', '/privacy'], ['Terms', '/terms']] },
  { title: 'Customer Account', links: [
    ['Wishlist', '/wishlist'], ['Account', '/account'], ['Track an order', '/track-order'],
    ['Payment information', '/payment-information'],
  ] },
] as const;

export function Footer({ cms }: { cms?: PublicStorefrontCms }) {
  const columns = cms?.navigation.footerColumns.length
    ? cms.navigation.footerColumns.map(col => ({
        title: col.title,
        links: col.items.filter(i => i.visible).map(i => [i.label, i.href, i.openInNewTab] as const),
      }))
    : defaultColumns.map(col => ({
        title: col.title,
        links: col.links.map(([l, h]) => [l, h, false] as const),
      }));

  const logoPrimary = cms?.settings.logoPrimary || 'JERSEY';
  const logoAccent = cms?.settings.logoAccent || 'TZ';
  const tagline = cms?.settings.tagline || 'Football jerseys for Tanzania.';
  const copyright = cms?.settings.footerCopyright || '© JerseyTZ';
  const socials = cms ? Object.entries(cms.settings.socialLinks).filter(([, url]) => !!url) : [];

  return <footer className="site-footer">
    <div className="shell">
      <div className="footer-grid">
        <div className="footer-brand">
          <Link href="/" className="wordmark" aria-label={`${cms?.settings.storeName || 'JerseyTZ'} home`}>{logoPrimary}<strong>{logoAccent}</strong><span>.</span></Link>
          <p>{tagline}</p>
          {socials.length > 0 && (
            <div style={{ display: 'flex', gap: 12, marginTop: 10, fontSize: 12 }}>
              {socials.map(([network, url]) => (
                <a key={network} href={url} target="_blank" rel="noopener noreferrer" style={{ textTransform: 'capitalize' }}>
                  {network}
                </a>
              ))}
            </div>
          )}
        </div>
        {columns.map(({ title, links }) => <div key={title}><h2>{title}</h2>
          {links.map(([label, href, newTab]) => (
            newTab
              ? <a key={`${label}-${href}`} href={href} target="_blank" rel="noopener noreferrer">{label}</a>
              : <Link key={`${label}-${href}`} href={href}>{label}</Link>
          ))}
        </div>)}
      </div>
      <div className="footer-bottom"><small>{copyright}</small><small><a href={photoCredits}>Photo credits</a></small><small>Tanzania · TZS</small></div>
    </div>
  </footer>;
}
