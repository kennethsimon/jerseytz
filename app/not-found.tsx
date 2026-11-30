import { Action } from '../components/support/SupportPage';

export default function NotFound() {
  return <div className="shell support-recovery">
    <p className="support-kicker">404 · Page not found</p>
    <h1>Offside.</h1>
    <p>Looks like this page has gone beyond the touchline.</p>
    <div className="support-actions">
      <Action primary href="/" label="Return home" />
      <Action href="/shop" label="Explore jerseys" />
      <Action href="/search" label="Search jerseys" />
    </div>
  </div>;
}
