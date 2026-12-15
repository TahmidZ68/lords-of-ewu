import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  ExternalLink,
  Gavel,
  Pause,
  Play,
  RotateCcw,
  Shuffle,
  SkipForward,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SeoHead } from '@/components/common/SeoHead';
import {
  useAuction,
  useAuctionBids,
  useAuctionList,
  useAuctionPool,
  useAuctionRealtime,
  useAuctionTeams,
} from '@/hooks/useAuction';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import type { AuctionCategory } from '@/types/database';

const BID_CATEGORIES: AuctionCategory[] = ['A', 'B', 'C', 'D', 'E', 'GK'];

export function AdminLiveAuctionRoomPage() {
  const { can } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const canManage = can('manage_tournaments');

  const { data: auctions = [] } = useAuctionList();
  const [auctionId, setAuctionId] = useState('');

  useEffect(() => {
    if (auctions.length > 0 && !auctionId) {
      const live = auctions.find((a) => a.status === 'live') ?? auctions[0];
      setAuctionId(live.id);
    }
  }, [auctions, auctionId]);

  useAuctionRealtime(auctionId);
  const { data: auction } = useAuction(auctionId);
  const { data: teams = [] } = useAuctionTeams(auctionId);
  const { data: pool = [] } = useAuctionPool(auctionId);
  const { data: bids = [] } = useAuctionBids(auctionId, auction?.current_pool_id);

  const [selectedCategory, setSelectedCategory] = useState<AuctionCategory>('A');
  const [includeUnsold, setIncludeUnsold] = useState(false);
  const [manualPoolId, setManualPoolId] = useState('');
  const [customTeamId, setCustomTeamId] = useState('');
  const [customAmount, setCustomAmount] = useState('');
  const [busy, setBusy] = useState(false);

  // Live countdown display
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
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
  const availableInCat = pool.filter(
    (p) =>
      p.category === selectedCategory &&
      !p.is_bidder &&
      (p.status === 'available' || (includeUnsold && p.status === 'unsold'))
  );

  const nextBidAmount = currentLot
    ? auction?.highest_team_id
      ? Number(auction.current_bid) + Number(auction.min_increment)
      : Number(currentLot.base_price)
    : 0;

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ['auction', auctionId] });
    qc.invalidateQueries({ queryKey: ['auction_teams', auctionId] });
    qc.invalidateQueries({ queryKey: ['auction_pool', auctionId] });
    qc.invalidateQueries({ queryKey: ['auction_bids', auctionId] });
    qc.invalidateQueries({ queryKey: ['auctions_list'] });
  };

  const selectPlayer = async (poolId?: string) => {
    if (!supabase || !auction || !canManage) return;
    setBusy(true);
    const { error } = await supabase.rpc('select_next_auction_player', {
      p_auction_id: auction.id,
      p_category: selectedCategory,
      p_pool_id: poolId || null,
      p_include_unsold: includeUnsold,
    });
    setBusy(false);
    if (error) {
      toast({ title: 'Selection Failed', description: error.message, variant: 'error' });
      return;
    }
    setManualPoolId('');
    invalidateAll();
  };

  const placeBid = async (teamId: string, amount: number) => {
    if (!supabase || !auction || !canManage) return;
    setBusy(true);
    const { error } = await supabase.rpc('place_auction_bid', {
      p_auction_id: auction.id,
      p_team_id: teamId,
      p_bid_amount: amount,
    });
    setBusy(false);
    if (error) {
      toast({ title: 'Bid Rejected', description: error.message, variant: 'error' });
      return;
    }
    invalidateAll();
  };

  const finalizeSale = async () => {
    if (!supabase || !auction || !canManage) return;
    setBusy(true);
    const { error } = await supabase.rpc('finalize_auction_sale', {
      p_auction_id: auction.id,
    });
    setBusy(false);
    if (error) {
      toast({ title: 'Sale Failed', description: error.message, variant: 'error' });
      return;
    }
    invalidateAll();
    toast({
      title: 'PLAYER SOLD!',
      description: `${currentLot?.registration?.full_name} → ${highestTeam?.team?.name}`,
      variant: 'success',
    });
  };

  const markUnsoldOrSkip = async (skipOnly: boolean) => {
    if (!supabase || !auction || !canManage) return;
    setBusy(true);
    const { error } = await supabase.rpc('mark_auction_unsold', {
      p_auction_id: auction.id,
      p_skip_only: skipOnly,
    });
    setBusy(false);
    if (error) {
      toast({ title: 'Action Failed', description: error.message, variant: 'error' });
      return;
    }
    invalidateAll();
    toast({ title: skipOnly ? 'Player Skipped' : 'Marked UNSOLD' });
  };

  const toggleTimerPause = async () => {
    if (!supabase || !auction || !canManage) return;
    if (auction.status === 'live') {
      await supabase
        .from('auctions')
        .update({ status: 'paused', timer_paused_remaining: secondsLeft })
        .eq('id', auction.id);
    } else if (auction.status === 'paused') {
      const rem = auction.timer_paused_remaining ?? auction.timer_seconds;
      await supabase
        .from('auctions')
        .update({
          status: 'live',
          timer_ends_at: new Date(Date.now() + rem * 1000).toISOString(),
          timer_paused_remaining: null,
        })
        .eq('id', auction.id);
    }
    invalidateAll();
  };

  const resetTimer = async () => {
    if (!supabase || !auction || !canManage) return;
    await supabase
      .from('auctions')
      .update({
        timer_ends_at: new Date(Date.now() + auction.timer_seconds * 1000).toISOString(),
        timer_paused_remaining: null,
      })
      .eq('id', auction.id);
    invalidateAll();
  };

  return (
    <div className="space-y-6">
      <SeoHead title="Live Auction Room" />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-bold">Live Auction Control Room</h1>
          <p className="text-sm text-charcoal-400">
            Conduct verbal bidding for all {teams.length} participating teams while sharing the
            Google Meet broadcast screen.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {auctions.length > 0 && (
            <Select value={auctionId} onValueChange={setAuctionId}>
              <SelectTrigger className="w-60">
                <SelectValue placeholder="Select Auction" />
              </SelectTrigger>
              <SelectContent>
                {auctions.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.title} ({a.status})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {auction && (
            <Button variant="gold" asChild>
              <Link to={`/auction/live/${auction.id}`} target="_blank">
                <ExternalLink className="h-4 w-4" />
                Open Broadcast Screen
              </Link>
            </Button>
          )}
        </div>
      </div>

      {auction && (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* LEFT: Category Selection, Active Player & Finalize Controls */}
          <div className="space-y-6 lg:col-span-5">
            <Card>
              <CardHeader>
                <CardTitle>1. Select Next Player</CardTitle>
                <CardDescription>
                  Randomly draws an eligible unsold player from the chosen category.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-1.5">
                  {BID_CATEGORIES.map((cat) => {
                    const count = pool.filter(
                      (p) =>
                        p.category === cat &&
                        !p.is_bidder &&
                        (p.status === 'available' || (includeUnsold && p.status === 'unsold'))
                    ).length;
                    return (
                      <Button
                        key={cat}
                        size="sm"
                        variant={selectedCategory === cat ? 'default' : 'outline'}
                        onClick={() => setSelectedCategory(cat)}
                      >
                        {cat === 'GK' ? 'GK' : `Plot ${cat}`} ({count})
                      </Button>
                    );
                  })}
                </div>

                <label className="flex items-center gap-2 text-xs font-medium text-charcoal-500">
                  <input
                    type="checkbox"
                    checked={includeUnsold}
                    onChange={(e) => setIncludeUnsold(e.target.checked)}
                  />
                  Include Unsold Players (2nd Round at Original Base Price)
                </label>

                <Button
                  className="w-full"
                  disabled={busy || availableInCat.length === 0 || !canManage}
                  onClick={() => selectPlayer()}
                >
                  <Shuffle className="h-4 w-4" />
                  Randomly Select {selectedCategory === 'GK' ? 'GK' : `Plot ${selectedCategory}`}{' '}
                  Player
                </Button>

                {availableInCat.length > 0 && (
                  <div className="flex gap-2">
                    <Select value={manualPoolId} onValueChange={setManualPoolId}>
                      <SelectTrigger>
                        <SelectValue placeholder="Or pick manually..." />
                      </SelectTrigger>
                      <SelectContent>
                        {availableInCat.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.registration?.full_name} ({p.registration?.reference_code})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      variant="outline"
                      disabled={!manualPoolId || busy || !canManage}
                      onClick={() => selectPlayer(manualPoolId)}
                    >
                      Pick
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Current Player on the Block */}
            <Card className="border-2 border-forest/30 bg-cream-50">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <Badge variant={auction.status === 'live' ? 'gold' : 'muted'}>
                    {auction.status.toUpperCase()}
                  </Badge>
                  <span className="font-display text-2xl font-bold text-forest">
                    {secondsLeft}s
                  </span>
                </div>
                <CardTitle className="pt-2">
                  {currentLot ? currentLot.registration?.full_name : 'No Player on the Block'}
                </CardTitle>
                {currentLot && (
                  <CardDescription>
                    {currentLot.registration?.reference_code} ·{' '}
                    {currentLot.category === 'GK' ? 'Goalkeeper' : `Plot ${currentLot.category}`} ·
                    Base: {Number(currentLot.base_price).toLocaleString()} coins
                  </CardDescription>
                )}
              </CardHeader>
              {currentLot && (
                <CardContent className="space-y-4">
                  <div className="rounded-sm bg-forest p-4 text-cream">
                    <p className="text-xs uppercase tracking-wider text-gold">Current Highest Bid</p>
                    <p className="font-display text-4xl font-bold">
                      {Number(auction.current_bid || 0).toLocaleString()} coins
                    </p>
                    <p className="mt-1 text-sm text-cream/85">
                      {highestTeam ? `Team: ${highestTeam.team?.name}` : 'No bids placed yet'}
                    </p>
                  </div>

                  {canManage && (
                    <div className="space-y-2">
                      <div className="grid grid-cols-2 gap-2">
                        <Button
                          onClick={finalizeSale}
                          disabled={busy || !highestTeam}
                          className="bg-forest text-cream"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          SOLD
                        </Button>
                        <Button
                          variant="destructive"
                          onClick={() => markUnsoldOrSkip(false)}
                          disabled={busy}
                        >
                          <XCircle className="h-4 w-4" />
                          UNSOLD
                        </Button>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <Button variant="outline" size="sm" onClick={toggleTimerPause}>
                          {auction.status === 'live' ? (
                            <>
                              <Pause className="h-3.5 w-3.5" /> Pause
                            </>
                          ) : (
                            <>
                              <Play className="h-3.5 w-3.5" /> Resume
                            </>
                          )}
                        </Button>
                        <Button variant="outline" size="sm" onClick={resetTimer}>
                          <RotateCcw className="h-3.5 w-3.5" /> Reset
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => markUnsoldOrSkip(true)}
                          disabled={busy}
                        >
                          <SkipForward className="h-3.5 w-3.5" /> Skip
                        </Button>
                      </div>
                    </div>
                  )}
                </CardContent>
              )}
            </Card>
          </div>

          {/* RIGHT: Dynamic Team Bidder Controls + Custom Bid + Bid History */}
          <div className="space-y-6 lg:col-span-7">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Gavel className="h-5 w-5 text-forest" />
                  2. Record Team Bids ({teams.length} Participating Teams)
                </CardTitle>
                <CardDescription>
                  Click any team to place a bid of{' '}
                  <strong>{nextBidAmount.toLocaleString()} coins</strong> (Min increment:{' '}
                  {Number(auction.min_increment).toLocaleString()}).
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  {teams.map((at) => {
                    const isHighest = auction.highest_team_id === at.team_id;
                    const canAfford = Number(at.remaining_budget) >= nextBidAmount;
                    const isOwnPlot = Boolean(
                      currentLot && at.original_plot && at.original_plot === currentLot.category
                    );
                    const alreadyBoughtPlot = Boolean(
                      currentLot &&
                        pool.some(
                          (p) =>
                            p.status === 'sold' &&
                            p.sold_to_team_id === at.team_id &&
                            p.category === currentLot.category
                        )
                    );
                    return (
                      <Button
                        key={at.id}
                        type="button"
                        variant={isHighest ? 'gold' : 'outline'}
                        disabled={
                          !currentLot ||
                          auction.status !== 'live' ||
                          !canAfford ||
                          isHighest ||
                          isOwnPlot ||
                          alreadyBoughtPlot ||
                          busy ||
                          !canManage
                        }
                        onClick={() => placeBid(at.team_id, nextBidAmount)}
                        className="h-auto flex-col items-start p-3 text-left"
                      >
                        <div className="flex w-full items-center justify-between gap-1">
                          <span className="truncate font-serif text-base font-bold">
                            {at.representative_name || at.team?.name}
                          </span>
                          <span className="font-display text-sm font-bold">
                            {Number(at.remaining_budget).toLocaleString()}
                          </span>
                        </div>
                        <span className="text-[11px] opacity-80">
                          {at.original_plot ? `Original: Plot ${at.original_plot}` : at.team?.name} ·{' '}
                          {isOwnPlot
                            ? 'Own Plot (Locked)'
                            : alreadyBoughtPlot
                            ? 'Plot Filled (Locked)'
                            : `${at.players_purchased} players`}
                        </span>
                      </Button>
                    );
                  })}
                </div>

                {/* Custom Bid */}
                {canManage && currentLot && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (customTeamId && customAmount) {
                        placeBid(customTeamId, Number(customAmount));
                      }
                    }}
                    className="grid gap-2 border-t border-forest/15 pt-4 sm:grid-cols-3"
                  >
                    <div className="space-y-1">
                      <Label>Custom Bid Team</Label>
                      <Select value={customTeamId} onValueChange={setCustomTeamId}>
                        <SelectTrigger>
                          <SelectValue placeholder="Select Team" />
                        </SelectTrigger>
                        <SelectContent>
                          {teams.map((at) => (
                            <SelectItem key={at.team_id} value={at.team_id}>
                              {at.team?.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label>Custom Amount</Label>
                      <Input
                        type="number"
                        min={nextBidAmount}
                        placeholder={String(nextBidAmount)}
                        value={customAmount}
                        onChange={(e) => setCustomAmount(e.target.value)}
                      />
                    </div>
                    <div className="flex items-end">
                      <Button type="submit" variant="secondary" className="w-full" disabled={busy}>
                        Place Custom Bid
                      </Button>
                    </div>
                  </form>
                )}
              </CardContent>
            </Card>

            {/* Recent Bids on Current Lot */}
            <Card>
              <CardHeader>
                <CardTitle>Current Lot Bid History</CardTitle>
              </CardHeader>
              <CardContent>
                {bids.length > 0 ? (
                  <ul className="space-y-1.5 text-sm">
                    {bids.map((b, idx) => (
                      <li
                        key={b.id}
                        className="flex items-center justify-between rounded bg-cream-100 px-3 py-2"
                      >
                        <span className="font-semibold">
                          {idx === 0 && <Badge variant="gold" className="mr-2">HIGHEST</Badge>}
                          {b.team?.name}
                        </span>
                        <span className="font-display text-lg font-bold text-forest">
                          {Number(b.bid_amount).toLocaleString()} coins
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-charcoal-400">No bids placed on this player yet.</p>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
