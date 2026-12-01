import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AuthScreen } from '../../../../../components/auth/AuthScreen';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Authentication Development Preview | JerseyTZ' };

export default async function AuthPreview({ params }: PageProps<'/dev/auth/[screen]'>) {
  if (process.env.NODE_ENV !== 'development') notFound();
  const { screen } = await params;
  const [{ fixtures }, { AuthSuccessPreview }] = await Promise.all([import('../fixtures'), import('../confirmation')]);
  if (!Object.hasOwn(fixtures, screen)) notFound();
  const fixture = fixtures[screen];

  return <>
    <div className="auth-dev">
      <p><strong>Development preview</strong><br />Sample screens. No account or message is created.</p>
      <details>
        <summary>Preview screens</summary>
        <nav aria-label="Authentication preview screens">
          {Object.entries(fixtures).map(([key, value]) => <Link href={`/dev/auth/${key}`} key={key} aria-current={key === screen ? 'page' : undefined}>{value.label}</Link>)}
        </nav>
      </details>
    </div>
    {'confirmation' in fixture ? <AuthSuccessPreview reset={fixture.confirmation === 'reset'} />
      : <AuthScreen key={screen} route={fixture.route} preview={fixture.preview} />}
  </>;
}
