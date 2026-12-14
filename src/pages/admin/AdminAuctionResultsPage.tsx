import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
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
  useAuctionLogs,
  useAuctionPool,
  useAuctionTeams,
} from '@/hooks/useAuction';
import { exportToCsv, formatDate } from '@/lib/utils';

export function AdminAuctionResultsPage({
  mode = 'results',
}: {
  mode?: 'results' | 'history';
}) {
  const { data: auctions = [] } = useAuctionList();
  const [auctionId, setAuctionId] = useState('');

  useEffect(() => {
    if (auctions.length > 0 && !auctionId) setAuctionId(auctions[0].id);
  }, [auctions, auctionId]);

  const { data: teams = [] } = useAuctionTeams(auctionId);
  const { data: pool = [] } = useAuctionPool(auctionId);
  const { data: logs = [] } = useAuctionLogs(auctionId);

  const soldPlayers = pool.filter((p) => p.status === 'sold');
  const unsoldPlayers = pool.filter((p) => p.status === 'unsold');
  const totalExpenditure = teams.reduce((s, t) => s + Number(t.spent_amount || 0), 0);

  const exportCsv = () => {
    exportToCsv(
      `lords-cup-auction-results-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Player', 'ID', 'Category', 'Status', 'Team', 'Sold Price'],
      pool.map((p) => [
        p.registration?.full_name ?? '',
        p.registration?.reference_code ?? '',
        p.category,
        p.status,
        p.sold_to_team?.name ?? '',
        p.sold_price ?? '',
      ])
    );
  };

  return (
    <div className="space-y-6">
      <SeoHead title={mode === 'history' ? 'Auction History & Logs' : 'Auction Results'} />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-bold">
            {mode === 'history' ? 'Auction History & Activity Logs' : 'Auction Results'}
          </h1>
          <p className="text-sm text-charcoal-400">
            {mode === 'history'
              ? 'All recorded auctions and audit logs.'
              : 'Complete team purchases, unsold pool, and expenditure summary.'}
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
          {mode === 'results' && pool.length > 0 && (
            <Button variant="outline" onClick={exportCsv}>
              <Download className="h-4 w-4" />
              Export Results CSV
            </Button>
          )}
        </div>
      </div>

      {mode === 'history' ? (
        <Card>
          <CardHeader>
            <CardTitle>Auction Activity Log</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {logs.length === 0 ? (
              <p className="text-charcoal-400">No auction activity recorded yet.</p>
            ) : (
              logs.map((l) => (
                <div
                  key={l.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-b border-forest/10 pb-2 last:border-0"
                >
                  <div className="flex items-center gap-2">
                    <Badge variant="muted">{l.action}</Badge>
                    <span className="font-mono text-charcoal-500">
                      {JSON.stringify(l.details)}
                    </span>
                  </div>
                  <span className="text-charcoal-400">{formatDate(l.created_at, true)}</span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <Card>
              <CardContent className="p-4">
                <p className="text-xs uppercase text-charcoal-400">Total Players Sold</p>
                <p className="mt-1 font-display text-3xl font-bold text-forest">
                  {soldPlayers.length}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs uppercase text-charcoal-400">Unsold Players</p>
                <p className="mt-1 font-display text-3xl font-bold">{unsoldPlayers.length}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs uppercase text-charcoal-400">Total Auction Expenditure</p>
                <p className="mt-1 font-display text-3xl font-bold text-gold-600">
                  {totalExpenditure.toLocaleString()} coins
                </p>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            {teams.map((at) => {
              const squad = soldPlayers.filter((p) => p.sold_to_team_id === at.team_id);
              return (
                <Card key={at.id}>
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between">
                      <CardTitle>{at.team?.name}</CardTitle>
                      <Badge variant="gold">
                        Spent: {Number(at.spent_amount).toLocaleString()} · Left:{' '}
                        {Number(at.remaining_budget).toLocaleString()}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent>
                    {squad.length > 0 ? (
                      <ul className="space-y-1 text-xs">
                        {squad.map((p) => (
                          <li
                            key={p.id}
                            className="flex justify-between rounded bg-cream-100 px-2.5 py-1.5"
                          >
                            <span>
                              <strong>{p.registration?.full_name}</strong> ({p.category})
                            </span>
                            <span className="font-display font-bold text-forest">
                              {Number(p.sold_price).toLocaleString()}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-charcoal-400">No players purchased.</p>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
