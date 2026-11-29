import type { Info } from './Header';

export function Footer({ onInfo, onShop, onWishlist }: { onInfo: (title: Info) => void; onShop: () => void; onWishlist: () => void }) {
  return (
    <footer className="site-footer">
      <div className="shell">
        <div className="footer-grid">
          <div className="footer-brand">
            <a href="/" className="wordmark" aria-label="JerseyTZ home">JERSEY<strong>TZ</strong><span>.</span></a>
            <p>Football jerseys for Tanzania.</p>
          </div>
          <div><h2>Shop</h2><a href="#national" onClick={onShop}>National teams</a><a href="#clubs" onClick={onShop}>Club jerseys</a><a href="#collections" onClick={onShop}>Collections</a></div>
          <div><h2>Customer Service</h2><button onClick={() => onInfo('Help Center')}>Help Center</button><button onClick={() => onInfo('Contact')}>Contact</button></div>
          <div><h2>About JerseyTZ</h2><button onClick={() => onInfo('Our Story')}>Our story</button><button onClick={() => onInfo('Social Media')}>Social media</button></div>
          <div><h2>Customer Account</h2><button onClick={onWishlist}>Wishlist</button><button onClick={() => onInfo('Customer Account')}>Account</button><button onClick={() => onInfo('Payment Information')}>Payment information</button></div>
        </div>
        <div className="footer-bottom"><small>© JerseyTZ</small><small><a href="https://github.com/kennethsimon/jerseytz/blob/main/public/images/README.md#bundled-storefront-photographs">Photo credits</a></small><small>Tanzania · TZS</small></div>
      </div>
    </footer>
  );
}
