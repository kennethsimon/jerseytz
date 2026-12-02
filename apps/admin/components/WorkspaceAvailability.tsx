import Link from 'next/link';
import { notFound } from 'next/navigation';
import { canAccessRoute } from '../lib/settings/permissions';
import { resolveActiveStaffContext } from '../lib/settings/server';
import { PageHeading, Section } from './catalogue/Controls';

export async function workspaceAvailability(
  path: string,
  title: string,
  description: string,
  links: readonly { href: string; label: string; settingsAccess?: boolean }[] = [],
) {
  const { access, permissionsSet: permissions } = await resolveActiveStaffContext();
  if (access.mode === 'preview') return null;

  if (!canAccessRoute(path, permissions)) notFound();

  const availableLinks = links.filter(
    link =>
      canAccessRoute(link.href, permissions) &&
      (!link.settingsAccess || permissions.has('settings.manage')),
  );
  return (
    <div className="inv-stack">
      <PageHeading title={title} />
      <Section title={availableLinks.length ? 'Available workspaces' : 'Workspace pending'}>
        <p className="catalog-muted">{description}</p>
        {availableLinks.length > 0 && (
          <div className="catalog-actions">
            {availableLinks.map(link => (
              <Link key={link.href} href={link.href} className="catalog-button">
                {link.label}
              </Link>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}
