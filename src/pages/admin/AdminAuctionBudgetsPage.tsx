import { useEffect, useState } from 'react';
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
import {
  useAuctionList,
  useAuctionPool,
  useAuctionRealtime,
  useAuctionTeams,
} from '@/hooks/useAuction';

export function AdminAuctionBudgetsPage() {
  const { data: auctions = [] } = useAuctionList();
  const [auctionId, setAuctionId] = useState('');

  useEffect(() => {
    if (auctions.length > 0 && !auctionId) setAuctionId(auctions[0].id);
  }, [auctions, auctionId]);

  useAuctionRealtime(auctionId);
  const { data: teams = [] } = useAuctionTeams(auctionId);
  const { data: pool = [] } = useAuctionPool(auctionId);

  return (
    <div className="space-y-6">
      <SeoHead title="Team Budgets Dashboard" />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-bold">
            Live Team Budgets ({teams.length} Teams)
          </h1>
          <p className="text-sm text-charcoal-400">
            Real-time spending progress and purchased player rosters. Deductions occur only on
            confirmed SOLD.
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

      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {teams.map((at) => {
          const initial = Number(at.initial_budget || 0);
          const spent = Number(at.spent_amount || 0);
          const remaining = Number(at.remaining_budget || 0);
          const pct = initial > 0 ? Math.min(100, Math.round((spent / initial) * 100)) : 0;
          const purchased = pool.filter(
            (p) => p.status === 'sold' && p.sold_to_team_id === at.team_id
          );

          return (
            <Card key={at.id}>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-xl">{at.team?.name}</CardTitle>
                    <p className="text-xs text-forest">
                      Rep: {at.representative_name || 'Unassigned'}
                    </p>
                  </div>
                  <Badge variant="gold">{at.players_purchased} Players</Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span>Spent: {spent.toLocaleString()}</span>
                    <span className="font-bold text-forest">
                      Remaining: {remaining.toLocaleString()}
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-cream-200">
                    <div
                      className="h-full bg-forest transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-charcoal-400">
                    Initial Budget: {initial.toLocaleString()} coins ({pct}% used)
                  </p>
                </div>

                <div className="border-t border-forest/10 pt-3">
                  <p className="mb-2 text-xs font-bold uppercase tracking-wider text-charcoal-400">
                    Purchased Players
                  </p>
                  {purchased.length > 0 ? (
                    <ul className="space-y-1 text-xs">
                      {purchased.map((p) => (
                        <li
                          key={p.id}
                          className="flex items-center justify-between rounded bg-cream-100 px-2.5 py-1.5"
                        >
                          <span className="font-semibold">
                            {p.registration?.full_name}{' '}
                            <span className="text-charcoal-400">({p.category})</span>
                          </span>
                          <span className="font-display font-bold text-forest">
                            {Number(p.sold_price).toLocaleString()}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-charcoal-400">No players purchased yet.</p>
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
