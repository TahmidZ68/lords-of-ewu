import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Gavel, Play, Settings, Shield, Users, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
  useAuctionList,
  useAuctionPool,
  useAuctionRealtime,
  useAuctionTeams,
} from '@/hooks/useAuction';

export function AdminAuctionDashboardPage() {
  const { data: auctions = [] } = useAuctionList();
  const [auctionId, setAuctionId] = useState('');

  useEffect(() => {
    if (auctions.length > 0 && !auctionId) {
      const live = auctions.find((a) => a.status === 'live') ?? auctions[0];
      setAuctionId(live.id);
    }
  }, [auctions, auctionId]);

  useAuctionRealtime(auctionId);
  const activeAuction = auctions.find((a) => a.id === auctionId) ?? null;
  const { data: teams = [] } = useAuctionTeams(auctionId);
  const { data: pool = [] } = useAuctionPool(auctionId);

  const soldCount = pool.filter((p) => p.status === 'sold').length;
  const availableCount = pool.filter((p) => p.status === 'available' && p.category !== 'A').length;
  const totalSpent = teams.reduce((sum, t) => sum + Number(t.spent_amount || 0), 0);

  return (
    <div className="space-y-6">
      <SeoHead title="Auction Dashboard" />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-bold">Player Auction Dashboard</h1>
          <p className="text-sm text-charcoal-400">
            Manage dynamic participating teams, Plot A representatives, player pools, and live
            bidding.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {auctions.length > 0 && (
            <Select value={auctionId} onValueChange={setAuctionId}>
              <SelectTrigger className="w-64">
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
          <Button asChild>
            <Link to="/admin/auction/setup">
              <Settings className="h-4 w-4" />
              Auction Setup
            </Link>
          </Button>
          {activeAuction && (
            <Button variant="gold" asChild>
              <Link to={`/auction/live/${activeAuction.id}`} target="_blank">
                <ExternalLink className="h-4 w-4" />
                Google Meet Screen
              </Link>
            </Button>
          )}
        </div>
      </div>

      {!activeAuction ? (
        <Card>
          <CardContent className="p-8 text-center space-y-4">
            <Gavel className="mx-auto h-10 w-10 text-forest" />
            <h2 className="font-serif text-2xl font-bold">No Auctions Created Yet</h2>
            <p className="text-sm text-charcoal-500">
              Create your first tournament auction in Auction Setup to select participating teams,
              assign Plot A representatives, and import players.
            </p>
            <Button asChild>
              <Link to="/admin/auction/setup">Create Auction</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="pb-1">
                <CardTitle className="text-xs uppercase tracking-wider text-charcoal-400">
                  Auction Status
                </CardTitle>
              </CardHeader>
              <CardContent>
                <Badge variant={activeAuction.status === 'live' ? 'gold' : 'default'}>
                  {activeAuction.status.toUpperCase()}
                </Badge>
                <p className="mt-2 text-xs text-charcoal-400">{activeAuction.title}</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardTitle className="text-xs uppercase tracking-wider text-charcoal-400">
                  Participating Teams
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="font-display text-3xl font-bold text-forest">{teams.length}</p>
                <p className="text-xs text-charcoal-400">Dynamic team configuration</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardTitle className="text-xs uppercase tracking-wider text-charcoal-400">
                  Auction Pool
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="font-display text-3xl font-bold">
                  {soldCount} / {pool.filter((p) => p.category !== 'A').length}
                </p>
                <p className="text-xs text-charcoal-400">{availableCount} available</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardTitle className="text-xs uppercase tracking-wider text-charcoal-400">
                  Total Coins Spent
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="font-display text-3xl font-bold text-gold-600">
                  {totalSpent.toLocaleString()}
                </p>
                <p className="text-xs text-charcoal-400">Confirmed SOLD lots only</p>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <Play className="h-4 w-4 text-forest" />
                  Live Auction Room
                </CardTitle>
                <CardDescription>
                  Select categories, randomly draw players, record verbal bids, and mark SOLD/UNSOLD.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button asChild className="w-full">
                  <Link to="/admin/auction/live">Open Live Control Room</Link>
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <Shield className="h-4 w-4 text-forest" />
                  Teams &amp; Plot A Reps
                </CardTitle>
                <CardDescription>
                  View all {teams.length} participating teams, their Plot A representatives, and
                  budgets.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button variant="outline" asChild className="w-full">
                  <Link to="/admin/auction/teams">Manage Teams &amp; Bidders</Link>
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <Users className="h-4 w-4 text-forest" />
                  Player Pool
                </CardTitle>
                <CardDescription>
                  Import eligible registered players and assign Plots B, C, D, E, or GK.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button variant="outline" asChild className="w-full">
                  <Link to="/admin/auction/pool">Manage Player Pool</Link>
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <Wallet className="h-4 w-4 text-forest" />
                  Team Budgets
                </CardTitle>
                <CardDescription>
                  Real-time spending progress bars and purchased player rosters.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button variant="outline" asChild className="w-full">
                  <Link to="/admin/auction/budgets">View Budget Dashboard</Link>
                </Button>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
