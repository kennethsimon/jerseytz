import Link from 'next/link';
import Image from 'next/image';
import { LayoutGrid } from 'lucide-react';
import { teamArtwork } from '../../lib/team-artwork';
import { discoveryLinks, teamOptions, type Filters, type Scope } from '../../lib/shop';
import { useStorefront } from '../layout/StorefrontContext';

type Props = {
  scope: Scope;
  filters: Filters;
  hrefFor: (href: string) => string;
  navigate: (href: string, label: string) => void;
  pendingHref?: string;
};

export function Discovery({ scope, filters, hrefFor, navigate, pendingHref }: Props) {
  const { images, products, catalogue } = useStorefront();
  const clubs = products.filter(product => product.category === 'club');
  const nations = products.filter(product => product.category === 'national');
  const categories = discoveryLinks(scope, catalogue);
  const nationsPage = scope.discovery === 'national';
  const clubsPage = scope.discovery === 'clubs';
  const selectedLeagues = scope.league ? [scope.league] : filters.league;
  const selectedTeams = scope.club ? [scope.club] : filters.team;
  const allTeams = nationsPage
    ? { label: 'All nations', href: '/shop/national-teams', active: !selectedTeams.length }
    : { label: 'All clubs', href: '/shop/club-jerseys', active: scope.path === '/shop/club-jerseys' && !selectedTeams.length };

  const teams = clubsPage || nationsPage ? teamOptions(nationsPage ? nations : clubs).map(([slug, label]) => ({
    label,
    art: catalogue?.teams.find(team => team.slug === slug && team.image && images.has(team.image))?.image ?? teamArtwork(slug, !nationsPage, images),
    href: nationsPage ? `/shop/national-teams?team=${slug}` : `/shop/club/${slug}`,
    selected: selectedTeams.includes(slug),
  })) : [];

  function link(href: string, label: string) {
    const destination = hrefFor(href);
    if (href !== '/shop' && !href.startsWith('/shop/')) return { href: destination };

    const [path, query] = href.split('?');
    const [pendingPath, pendingQuery] = pendingHref?.split('?') ?? [];
    const isPending = path === pendingPath &&
      new URLSearchParams(query).get('team') === new URLSearchParams(pendingQuery).get('team');

    return {
      href: destination,
      prefetch: false as const,
      'data-pending': isPending ? '' : undefined,
      onNavigate: (event: { preventDefault: () => void }) => {
        event.preventDefault();
        navigate(destination, label);
      },
    };
  }

  return (
    <>
      {!!categories.length && (
        <nav className="shop-discovery" aria-label={clubsPage ? 'Browse leagues' : 'Browse categories'}>
          {categories.map(({ label, href, count }) => {
            const [path, queryString] = href.split('?');
            const league = path.startsWith('/shop/league/') ? path.slice('/shop/league/'.length) : undefined;
            const selected = league
              ? selectedLeagues.includes(league)
              : path === scope.path && (clubsPage
                ? !selectedLeagues.length
                : queryString ? filters.category.includes('training') : !filters.category.length);
            const current = selected && (!league || selectedLeagues.length === 1);
            const number = count === undefined ? null : <span className="shop-league-count" aria-label={`${count} ${count === 1 ? 'jersey' : 'jerseys'}`}>{count}</span>;

            if (count === 0) {
              return selected ? (
                <span key={href} className="shop-league-unavailable" data-selected="" aria-current={current ? 'page' : undefined} aria-disabled="true">
                  {label}{number}
                </span>
              ) : null;
            }

            return (
              <Link key={href} {...link(href, label)} data-selected={selected ? '' : undefined} aria-current={current ? 'page' : undefined}
                aria-label={selected && !current ? `${label}, selected, ${count} ${count === 1 ? 'jersey' : 'jerseys'}` : undefined}>
                {label}{number}
              </Link>
            );
          })}
        </nav>
      )}
      {!!teams.length && (
        <nav className={`shop-team-rail${teams.some(team => team.art) ? ' has-art' : ''}`} aria-label={nationsPage ? 'Browse national teams' : 'Browse clubs'}>
          <Link {...link(allTeams.href, allTeams.label)} data-selected={allTeams.active ? '' : undefined} aria-current={allTeams.active ? 'page' : undefined}>
            <span className="shop-team-art"><LayoutGrid size={23} strokeWidth={1.5} aria-hidden="true" /></span>
            <span className="shop-team-name">{allTeams.label}</span>
          </Link>
          {teams.map(team => {
            const current = team.selected && selectedTeams.length === 1;
            return (
              <Link key={team.href} {...link(team.href, team.label)} data-selected={team.selected ? '' : undefined} aria-current={current ? 'page' : undefined}
                aria-label={team.selected && !current ? `${team.label}, selected` : undefined}>
                {team.art && <span className="shop-team-art"><Image src={team.art} alt="" width={52} height={52} unoptimized /></span>}
                <span className="shop-team-name">{team.label}</span>
              </Link>
            );
          })}
        </nav>
      )}
    </>
  );
}
