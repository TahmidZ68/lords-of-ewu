import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Gavel, Shield, Timer } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { ClubCrest } from '@/components/common/ClubCrest';
import { SeoHead } from '@/components/common/SeoHead';
import {
  useAuction,
  useAuctionList,
  useAuctionRealtime,
  useAuctionTeams,
  usePublicAuctionPool,
} from '@/hooks/useAuction';
import { cn } from '@/lib/utils';

export function PublicAuctionLivePage() {
  const { auctionId: routeId } = useParams();
  const { data: auctions = [] } = useAuctionList();
  const activeId =
    routeId ??
    auctions.find((a) => a.status === 'live')?.id ??
    auctions[0]?.id;

  useAuctionRealtime(activeId);
  const { data: auction } = useAuction(activeId);
  const { data: teams = [] } = useAuctionTeams(activeId);
  const { data: pool = [] } = usePublicAuctionPool(activeId);

  const [secondsLeft, setSecondsLeft] = useState(0);
  useEffect(() => {
    if (!auction) return;
    if (auction.status === 'paused' && auction.timer_paused_remaining !== null) {
      setSecondsLeft(auction.timer_paused_remaining);
      return;
    }
    if (!auction.timer_ends_at) {
      setSecondsLeft(0);
      return;
    }
    const tick = () => {
      const diff = Math.max(
        0,
        Math.ceil((new Date(auction.timer_ends_at!).getTime() - Date.now()) / 1000)
      );
      setSecondsLeft(diff);
    };
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [auction]);

  const currentLot = pool.find((p) => p.id === auction?.current_pool_id) ?? null;
  const highestTeam = teams.find((t) => t.team_id === auction?.highest_team_id) ?? null;
  const recentlySold = pool
    .filter((p) => p.status === 'sold')
    .sort((a, b) => new Date(b.sold_at || 0).getTime() - new Date(a.sold_at || 0).getTime())
    .slice(0, 6);

  return (
    <div className="min-h-screen bg-charcoal text-cream pitch-lines">
      <SeoHead title="Live Player Auction" />

      <div className="mx-auto max-w-[1800px] px-6 py-6 space-y-6">
        {/* Top Broadcast Bar */}
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-sm border border-gold/40 bg-forest px-6 py-4 shadow-xl">
          <div className="flex items-center gap-4">
            <ClubCrest size="md" />
            <div>
              <p className="font-display text-xs font-bold uppercase tracking-[0.28em] text-gold">
                Lords Cup Live Player Auction
              </p>
              <h1 className="font-serif text-2xl font-bold text-cream md:text-3xl">
                {auction?.title || 'Lords Cup Player Auction'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-4">
            {currentLot && (
              <Badge variant="gold" className="px-4 py-1.5 text-sm">
                {currentLot.category === 'GK' ? 'Goalkeeper (GK)' : `Plot ${currentLot.category}`}
              </Badge>
            )}
            <Badge variant={auction?.status === 'live' ? 'gold' : 'muted'} className="px-3 py-1">
              {auction?.status?.toUpperCase() || 'READY'}
            </Badge>
            <div className="flex items-center gap-2 rounded-sm border border-gold/50 bg-charcoal px-4 py-2">
              <Timer className="h-5 w-5 text-gold" />
              <span className="font-display text-3xl font-bold text-gold">{secondsLeft}s</span>
            </div>
          </div>
        </header>

        {/* Main Stage */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Active Player Card */}
          <div className="rounded-sm border-2 border-gold/50 bg-forest-900/95 p-8 shadow-2xl lg:col-span-7">
            {currentLot ? (
              <div className="flex flex-col items-center gap-8 sm:flex-row">
                <div className="flex h-64 w-56 shrink-0 items-center justify-center overflow-hidden rounded-sm border-2 border-gold bg-forest-800 text-5xl font-bold text-gold shadow-lg">
                  {currentLot.photo_url ? (
                    <img
                      src={currentLot.photo_url}
                      alt={currentLot.player_name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    currentLot.player_name.slice(0, 2).toUpperCase()
                  )}
                </div>

                <div className="flex-1 space-y-4 text-center sm:text-left">
                  <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                    <Badge variant="gold">{currentLot.player_code}</Badge>
                    <Badge variant="outline" className="border-cream/30 text-cream">
                      {currentLot.category === 'GK'
                        ? 'Goalkeeper'
                        : `Plot ${currentLot.category}`}
                    </Badge>
                    {currentLot.preferred_position && (
                      <Badge variant="muted">{currentLot.preferred_position}</Badge>
                    )}
                  </div>

                  <h2 className="font-serif text-4xl font-extrabold text-cream md:text-5xl">
                    {currentLot.player_name}
                  </h2>

                  <p className="text-sm text-cream/75">
                    Base Price:{' '}
                    <strong className="text-gold">
                      {Number(currentLot.base_price).toLocaleString()} coins
                    </strong>
                  </p>

                  <div className="rounded-sm border border-gold/40 bg-charcoal/90 p-5">
                    <p className="font-display text-xs font-bold uppercase tracking-[0.24em] text-gold">
                      Current Highest Bid
                    </p>
                    <p className="mt-1 font-display text-5xl font-extrabold text-cream md:text-6xl">
                      {Number(auction?.current_bid || 0).toLocaleString()}{' '}
                      <span className="text-2xl text-gold">COINS</span>
                    </p>
                    <p className="mt-2 font-serif text-xl font-bold text-gold">
                      {highestTeam
                        ? `Leading Team: ${highestTeam.team?.name}`
                        : 'Awaiting Opening Bid'}
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex h-64 flex-col items-center justify-center text-center">
                <Gavel className="h-12 w-12 text-gold" />
                <p className="mt-4 font-serif text-3xl font-bold text-cream">
                  Awaiting Next Player
                </p>
                <p className="mt-2 text-sm text-cream/70">
                  The auctioneer is selecting the next player from the pool.
                </p>
              </div>
            )}
          </div>

          {/* Recently Sold Ticker */}
          <div className="rounded-sm border border-gold/30 bg-forest-900/90 p-6 lg:col-span-5">
            <h3 className="font-display text-sm font-bold uppercase tracking-[0.24em] text-gold">
              Recently Sold Players
            </h3>
            {recentlySold.length > 0 ? (
              <ul className="mt-4 space-y-2.5">
                {recentlySold.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between rounded-sm border border-gold/20 bg-charcoal/70 px-4 py-3"
                  >
                    <div>
                      <p className="font-serif text-base font-bold text-cream">
                        {item.player_name}
                      </p>
                      <p className="text-xs text-cream/70">
                        {item.category === 'GK' ? 'GK' : `Plot ${item.category}`} →{' '}
                        <span className="text-gold">{item.sold_to_team_name}</span>
                      </p>
                    </div>
                    <span className="font-display text-xl font-bold text-gold">
                      {Number(item.sold_price).toLocaleString()}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 text-sm text-cream/60">No players sold yet.</p>
            )}
          </div>
        </div>

        {/* Dynamic Participating Teams Grid (4, 8, 10, 12+ teams automatically) */}
        <div>
          <h3 className="mb-3 font-display text-xs font-bold uppercase tracking-[0.24em] text-gold">
            Participating Teams &amp; Remaining Budgets ({teams.length})
          </h3>
          <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-4">
            {teams.map((at) => {
              const isLeading = auction?.highest_team_id === at.team_id;
              return (
                <div
                  key={at.id}
                  className={cn(
                    'rounded-sm border p-4 transition-all',
                    isLeading
                      ? 'border-2 border-gold bg-forest shadow-xl ring-2 ring-gold/40'
                      : 'border-gold/25 bg-forest-900/80'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Shield className="h-4 w-4 shrink-0 text-gold" />
                      <p className="truncate font-serif text-base font-bold text-cream">
                        {at.team?.name}
                      </p>
                    </div>
                    <Badge variant={isLeading ? 'gold' : 'muted'} className="text-[10px]">
                      {at.players_purchased}
                    </Badge>
                  </div>
                  <p className="mt-1 truncate text-xs text-cream/65">
                    {at.original_plot ? `Plot ${at.original_plot} · ` : ''}
                    Rep: {at.representative_name || '—'}
                  </p>
                  <div className="mt-2 flex items-baseline justify-between gap-2">
                    <p className="font-display text-2xl font-bold text-gold">
                      {Number(at.remaining_budget).toLocaleString()}
                    </p>
                    <p className="text-[11px] text-cream/60">
                      Spent: {Number(at.spent_amount).toLocaleString()}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
