import type { Metadata } from 'next';
import Image from 'next/image';
import supporters from '../../public/images/storefront/clubs.webp';
import './auth.css';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <div className="shell auth-shell auth-layout">
    <figure className="auth-editorial">
      <div className="auth-editorial-image">
        <Image src={supporters} alt="Football supporters in striped jerseys gathering on a city street" fill sizes="(max-width: 820px) 1px, (max-width: 1320px) 46vw, 608px" />
      </div>
      <figcaption>
        <span>More than a jersey<span aria-hidden="true">.</span></span>
        <p>Your club. Your colours. Your community.</p>
      </figcaption>
    </figure>
    <div className="auth-column">{children}</div>
  </div>;
}
