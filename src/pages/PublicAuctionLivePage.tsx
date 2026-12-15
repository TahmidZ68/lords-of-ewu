import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Gavel, Shield, Sparkles, Timer } from 'lucide-react';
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
import { cn, resolveImageUrl } from '@/lib/utils';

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

  const latestSold = recentlySold[0] ?? null;
  const lastSeenSoldIdRef = useRef<string | null>(null);
  const hasInitializedSoldRef = useRef(false);
  const [soldBanner, setSoldBanner] = useState<{
    playerName: string;
    playerCode: string;
    category: string;
    photoUrl: string | null;
    teamName: string;
    soldPrice: number;
  } | null>(null);

  useEffect(() => {
    if (!hasInitializedSoldRef.current) {
      if (pool.length > 0) {
        lastSeenSoldIdRef.current = latestSold?.id ?? null;
        hasInitializedSoldRef.current = true;
      }
      return;
    }

    if (latestSold && latestSold.id !== lastSeenSoldIdRef.current) {
      lastSeenSoldIdRef.current = latestSold.id;
      const buyer = teams.find((t) => t.team_id === latestSold.sold_to_team_id);
      setSoldBanner({
        playerName: latestSold.player_name,
        playerCode: latestSold.player_code,
        category: latestSold.category,
        photoUrl: latestSold.photo_url,
        teamName: buyer?.team?.name || buyer?.representative_name || 'Winning Squad',
        soldPrice: Number(latestSold.sold_price ?? 0),
      });

      const timer = setTimeout(() => setSoldBanner(null), 4500);
      return () => clearTimeout(timer);
    }
  }, [latestSold, pool.length, teams]);

  return (
    <div className="min-h-screen bg-charcoal text-cream pitch-lines">
      <SeoHead title="Live Player Auction" />

      {/* Broadcast SOLD Celebration Overlay */}
      <AnimatePresence>
        {soldBanner && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSoldBanner(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.72, y: 30, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.88, y: -20, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 260, damping: 20 }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-xl overflow-hidden rounded-sm border-2 border-gold bg-gradient-to-br from-forest via-forest-900 to-charcoal p-8 text-center shadow-[0_0_80px_rgba(212,175,55,0.45)]"
            >
              <motion.div
                initial={{ scale: 1.8, rotate: -14, opacity: 0 }}
                animate={{ scale: 1, rotate: -4, opacity: 1 }}
                transition={{ delay: 0.12, type: 'spring', stiffness: 300, damping: 18 }}
                className="mx-auto mb-5 inline-flex items-center gap-2 rounded-sm border-2 border-gold bg-gold px-5 py-1.5 font-display text-xl font-black uppercase tracking-[0.25em] text-charcoal shadow-lg"
              >
                <Gavel className="h-5 w-5" />
                SOLD!
                <Sparkles className="h-5 w-5" />
              </motion.div>

              <div className="mx-auto mb-4 flex h-32 w-28 items-center justify-center overflow-hidden rounded-sm border-2 border-gold bg-forest-800 text-3xl font-bold text-gold shadow-xl">
                {soldBanner.photoUrl ? (
                  <img
                    src={resolveImageUrl(soldBanner.photoUrl) ?? undefined}
                    alt={soldBanner.playerName}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  soldBanner.playerName.slice(0, 2).toUpperCase()
                )}
              </div>

              <p className="font-display text-xs font-bold uppercase tracking-[0.22em] text-gold/90">
                {soldBanner.playerCode} ·{' '}
                {soldBanner.category === 'GK' ? 'Goalkeeper' : `Plot ${soldBanner.category}`}
              </p>
              <h2 className="mt-1 font-serif text-3xl font-bold text-cream sm:text-4xl">
                {soldBanner.playerName}
              </h2>

              <div className="mt-6 rounded-sm border border-gold/40 bg-charcoal/80 px-6 py-4">
                <p className="text-xs uppercase tracking-[0.2em] text-cream/60">Sold To</p>
                <p className="mt-1 font-serif text-2xl font-bold text-gold">
                  {soldBanner.teamName}
                </p>
                <p className="mt-2 font-display text-3xl font-black text-cream">
                  {soldBanner.soldPrice.toLocaleString()}{' '}
                  <span className="text-sm font-semibold uppercase tracking-wider text-gold">
                    pts
                  </span>
                </p>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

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
                      src={resolveImageUrl(currentLot.photo_url) ?? undefined}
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
