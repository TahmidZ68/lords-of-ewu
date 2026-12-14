import { useEffect, useState } from 'react';
import { Shield } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SeoHead } from '@/components/common/SeoHead';
import { useAuctionList, useAuctionRealtime, useAuctionTeams } from '@/hooks/useAuction';

export function AdminAuctionTeamsPage() {
  const { data: auctions = [] } = useAuctionList();
  const [auctionId, setAuctionId] = useState('');

  useEffect(() => {
    if (auctions.length > 0 && !auctionId) setAuctionId(auctions[0].id);
  }, [auctions, auctionId]);

  useAuctionRealtime(auctionId);
  const { data: teams = [] } = useAuctionTeams(auctionId);

  return (
    <div className="space-y-6">
      <SeoHead title="Auction Teams & Bidders" />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-bold">
            Team &amp; Bidder Management ({teams.length})
          </h1>
          <p className="text-sm text-charcoal-400">
            All participating teams, designated Plot A representatives, and live budget balances.
          </p>
        </div>

        {auctions.length > 0 && (
          <Select value={auctionId} onValueChange={setAuctionId}>
            <SelectTrigger className="w-64">
              <SelectValue placeholder="Select Auction" />
            </SelectTrigger>
            <SelectContent>
              {auctions.map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  {a.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {teams.map((at) => (
          <Card key={at.id}>
            <CardHeader className="border-b border-forest/10 pb-3">
              <div className="flex items-center gap-3">
                <div
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-gold text-cream"
                  style={{ backgroundColor: at.team?.primary_color || '#153D2B' }}
                >
                  {at.team?.logo_url ? (
                    <img
                      src={at.team.logo_url}
                      alt={at.team.name}
                      className="h-full w-full rounded-full object-cover"
                    />
                  ) : (
                    <Shield className="h-5 w-5" />
                  )}
                </div>
                <div className="min-w-0">
                  <CardTitle className="truncate text-lg">{at.team?.name}</CardTitle>
                  <p className="truncate text-xs font-semibold text-forest">
                    Plot A Rep: {at.representative_name || 'Unassigned'}
                  </p>
                </div>
              </div>
            </CardHeader>
            <CardContent className="pt-4 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-charcoal-400">Initial Budget</span>
                <span className="font-semibold">{Number(at.initial_budget).toLocaleString()}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-charcoal-400">Total Spent</span>
                <span className="font-semibold text-amber-700">
                  {Number(at.spent_amount).toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between border-t border-forest/10 pt-2 text-sm">
                <span className="font-semibold">Available</span>
                <span className="font-display text-lg font-bold text-forest">
                  {Number(at.remaining_budget).toLocaleString()}
                </span>
              </div>
              <div className="pt-1">
                <Badge variant="muted">{at.players_purchased} players purchased</Badge>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
