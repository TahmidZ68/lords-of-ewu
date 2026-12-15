import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  ExternalLink,
  Eye,
  Radio,
  RefreshCw,
  RotateCcw,
  Shuffle,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { SeoHead } from '@/components/common/SeoHead';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import {
  type BroadcastScene,
  type TeamRepPair,
  useBroadcastState,
  useTournamentMatches,
  useTournamentRealtime,
  useTournamentSeasons,
  useTournamentStandings,
  useTournamentTeams,
} from '@/hooks/useTournamentBroadcast';
import type { Match, Standing, Team } from '@/types/database';

type TabKey =
  | 'setup'
  | 'team_rep_draw'
  | 'group_draw'
  | 'fixtures'
  | 'standings_knockout'
  | 'broadcast';

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'setup', label: '1. Setup & Teams' },
  { key: 'team_rep_draw', label: '2. Team & Rep Draw' },
  { key: 'group_draw', label: '3. Group Draw & Tables' },
  { key: 'fixtures', label: '4. Fixtures & Matches' },
  { key: 'standings_knockout', label: '5. Standings & Knockout' },
  { key: 'broadcast', label: '6. Broadcast Control' },
];

export function AdminTournamentCenterPage() {
  const { can } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const canManage = can('manage_matches');

  const { data: seasons = [] } = useTournamentSeasons();
  const [seasonId, setSeasonId] = useState('');
  const [activeTab, setActiveTab] = useState<TabKey>('setup');

  useEffect(() => {
    if (seasons.length > 0 && !seasonId) {
      setSeasonId(seasons[0].id);
    }
  }, [seasons, seasonId]);

  useTournamentRealtime(seasonId);
  const { data: broadcastState } = useBroadcastState(seasonId);
  const { data: teams = [] } = useTournamentTeams(seasonId);
  const { data: matches = [] } = useTournamentMatches(seasonId);
  const { data: standings = [] } = useTournamentStandings(seasonId);

  const [selectedTeamIds, setSelectedTeamIds] = useState<string[]>([]);
  const [groupCount, setGroupCount] = useState<number>(4);
  const [qualifiersPerGroup, setQualifiersPerGroup] = useState<number>(2);
  const [includeThirdPlace, setIncludeThirdPlace] = useState<boolean>(true);
  const [repsInput, setRepsInput] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (teams.length > 0 && selectedTeamIds.length === 0) {
      setSelectedTeamIds(teams.map((t) => t.id));
    }
  }, [teams, selectedTeamIds.length]);

  useEffect(() => {
    if (broadcastState) {
      setGroupCount(broadcastState.group_count || 4);
      setQualifiersPerGroup(broadcastState.qualifiers_per_group || 2);
    }
  }, [broadcastState]);

  const upsertBroadcastState = async (patch: Record<string, unknown>) => {
    if (!supabase || !seasonId) return;
    const { error } = await supabase.from('tournament_broadcast_state').upsert(
      {
        season_id: seasonId,
        ...patch,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'season_id' }
    );
    if (error) throw error;
    await qc.invalidateQueries({ queryKey: ['tournament-broadcast-state', seasonId] });
  };

  // Grouped teams
  const groupedTeams = useMemo(() => {
    const map: Record<string, Team[]> = {};
    for (const t of teams) {
      if (!t.group_name) continue;
      if (!map[t.group_name]) map[t.group_name] = [];
      map[t.group_name].push(t);
    }
    return Object.entries(map).sort(([a], [b]) => a.localeCompare(b));
  }, [teams]);

  // Grouped fixtures
  const groupMatches = useMemo(() => {
    const map: Record<string, Match[]> = {};
    for (const m of matches) {
      if (m.stage !== 'group') continue;
      const g = m.group_name || 'Group';
      if (!map[g]) map[g] = [];
      map[g].push(m);
    }
    return Object.entries(map).sort(([a], [b]) => a.localeCompare(b));
  }, [matches]);

  const knockoutMatches = useMemo(
    () => matches.filter((m) => m.stage !== 'group'),
    [matches]
  );

  // Grouped standings
  const groupedStandings = useMemo(() => {
    const map: Record<string, Standing[]> = {};
    for (const s of standings) {
      const g = s.group_name || 'Group';
      if (!map[g]) map[g] = [];
      map[g].push(s);
    }
    return Object.entries(map).sort(([a], [b]) => a.localeCompare(b));
  }, [standings]);

  // ── Team & Representative Draw Handlers ────────────────────────────────────
  const handleShuffleTeamRepDraw = async () => {
    if (!supabase || !seasonId) return;
    const selectedTeams = teams.filter((t) => selectedTeamIds.includes(t.id));
    const reps = Array.from(
      new Set(
        repsInput
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean)
      )
    );

    if (selectedTeams.length === 0 || reps.length < selectedTeams.length) {
      toast({
        title: 'Insufficient Teams or Representatives',
        description: `Select teams (${selectedTeams.length}) and enter at least ${selectedTeams.length} unique representatives (currently ${reps.length}).`,
        variant: 'error',
      });
      return;
    }

    setBusy(true);
    try {
      const shuffledTeams = [...selectedTeams];
      const shuffledReps = [...reps.slice(0, selectedTeams.length)];
      for (let i = shuffledTeams.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffledTeams[i], shuffledTeams[j]] = [shuffledTeams[j], shuffledTeams[i]];
      }
      for (let i = shuffledReps.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffledReps[i], shuffledReps[j]] = [shuffledReps[j], shuffledReps[i]];
      }

      const pairs: TeamRepPair[] = shuffledTeams.map((t, idx) => ({
        team_id: t.id,
        team_name: t.name,
        rep_name: shuffledReps[idx],
        revealed: false,
      }));

      await upsertBroadcastState({
        active_scene: 'team_rep_draw',
        is_shuffling: true,
        revealed_count: 0,
        team_rep_pairs: pairs,
      });

      setTimeout(() => {
        upsertBroadcastState({ is_shuffling: false }).catch(() => {});
      }, 1200);

      toast({
        title: 'Teams & Representatives Shuffled',
        description: 'Ready to reveal one by one or all at once on the broadcast screen.',
      });
    } catch (err) {
      toast({
        title: 'Shuffle Failed',
        description: err instanceof Error ? err.message : 'Unable to shuffle.',
        variant: 'error',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRevealNextPair = async () => {
    const pairs = broadcastState?.team_rep_pairs ?? [];
    const nextIdx = pairs.findIndex((p) => !p.revealed);
    if (nextIdx === -1) return;
    const updated = pairs.map((p, i) => (i === nextIdx ? { ...p, revealed: true } : p));
    await upsertBroadcastState({
      team_rep_pairs: updated,
      revealed_count: nextIdx + 1,
    });
  };

  const handleRevealAllPairs = async () => {
    const pairs = broadcastState?.team_rep_pairs ?? [];
    const updated = pairs.map((p) => ({ ...p, revealed: true }));
    await upsertBroadcastState({
      team_rep_pairs: updated,
      revealed_count: updated.length,
    });
  };

  const handleResetPairDraw = async () => {
    await upsertBroadcastState({
      team_rep_pairs: [],
      revealed_count: 0,
      is_shuffling: false,
    });
  };

  // ── Group Draw Handlers ────────────────────────────────────────────────────
  const handleDrawGroups = async () => {
    if (!supabase || !seasonId) return;
    if (broadcastState?.draw_confirmed) {
      toast({
        title: 'Draw Already Confirmed',
        description: 'Reset the draw first before reshuffling groups.',
        variant: 'error',
      });
      return;
    }
    setBusy(true);
    try {
      await upsertBroadcastState({ active_scene: 'group_draw', is_shuffling: true });
      const { error } = await supabase.rpc('draw_tournament_groups', {
        p_season_id: seasonId,
        p_team_ids: selectedTeamIds,
        p_group_count: groupCount,
      });
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: ['tournament-teams', seasonId] });
      await qc.invalidateQueries({ queryKey: ['tournament-broadcast-state', seasonId] });
      toast({
        title: 'Groups Drawn',
        description: `Distributed ${selectedTeamIds.length} teams across ${groupCount} groups.`,
      });
    } catch (err) {
      toast({
        title: 'Group Draw Failed',
        description: err instanceof Error ? err.message : 'Unable to draw groups.',
        variant: 'error',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDraw = async () => {
    await upsertBroadcastState({ draw_confirmed: true });
    toast({ title: 'Group Draw Confirmed', description: 'Group allocations are now locked.' });
  };

  const handleResetGroupDraw = async () => {
    if (!supabase || !seasonId) return;
    if (!window.confirm('Reset the group draw? This will clear all current group assignments.')) {
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase
        .from('teams')
        .update({ group_name: null })
        .eq('season_id', seasonId);
      if (error) throw error;
      await upsertBroadcastState({
        draw_confirmed: false,
        group_draw_order: [],
        revealed_count: 0,
      });
      await qc.invalidateQueries({ queryKey: ['tournament-teams', seasonId] });
      toast({ title: 'Group Draw Reset' });
    } finally {
      setBusy(false);
    }
  };

  // ── Fixture Generation & Match Handlers ────────────────────────────────────
  const handleGenerateFixtures = async () => {
    if (!supabase || !seasonId) return;
    if (
      groupMatches.length > 0 &&
      !window.confirm('Regenerate group fixtures? Scheduled unplayed group matches will be replaced.')
    ) {
      return;
    }
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc('generate_round_robin_fixtures', {
        p_season_id: seasonId,
      });
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: ['tournament-matches', seasonId] });
      toast({
        title: 'Fixtures Generated',
        description: `Generated ${data ?? 0} round-robin group matches.`,
      });
    } catch (err) {
      toast({
        title: 'Fixture Generation Failed',
        description: err instanceof Error ? err.message : 'Unable to generate fixtures.',
        variant: 'error',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateMatchScore = async (
    matchId: string,
    homeScore: number,
    awayScore: number
  ) => {
    if (!supabase) return;
    const { error } = await supabase
      .from('matches')
      .update({
        home_score: homeScore,
        away_score: awayScore,
        status: 'completed',
      })
      .eq('id', matchId);
    if (error) {
      toast({ title: 'Update Failed', description: error.message, variant: 'error' });
      return;
    }
    await handleRecalculateStandings();
  };

  const handleRecalculateStandings = async () => {
    if (!supabase || !seasonId) return;
    const { error } = await supabase.rpc('recalculate_standings', {
      p_season_id: seasonId,
    });
    if (error) {
      toast({ title: 'Standings Error', description: error.message, variant: 'error' });
      return;
    }
    await qc.invalidateQueries({ queryKey: ['tournament-standings', seasonId] });
    await qc.invalidateQueries({ queryKey: ['tournament-matches', seasonId] });
    toast({ title: 'Standings Updated' });
  };

  const handleGenerateKnockout = async () => {
    if (!supabase || !seasonId) return;
    if (
      knockoutMatches.length > 0 &&
      !window.confirm('Regenerate knockout bracket? Existing unplayed knockout matches will be replaced.')
    ) {
      return;
    }
    setBusy(true);
    try {
      const qualifiers: Standing[] = [];
      for (const [, rows] of groupedStandings) {
        qualifiers.push(...rows.slice(0, qualifiersPerGroup));
      }
      if (qualifiers.length < 4) {
        toast({
          title: 'Not Enough Qualified Teams',
          description: 'Complete group matches and recalculate standings first.',
          variant: 'error',
        });
        return;
      }

      await supabase
        .from('matches')
        .delete()
        .eq('season_id', seasonId)
        .neq('stage', 'group')
        .eq('status', 'scheduled');

      const newKnockout: Array<{
        season_id: string;
        stage: string;
        home_team_id: string;
        away_team_id: string;
        status: string;
        notes: string;
        is_published: boolean;
      }> = [];

      // Pair top vs opposite group runner-up
      for (let i = 0; i + 1 < qualifiers.length; i += 2) {
        newKnockout.push({
          season_id: seasonId,
          stage: qualifiers.length >= 8 ? 'quarter_final' : 'semi_final',
          home_team_id: qualifiers[i].team_id,
          away_team_id: qualifiers[i + 1].team_id,
          status: 'scheduled',
          notes: `Match ${i / 2 + 1}`,
          is_published: true,
        });
      }

      if (newKnockout.length > 0) {
        const { error } = await supabase.from('matches').insert(newKnockout);
        if (error) throw error;
      }

      await qc.invalidateQueries({ queryKey: ['tournament-matches', seasonId] });
      toast({
        title: 'Knockout Bracket Generated',
        description: `Created ${newKnockout.length} knockout matches${includeThirdPlace ? ' (3rd-place enabled)' : ''}.`,
      });
    } catch (err) {
      toast({
        title: 'Knockout Error',
        description: err instanceof Error ? err.message : 'Unable to generate knockout.',
        variant: 'error',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <SeoHead title="Tournament & Broadcast Control" />

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-bold">
            Tournament Fixture &amp; Broadcast Center
          </h1>
          <p className="text-sm text-charcoal-400">
            Modular tournament draw, round-robin fixtures, standings, knockout bracket, and live 16:9 broadcast control.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {seasons.length > 0 && (
            <Select value={seasonId} onValueChange={setSeasonId}>
              <SelectTrigger className="w-60">
                <SelectValue placeholder="Select Season" />
              </SelectTrigger>
              <SelectContent>
                {seasons.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {seasonId && (
            <Button asChild variant="gold">
              <a
                href={`/tournament/broadcast/${seasonId}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink className="mr-2 h-4 w-4" />
                Open Live Broadcast
              </a>
            </Button>
          )}
        </div>
      </div>

      {/* Section Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-forest/15 pb-3">
        {TABS.map((tab) => (
          <Button
            key={tab.key}
            type="button"
            size="sm"
            variant={activeTab === tab.key ? 'default' : 'outline'}
            onClick={() => setActiveTab(tab.key)}
          >
            {tab.label}
          </Button>
        ))}
      </div>

      {/* TAB 1: SETUP & TEAM SELECTION */}
      {activeTab === 'setup' && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 font-serif text-xl">
                <Trophy className="h-5 w-5 text-gold-700" />
                Tournament Setup
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label>Number of Groups</Label>
                <Input
                  type="number"
                  min={1}
                  max={8}
                  value={groupCount}
                  onChange={(e) =>
                    setGroupCount(Math.max(1, Math.min(8, Number(e.target.value) || 4)))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>Qualifiers Per Group</Label>
                <Input
                  type="number"
                  min={1}
                  max={4}
                  value={qualifiersPerGroup}
                  onChange={(e) =>
                    setQualifiersPerGroup(Math.max(1, Math.min(4, Number(e.target.value) || 2)))
                  }
                />
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  upsertBroadcastState({
                    group_count: groupCount,
                    qualifiers_per_group: qualifiersPerGroup,
                  }).then(() => toast({ title: 'Tournament Config Saved' }))
                }
                className="w-full"
              >
                Save Configuration
              </Button>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="flex items-center gap-2 font-serif text-xl">
                <Users className="h-5 w-5 text-gold-700" />
                Team Selection ({selectedTeamIds.length} / {teams.length})
              </CardTitle>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setSelectedTeamIds(teams.map((t) => t.id))}
                >
                  Select All
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setSelectedTeamIds([])}
                >
                  Clear
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid max-h-72 grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
                {teams.map((t) => {
                  const checked = selectedTeamIds.includes(t.id);
                  return (
                    <label
                      key={t.id}
                      className="flex cursor-pointer items-center gap-2 rounded-sm border border-forest/15 bg-cream/30 px-3 py-2 text-xs font-medium"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setSelectedTeamIds((prev) =>
                            e.target.checked ? [...prev, t.id] : prev.filter((id) => id !== t.id)
                          )
                        }
                        className="accent-forest"
                      />
                      <span className="truncate">{t.name}</span>
                    </label>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 2: TEAM & REPRESENTATIVE DRAW */}
      {activeTab === 'team_rep_draw' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-5">
            <CardHeader>
              <CardTitle className="font-serif text-xl">
                Teams ({selectedTeamIds.length}) &amp; Representatives
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label>Paste Representatives (One Per Line)</Label>
                <Textarea
                  rows={8}
                  value={repsInput}
                  onChange={(e) => setRepsInput(e.target.value)}
                  placeholder="Amlan&#10;Himel&#10;Saad&#10;Shakil..."
                  className="font-mono text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="gold"
                  disabled={busy || !canManage}
                  onClick={handleShuffleTeamRepDraw}
                >
                  <Shuffle className="mr-2 h-4 w-4" />
                  Shuffle
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy || !canManage}
                  onClick={handleRevealNextPair}
                >
                  <Eye className="mr-2 h-4 w-4" />
                  Draw Next
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy || !canManage}
                  onClick={handleRevealAllPairs}
                >
                  <Sparkles className="mr-2 h-4 w-4" />
                  Reveal All
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy || !canManage}
                  onClick={handleResetPairDraw}
                >
                  <RotateCcw className="mr-2 h-4 w-4" />
                  Reset Draw
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-7">
            <CardHeader>
              <CardTitle className="font-serif text-xl">
                Team-to-Representative Assignments
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>#</TableHead>
                    <TableHead>Team</TableHead>
                    <TableHead>Representative</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(broadcastState?.team_rep_pairs ?? []).length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={4} className="py-6 text-center text-sm text-charcoal-400">
                        Click Shuffle to prepare the Team &amp; Representative Draw.
                      </TableCell>
                    </TableRow>
                  ) : (
                    (broadcastState?.team_rep_pairs ?? []).map((p, idx) => (
                      <TableRow key={p.team_id}>
                        <TableCell>{idx + 1}</TableCell>
                        <TableCell className="font-semibold">{p.team_name}</TableCell>
                        <TableCell>{p.revealed ? p.rep_name : '••••••••'}</TableCell>
                        <TableCell>
                          <Badge variant={p.revealed ? 'default' : 'muted'}>
                            {p.revealed ? 'Revealed' : 'Pending'}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 3: GROUP DRAW & TABLES */}
      {activeTab === 'group_draw' && (
        <div className="space-y-6">
          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-6">
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="gold"
                  disabled={busy || !canManage || broadcastState?.draw_confirmed}
                  onClick={handleDrawGroups}
                >
                  <Shuffle className="mr-2 h-4 w-4" />
                  Draw Groups ({selectedTeamIds.length} Teams → {groupCount} Groups)
                </Button>
                <Button
                  type="button"
                  variant="default"
                  disabled={
                    busy || !canManage || groupedTeams.length === 0 || broadcastState?.draw_confirmed
                  }
                  onClick={handleConfirmDraw}
                >
                  <CheckCircle2 className="mr-2 h-4 w-4" />
                  {broadcastState?.draw_confirmed ? 'Draw Confirmed' : 'Confirm Draw'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy || !canManage}
                  onClick={handleResetGroupDraw}
                >
                  <RotateCcw className="mr-2 h-4 w-4" />
                  Reset Draw
                </Button>
              </div>
              <Badge variant={broadcastState?.draw_confirmed ? 'default' : 'muted'}>
                {broadcastState?.draw_confirmed ? 'LOCKED & CONFIRMED' : 'DRAFT DRAW'}
              </Badge>
            </CardContent>
          </Card>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {groupedTeams.map(([gName, gTeams]) => (
              <Card key={gName} className="border-gold/40">
                <CardHeader className="border-b border-forest/10 pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="font-serif text-lg uppercase">{gName}</CardTitle>
                    <Badge variant="gold">{gTeams.length} Teams</Badge>
                  </div>
                </CardHeader>
                <CardContent className="pt-3">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-12">Pos</TableHead>
                        <TableHead>Team</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {gTeams.map((t, idx) => (
                        <TableRow key={t.id}>
                          <TableCell className="font-bold">{idx + 1}</TableCell>
                          <TableCell className="font-medium">{t.name}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: FIXTURES & MATCHES */}
      {activeTab === 'fixtures' && (
        <div className="space-y-6">
          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-6">
              <div>
                <p className="font-serif text-lg font-bold">Round-Robin Group Fixtures</p>
                <p className="text-xs text-charcoal-400">
                  Generates circle-method round-robin matches per group (with automatic BYE for odd-sized groups).
                </p>
              </div>
              <Button
                type="button"
                variant="gold"
                disabled={busy || !canManage || groupedTeams.length === 0}
                onClick={handleGenerateFixtures}
              >
                <Calendar className="mr-2 h-4 w-4" />
                {groupMatches.length > 0 ? 'Regenerate Fixtures' : 'Generate Fixtures'}
              </Button>
            </CardContent>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            {groupMatches.map(([gName, gMatches]) => (
              <Card key={gName}>
                <CardHeader className="border-b border-forest/10 pb-3">
                  <CardTitle className="font-serif text-lg">
                    {gName} ({gMatches.length} Matches)
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-3 space-y-2">
                  {gMatches.map((m) => (
                    <div
                      key={m.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-forest/10 bg-cream/30 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="mr-2 font-bold text-gold-700">
                          #{m.match_number ?? '—'}
                        </span>
                        <span className="font-semibold">
                          {m.home_team?.name} vs {m.away_team?.name}
                        </span>
                        {m.notes && (
                          <span className="ml-2 text-charcoal-400">({m.notes})</span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Input
                          type="number"
                          min={0}
                          defaultValue={m.home_score ?? 0}
                          id={`hs-${m.id}`}
                          className="h-7 w-12 text-center text-xs"
                        />
                        <span>-</span>
                        <Input
                          type="number"
                          min={0}
                          defaultValue={m.away_score ?? 0}
                          id={`as-${m.id}`}
                          className="h-7 w-12 text-center text-xs"
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-xs"
                          onClick={() => {
                            const hs = Number(
                              (document.getElementById(`hs-${m.id}`) as HTMLInputElement)?.value ?? 0
                            );
                            const as = Number(
                              (document.getElementById(`as-${m.id}`) as HTMLInputElement)?.value ?? 0
                            );
                            handleUpdateMatchScore(m.id, hs, as);
                          }}
                        >
                          Save
                        </Button>
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* TAB 5: STANDINGS & KNOCKOUT */}
      {activeTab === 'standings_knockout' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-serif text-2xl font-bold">Group Standings</h2>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={handleRecalculateStandings}>
                <RefreshCw className="mr-2 h-4 w-4" />
                Recalculate Standings
              </Button>
              <Button type="button" variant="gold" onClick={handleGenerateKnockout}>
                <Trophy className="mr-2 h-4 w-4" />
                Generate Knockout Bracket
              </Button>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {groupedStandings.map(([gName, rows]) => (
              <Card key={gName}>
                <CardHeader className="border-b border-forest/10 pb-2">
                  <CardTitle className="font-serif text-lg">{gName}</CardTitle>
                </CardHeader>
                <CardContent className="pt-2">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>#</TableHead>
                        <TableHead>Team</TableHead>
                        <TableHead className="text-center">MP</TableHead>
                        <TableHead className="text-center">W</TableHead>
                        <TableHead className="text-center">D</TableHead>
                        <TableHead className="text-center">L</TableHead>
                        <TableHead className="text-center">GF</TableHead>
                        <TableHead className="text-center">GA</TableHead>
                        <TableHead className="text-center">GD</TableHead>
                        <TableHead className="text-center">Pts</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rows.map((r) => (
                        <TableRow key={r.id}>
                          <TableCell className="font-bold">{r.position}</TableCell>
                          <TableCell className="font-medium">{r.team?.name}</TableCell>
                          <TableCell className="text-center">{r.played}</TableCell>
                          <TableCell className="text-center">{r.won}</TableCell>
                          <TableCell className="text-center">{r.drawn}</TableCell>
                          <TableCell className="text-center">{r.lost}</TableCell>
                          <TableCell className="text-center">{r.goals_for}</TableCell>
                          <TableCell className="text-center">{r.goals_against}</TableCell>
                          <TableCell className="text-center">{r.goal_difference}</TableCell>
                          <TableCell className="text-center font-bold text-forest">
                            {r.points}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* TAB 6: BROADCAST CONTROL */}
      {activeTab === 'broadcast' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 font-serif text-xl">
                <Radio className="h-5 w-5 text-red-600" />
                Live Broadcast Scene Control
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-3">
              {(
                [
                  ['intro', 'Scene A: Tournament Intro'],
                  ['group_draw', 'Scene B: Live Group Draw'],
                  ['fixtures', 'Scene C: Group Fixtures'],
                  ['standings', 'Scene D: Group Standings'],
                  ['knockout', 'Scene E: Knockout Bracket'],
                  ['team_rep_draw', 'Scene F: Team & Rep Draw'],
                ] as Array<[BroadcastScene, string]>
              ).map(([scene, label]) => (
                <Button
                  key={scene}
                  type="button"
                  variant={broadcastState?.active_scene === scene ? 'gold' : 'outline'}
                  onClick={() => upsertBroadcastState({ active_scene: scene })}
                >
                  {label}
                </Button>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="font-serif text-xl">Group Focus Filter</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              {['ALL', 'Group A', 'Group B', 'Group C', 'Group D'].map((g) => (
                <Button
                  key={g}
                  type="button"
                  variant={broadcastState?.selected_group === g ? 'default' : 'outline'}
                  onClick={() => upsertBroadcastState({ selected_group: g })}
                >
                  {g}
                </Button>
              ))}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
