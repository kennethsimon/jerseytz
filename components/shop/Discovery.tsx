import Link from 'next/link';
import Image from 'next/image';
import { LayoutGrid } from 'lucide-react';
import argentina from '../../public/images/catalogue/argentina.webp';
import germany from '../../public/images/catalogue/germany.webp';
import portugal from '../../public/images/catalogue/portugal.webp';
import spain from '../../public/images/catalogue/spain.webp';
import { products } from '../../lib/catalogue';
import { clubCrestImage } from '../../lib/image-paths';
import { discoveryLinks, teamOptions, type Filters, type Scope } from '../../lib/shop';
import { useStorefront } from '../layout/StorefrontContext';

const flags = new Map([['argentina', argentina], ['germany', germany], ['portugal', portugal], ['spain', spain]]);
const clubs = products.filter(product => product.category === 'club');
const nations = products.filter(product => product.category === 'national');

export function Discovery({ scope, filters }: { scope: Scope; filters: Filters }) {
  const { images } = useStorefront();
  const categories = discoveryLinks(scope);
  const nationsPage = scope.discovery === 'national';
  const clubsPage = scope.discovery === 'clubs';
  const leagueFilter = scope.path === '/shop/club-jerseys' && filters.league.length === 1 ? filters.league[0] : undefined;
  const clubFilter = clubsPage && !scope.club && filters.team.length === 1 ? filters.team[0] : undefined;
  const allTeams = nationsPage
    ? { label: 'All nations', href: '/shop/national-teams', active: !filters.team.length }
    : { label: 'All clubs', href: '/shop/club-jerseys', active: scope.path === '/shop/club-jerseys' && !filters.team.length };

  const teams = clubsPage || nationsPage ? teamOptions(nationsPage ? nations : clubs).map(([slug, label]) => {
    const crest = clubCrestImage(slug);
    const preview = clubs.find(product => product.teamSlug === slug)?.images.find(path => images.has(path));
    const flag = nationsPage ? flags.get(slug) : undefined;
    const art = nationsPage ? flag : images.has(crest) ? crest : preview;
    return {
      label, art, flag: !!flag, jersey: !!preview && art === preview,
      href: nationsPage ? `/shop/national-teams?team=${slug}` : `/shop/club/${slug}`,
      active: nationsPage ? filters.team.length === 1 && filters.team[0] === slug : (scope.club ?? clubFilter) === slug,
    };
  }) : [];

  return (
    <>
      {!!categories.length && (
        <nav className="shop-discovery" aria-label={clubsPage ? 'Browse leagues' : 'Browse categories'}>
          {categories.map(({ label, href, count }) => {
            const [path, queryString] = href.split('?');
            const active = leagueFilter
              ? path === `/shop/league/${leagueFilter}`
              : path === scope.path && (queryString ? filters.category.includes('training') : !filters.category.length);
            return (
              <Link key={href} href={href} aria-current={active ? 'page' : undefined} title={count === 0 ? 'No jerseys in this league yet' : undefined}>
                {label}
                {count !== undefined && <span className="shop-league-count" aria-label={`${count} jerseys`}>{count}</span>}
              </Link>
            );
          })}
        </nav>
      )}
      {!!teams.length && (
        <nav className={`shop-team-rail${teams.some(team => team.art) ? ' has-art' : ''}`} aria-label={nationsPage ? 'Browse national teams' : 'Browse clubs'}>
          <Link href={allTeams.href} aria-current={allTeams.active ? 'page' : undefined}>
            <span className="shop-team-art"><LayoutGrid size={23} strokeWidth={1.5} aria-hidden="true" /></span>
            <span>{allTeams.label}</span>
          </Link>
          {teams.map(team => (
            <Link key={team.href} href={team.href} aria-current={team.active ? 'page' : undefined}>
              {team.art && (
                <span className={`shop-team-art${team.jersey ? ' jersey-art' : ''}`}>
                  <Image src={team.art} alt="" width={60} height={54} unoptimized={team.flag} />
                </span>
              )}
              <span>{team.label}</span>
            </Link>
          ))}
        </nav>
      )}
    </>
  );
}
