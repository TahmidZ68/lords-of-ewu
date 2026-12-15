import { useEffect, useState } from 'react';
import { Shuffle, Shield } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SeoHead } from '@/components/common/SeoHead';
import { useAuctionList, useAuctionRealtime, useAuctionTeams } from '@/hooks/useAuction';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/contexts/ToastContext';

export function AdminAuctionTeamsPage() {
  const { data: auctions = [] } = useAuctionList();
  const [auctionId, setAuctionId] = useState('');

  useEffect(() => {
    if (auctions.length > 0 && !auctionId) setAuctionId(auctions[0].id);
  }, [auctions, auctionId]);

  useAuctionRealtime(auctionId);
  const { data: teams = [] } = useAuctionTeams(auctionId);
  const qc = useQueryClient();
  const { toast } = useToast();
  const [teamNamesInput, setTeamNamesInput] = useState('');
  const [shuffling, setShuffling] = useState(false);

  const handleShuffleAssign = async () => {
    if (!supabase || teams.length === 0) return;
    const names = teamNamesInput
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (names.length < teams.length) {
      toast({
        title: 'Not Enough Team Names',
        description: `Please paste at least ${teams.length} team names (one per line). Currently ${names.length}.`,
        variant: 'error',
      });
      return;
    }

    setShuffling(true);
    try {
      const pool = [...names.slice(0, teams.length)];
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }

      for (let i = 0; i < teams.length; i++) {
        const assignedName = pool[i];
        const shortName = assignedName
          .replace(/[^a-zA-Z0-9]/g, '')
          .slice(0, 4)
          .toUpperCase() || `T${i + 1}`;
        const { error } = await supabase
          .from('teams')
          .update({ name: assignedName, short_name: shortName })
          .eq('id', teams[i].team_id);
        if (error) throw error;
      }

      await qc.invalidateQueries({ queryKey: ['auction_teams', auctionId] });
      toast({
        title: 'Team Draw Complete',
        description: `Randomly assigned ${teams.length} team names to all bidders.`,
      });
    } catch (err) {
      toast({
        title: 'Team Draw Failed',
        description: err instanceof Error ? err.message : 'Unable to assign team names.',
        variant: 'error',
      });
    } finally {
      setShuffling(false);
    }
  };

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

      {/* Pre-Auction Team Name Draw */}
      {teams.length > 0 && (
        <Card className="border-gold/40">
          <CardHeader className="border-b border-forest/10 pb-3">
            <CardTitle className="flex items-center gap-2 font-serif text-xl">
              <Shuffle className="h-5 w-5 text-gold-700" />
              Pre-Auction Team Name Draw
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4">
            <div className="grid gap-6 md:grid-cols-2">
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-charcoal-400">
                  Selected Bidders ({teams.length})
                </p>
                <div className="max-h-72 space-y-1.5 overflow-y-auto rounded-sm border border-forest/15 bg-cream/40 p-3">
                  {teams.map((at, idx) => (
                    <div
                      key={at.id}
                      className="flex items-center justify-between rounded-sm bg-white px-3 py-1.5 text-sm shadow-sm"
                    >
                      <span className="font-medium">
                        {idx + 1}. {at.representative_name || 'Bidder'}
                      </span>
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="text-[11px]">
                          Plot {at.original_plot || '—'}
                        </Badge>
                        <span className="text-xs font-semibold text-forest">
                          → {at.team?.name}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                <p className="text-xs font-bold uppercase tracking-wider text-charcoal-400">
                  Paste Team Names (One Per Line)
                </p>
                <Textarea
                  rows={10}
                  value={teamNamesInput}
                  onChange={(e) => setTeamNamesInput(e.target.value)}
                  placeholder={`PSG\nMarseille\nLyon\nMonaco\nLille\n...`}
                  className="font-mono text-sm"
                />
                <Button
                  type="button"
                  variant="gold"
                  disabled={shuffling}
                  onClick={handleShuffleAssign}
                  className="w-full"
                >
                  <Shuffle className="mr-2 h-4 w-4" />
                  {shuffling ? 'Shuffling & Assigning...' : 'Random Shuffle & Assign Team Names'}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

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
                    Plot {at.original_plot || 'A'} Rep: {at.representative_name || 'Unassigned'}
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
