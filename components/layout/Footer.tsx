import Link from 'next/link';
import { editorialRoutes, photoCredits } from '../../lib/storefront-config';

const columns = [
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

export function Footer() {
  return <footer className="site-footer">
    <div className="shell">
      <div className="footer-grid">
        <div className="footer-brand">
          <Link href="/" className="wordmark" aria-label="JerseyTZ home">JERSEY<strong>TZ</strong><span>.</span></Link>
          <p>Football jerseys for Tanzania.</p>
        </div>
        {columns.map(({ title, links }) => <div key={title}><h2>{title}</h2>
          {links.map(([label, href]) => <Link key={href} href={href}>{label}</Link>)}
        </div>)}
      </div>
      <div className="footer-bottom"><small>© JerseyTZ</small><small><a href={photoCredits}>Photo credits</a></small><small>Tanzania · TZS</small></div>
    </div>
  </footer>;
}
