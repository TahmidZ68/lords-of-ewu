import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pause, Play, Plus, Square, Trash2 } from 'lucide-react';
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
import { useAuction, useAuctionList, useAuctionTeams } from '@/hooks/useAuction';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import type { Season, Team } from '@/types/database';

export function AdminAuctionSetupPage() {
  const { can } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const canManage = can('manage_tournaments');

  const { data: auctions = [] } = useAuctionList();
  const [selectedAuctionId, setSelectedAuctionId] = useState('');

  useEffect(() => {
    if (auctions.length > 0 && !selectedAuctionId) {
      setSelectedAuctionId(auctions[0].id);
    }
  }, [auctions, selectedAuctionId]);

  const { data: auction } = useAuction(selectedAuctionId);
  const { data: auctionTeams = [] } = useAuctionTeams(selectedAuctionId);

  const { data: seasons = [] } = useQuery({
    queryKey: ['admin_seasons'],
    queryFn: async () => {
      if (!supabase) return [];
      const { data } = await supabase
        .from('seasons')
        .select('*')
        .order('season_number', { ascending: false });
      return (data ?? []) as Season[];
    },
  });

  const { data: seasonTeams = [] } = useQuery({
    queryKey: ['admin_teams', auction?.season_id],
    enabled: Boolean(auction?.season_id),
    queryFn: async () => {
      if (!supabase || !auction?.season_id) return [];
      const { data } = await supabase
        .from('teams')
        .select('*')
        .eq('season_id', auction.season_id)
        .order('name');
      return (data ?? []) as Team[];
    },
  });

  // Create new auction form
  const [newTitle, setNewTitle] = useState('Lords Cup Player Auction');
  const [newSeasonId, setNewSeasonId] = useState('');
  useEffect(() => {
    if (seasons.length > 0 && !newSeasonId) setNewSeasonId(seasons[0].id);
  }, [seasons, newSeasonId]);

  // Config state
  const [config, setConfig] = useState({
    default_budget: 100000,
    min_increment: 500,
    timer_seconds: 30,
    squad_size_limit: '',
    price_A: 10000,
    price_B: 8000,
    price_C: 6000,
    price_D: 4000,
    price_E: 2000,
    price_GK: 5000,
  });

  useEffect(() => {
    if (!auction) return;
    setConfig({
      default_budget: Number(auction.default_budget ?? 100000),
      min_increment: Number(auction.min_increment ?? 500),
      timer_seconds: Number(auction.timer_seconds ?? 30),
      squad_size_limit: auction.squad_size_limit ? String(auction.squad_size_limit) : '',
      price_A: Number(auction.base_prices?.A ?? 10000),
      price_B: Number(auction.base_prices?.B ?? 8000),
      price_C: Number(auction.base_prices?.C ?? 6000),
      price_D: Number(auction.base_prices?.D ?? 4000),
      price_E: Number(auction.base_prices?.E ?? 2000),
      price_GK: Number(auction.base_prices?.GK ?? 5000),
    });
  }, [auction]);

  const [addTeamId, setAddTeamId] = useState('');
  const [repName, setRepName] = useState('');
  const [teamBudget, setTeamBudget] = useState('');

  const createAuction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !newSeasonId || !canManage) return;
    const { data, error } = await supabase
      .from('auctions')
      .insert({
        season_id: newSeasonId,
        title: newTitle.trim() || 'Lords Cup Player Auction',
      })
      .select()
      .single();
    if (error) {
      toast({ title: 'Creation Failed', description: error.message, variant: 'error' });
      return;
    }
    qc.invalidateQueries({ queryKey: ['auctions_list'] });
    setSelectedAuctionId(data.id);
    toast({ title: 'Auction Created', variant: 'success' });
  };

  const saveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !auction || !canManage) return;
    const { error } = await supabase
      .from('auctions')
      .update({
        default_budget: Number(config.default_budget),
        min_increment: Number(config.min_increment),
        timer_seconds: Number(config.timer_seconds),
        squad_size_limit: config.squad_size_limit ? Number(config.squad_size_limit) : null,
        base_prices: {
          A: Number(config.price_A),
          B: Number(config.price_B),
          C: Number(config.price_C),
          D: Number(config.price_D),
          E: Number(config.price_E),
          GK: Number(config.price_GK),
        },
      })
      .eq('id', auction.id);

    if (error) {
      toast({ title: 'Save Failed', description: error.message, variant: 'error' });
      return;
    }
    qc.invalidateQueries({ queryKey: ['auction', auction.id] });
    toast({ title: 'Auction Rules Saved', variant: 'success' });
  };

  const addParticipatingTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !auction || !addTeamId || !canManage) return;
    if (auction.status !== 'draft') {
      toast({
        title: 'Auction Already Started',
        description: 'Participating teams can only be added before the auction starts.',
        variant: 'error',
      });
      return;
    }

    const budget = teamBudget ? Number(teamBudget) : Number(config.default_budget);
    const { error } = await supabase.from('auction_teams').insert({
      auction_id: auction.id,
      team_id: addTeamId,
      representative_name: repName.trim() || null,
      initial_budget: budget,
      remaining_budget: budget,
    });

    if (error) {
      toast({ title: 'Add Team Failed', description: error.message, variant: 'error' });
      return;
    }
    setAddTeamId('');
    setRepName('');
    setTeamBudget('');
    qc.invalidateQueries({ queryKey: ['auction_teams', auction.id] });
    toast({ title: 'Team & Plot A Representative Added', variant: 'success' });
  };

  const updateTeamRepOrBudget = async (
    auctionTeamId: string,
    patch: { representative_name?: string; initial_budget?: number; remaining_budget?: number }
  ) => {
    if (!supabase || !auction || !canManage) return;
    const { error } = await supabase
      .from('auction_teams')
      .update(patch)
      .eq('id', auctionTeamId);
    if (error) {
      toast({ title: 'Update Failed', description: error.message, variant: 'error' });
      return;
    }
    qc.invalidateQueries({ queryKey: ['auction_teams', auction.id] });
    toast({ title: 'Team Updated', variant: 'success' });
  };

  const removeParticipatingTeam = async (auctionTeamId: string) => {
    if (!supabase || !auction || !canManage) return;
    if (auction.status !== 'draft') {
      toast({
        title: 'Restricted Action',
        description: 'Cannot remove teams after the auction has started.',
        variant: 'error',
      });
      return;
    }
    await supabase.from('auction_teams').delete().eq('id', auctionTeamId);
    qc.invalidateQueries({ queryKey: ['auction_teams', auction.id] });
  };

  const handleLifecycle = async (action: 'start' | 'pause' | 'resume' | 'end') => {
    if (!supabase || !auction || !canManage) return;
    if (action === 'start') {
      const { error } = await supabase.rpc('start_auction', { p_auction_id: auction.id });
      if (error) {
        toast({ title: 'Cannot Start Auction', description: error.message, variant: 'error' });
        return;
      }
    } else {
      const nextStatus =
        action === 'pause' ? 'paused' : action === 'resume' ? 'live' : 'completed';
      const { error } = await supabase
        .from('auctions')
        .update({ status: nextStatus })
        .eq('id', auction.id);
      if (error) {
        toast({ title: 'Status Update Failed', description: error.message, variant: 'error' });
        return;
      }
    }
    qc.invalidateQueries({ queryKey: ['auction', auction.id] });
    qc.invalidateQueries({ queryKey: ['auctions_list'] });
    toast({ title: `Auction ${action}ed`, variant: 'success' });
  };

  const assignedTeamIds = new Set(auctionTeams.map((t) => t.team_id));
  const availableSeasonTeams = seasonTeams.filter((t) => !assignedTeamIds.has(t.id));

  return (
    <div className="space-y-6">
      <SeoHead title="Auction Setup" />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-bold">Auction Setup &amp; Configuration</h1>
          <p className="text-sm text-charcoal-400">
            Configure any number of participating teams, assign Plot A representatives, and set
            budgets and base prices.
          </p>
        </div>

        {auctions.length > 0 && (
          <Select value={selectedAuctionId} onValueChange={setSelectedAuctionId}>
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
      </div>

      {/* Create New Auction */}
      {canManage && (
        <Card>
          <CardHeader>
            <CardTitle>Create New Auction</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={createAuction} className="grid gap-3 sm:grid-cols-3">
              <Input
                required
                placeholder="Auction Title"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
              />
              <Select value={newSeasonId} onValueChange={setNewSeasonId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select Season" />
                </SelectTrigger>
                <SelectContent>
                  {seasons.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      S{s.season_number}: {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button type="submit">
                <Plus className="h-4 w-4" />
                Create Auction
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {auction && (
        <>
          {/* Lifecycle Controls */}
          <Card className="border-forest/30 bg-cream-100">
            <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
              <div>
                <div className="flex items-center gap-2">
                  <Badge variant={auction.status === 'live' ? 'gold' : 'default'}>
                    {auction.status.toUpperCase()}
                  </Badge>
                  <span className="font-serif text-xl font-bold">{auction.title}</span>
                </div>
                <p className="mt-1 text-xs text-charcoal-500">
                  Detected Participating Teams: <strong>{auctionTeams.length}</strong>
                </p>
              </div>
              {canManage && (
                <div className="flex flex-wrap gap-2">
                  {auction.status === 'draft' && (
                    <Button onClick={() => handleLifecycle('start')}>
                      <Play className="h-4 w-4" />
                      Start Auction
                    </Button>
                  )}
                  {auction.status === 'live' && (
                    <Button variant="outline" onClick={() => handleLifecycle('pause')}>
                      <Pause className="h-4 w-4" />
                      Pause
                    </Button>
                  )}
                  {auction.status === 'paused' && (
                    <Button onClick={() => handleLifecycle('resume')}>
                      <Play className="h-4 w-4" />
                      Resume
                    </Button>
                  )}
                  {(auction.status === 'live' || auction.status === 'paused') && (
                    <Button variant="destructive" onClick={() => handleLifecycle('end')}>
                      <Square className="h-4 w-4" />
                      End Auction
                    </Button>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Rules & Base Prices */}
          <Card>
            <CardHeader>
              <CardTitle>Budgets, Increments &amp; Category Base Prices</CardTitle>
              <CardDescription>
                Plot A has no monetary base price (designated team bidders).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={saveConfig} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="space-y-1">
                    <Label>Default Team Budget</Label>
                    <Input
                      type="number"
                      value={config.default_budget}
                      onChange={(e) =>
                        setConfig({ ...config, default_budget: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Min Bid Increment</Label>
                    <Input
                      type="number"
                      value={config.min_increment}
                      onChange={(e) =>
                        setConfig({ ...config, min_increment: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Countdown (Seconds)</Label>
                    <Input
                      type="number"
                      value={config.timer_seconds}
                      onChange={(e) =>
                        setConfig({ ...config, timer_seconds: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Squad Size Limit (Optional)</Label>
                    <Input
                      type="number"
                      placeholder="Unlimited"
                      value={config.squad_size_limit}
                      onChange={(e) => setConfig({ ...config, squad_size_limit: e.target.value })}
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-6">
                  <div className="space-y-1">
                    <Label>Plot A Base</Label>
                    <Input
                      type="number"
                      value={config.price_A}
                      onChange={(e) => setConfig({ ...config, price_A: Number(e.target.value) })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Plot B Base</Label>
                    <Input
                      type="number"
                      value={config.price_B}
                      onChange={(e) => setConfig({ ...config, price_B: Number(e.target.value) })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Plot C Base</Label>
                    <Input
                      type="number"
                      value={config.price_C}
                      onChange={(e) => setConfig({ ...config, price_C: Number(e.target.value) })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Plot D Base</Label>
                    <Input
                      type="number"
                      value={config.price_D}
                      onChange={(e) => setConfig({ ...config, price_D: Number(e.target.value) })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Plot E Base</Label>
                    <Input
                      type="number"
                      value={config.price_E}
                      onChange={(e) => setConfig({ ...config, price_E: Number(e.target.value) })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>GK Base</Label>
                    <Input
                      type="number"
                      value={config.price_GK}
                      onChange={(e) => setConfig({ ...config, price_GK: Number(e.target.value) })}
                    />
                  </div>
                </div>
                {canManage && <Button type="submit">Save Auction Rules</Button>}
              </form>
            </CardContent>
          </Card>

          {/* Dynamic Participating Teams & Plot A Representative Assignment */}
          <Card>
            <CardHeader>
              <CardTitle>
                Participating Teams &amp; Plot A Representatives ({auctionTeams.length})
              </CardTitle>
              <CardDescription>
                Select any number of teams from the tournament database and assign one Plot A
                representative per team.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {canManage && auction.status === 'draft' && (
                <form
                  onSubmit={addParticipatingTeam}
                  className="grid gap-3 rounded-sm border border-forest/15 bg-cream-100 p-4 sm:grid-cols-4"
                >
                  <Select value={addTeamId} onValueChange={setAddTeamId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select Team" />
                    </SelectTrigger>
                    <SelectContent>
                      {availableSeasonTeams.map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    required
                    placeholder="Plot A Representative Name *"
                    value={repName}
                    onChange={(e) => setRepName(e.target.value)}
                  />
                  <Input
                    type="number"
                    placeholder={`Budget (${config.default_budget})`}
                    value={teamBudget}
                    onChange={(e) => setTeamBudget(e.target.value)}
                  />
                  <Button type="submit" disabled={!addTeamId}>
                    <Plus className="h-4 w-4" />
                    Add Team
                  </Button>
                </form>
              )}

              <div className="space-y-2">
                {auctionTeams.map((at) => (
                  <div
                    key={at.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-forest/15 bg-white p-3 text-sm"
                  >
                    <div>
                      <p className="font-serif text-base font-bold">{at.team?.name}</p>
                      <p className="text-xs text-charcoal-400">
                        Plot A Rep: <strong>{at.representative_name || 'Unassigned'}</strong> ·
                        Initial Budget: <strong>{Number(at.initial_budget).toLocaleString()}</strong>
                      </p>
                    </div>
                    {canManage && auction.status === 'draft' && (
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            const nextRep = window.prompt(
                              'Enter Plot A Representative Name:',
                              at.representative_name || ''
                            );
                            if (nextRep !== null) {
                              updateTeamRepOrBudget(at.id, { representative_name: nextRep });
                            }
                          }}
                        >
                          Edit Rep
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => removeParticipatingTeam(at.id)}
                        >
                          <Trash2 className="h-4 w-4 text-red-700" />
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
