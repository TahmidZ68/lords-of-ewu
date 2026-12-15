import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type { Match, Season, Standing, Team } from '@/types/database';

export type BroadcastScene =
  | 'intro'
  | 'team_rep_draw'
  | 'group_draw'
  | 'fixtures'
  | 'standings'
  | 'knockout';

export interface TeamRepPair {
  team_id: string;
  team_name: string;
  rep_name: string;
  revealed: boolean;
}

export interface GroupDrawItem {
  team_id: string;
  team_name: string;
  group_name: string;
  position: number;
  revealed: boolean;
}

export interface TournamentBroadcastState {
  season_id: string;
  active_scene: BroadcastScene;
  selected_group: string;
  group_count: number;
  qualifiers_per_group: number;
  draw_confirmed: boolean;
  is_shuffling: boolean;
  revealed_count: number;
  team_rep_pairs: TeamRepPair[];
  group_draw_order: GroupDrawItem[];
  updated_at: string;
}

export function useTournamentSeasons() {
  return useQuery({
    queryKey: ['tournament-seasons'],
    queryFn: async () => {
      if (!supabase) return [] as Season[];
      const { data, error } = await supabase
        .from('seasons')
        .select('*')
        .order('season_number', { ascending: false });
      if (error) throw error;
      return (data ?? []) as Season[];
    },
  });
}

export function useBroadcastState(seasonId: string | undefined) {
  return useQuery({
    queryKey: ['tournament-broadcast-state', seasonId],
    enabled: Boolean(seasonId),
    queryFn: async () => {
      if (!supabase || !seasonId) return null;
      const { data, error } = await supabase
        .from('tournament_broadcast_state')
        .select('*')
        .eq('season_id', seasonId)
        .maybeSingle();
      if (error) throw error;
      return (data ?? null) as TournamentBroadcastState | null;
    },
  });
}

export function useTournamentTeams(seasonId: string | undefined) {
  return useQuery({
    queryKey: ['tournament-teams', seasonId],
    enabled: Boolean(seasonId),
    queryFn: async () => {
      if (!supabase || !seasonId) return [] as Team[];
      const { data, error } = await supabase
        .from('teams')
        .select('*')
        .eq('season_id', seasonId)
        .order('name');
      if (error) throw error;
      return (data ?? []) as Team[];
    },
  });
}

export function useTournamentMatches(seasonId: string | undefined) {
  return useQuery({
    queryKey: ['tournament-matches', seasonId],
    enabled: Boolean(seasonId),
    queryFn: async () => {
      if (!supabase || !seasonId) return [] as Match[];
      const { data, error } = await supabase
        .from('matches')
        .select('*, home_team:teams!home_team_id(*), away_team:teams!away_team_id(*)')
        .eq('season_id', seasonId)
        .order('match_number', { ascending: true, nullsFirst: false });
      if (error) throw error;
      return (data ?? []) as Match[];
    },
  });
}

export function useTournamentStandings(seasonId: string | undefined) {
  return useQuery({
    queryKey: ['tournament-standings', seasonId],
    enabled: Boolean(seasonId),
    queryFn: async () => {
      if (!supabase || !seasonId) return [] as Standing[];
      const { data, error } = await supabase
        .from('standings')
        .select('*, team:teams(*)')
        .eq('season_id', seasonId)
        .order('group_name')
        .order('position');
      if (error) throw error;
      return (data ?? []) as Standing[];
    },
  });
}

export function useTournamentRealtime(seasonId: string | undefined) {
  const qc = useQueryClient();

  useEffect(() => {
    if (!supabase || !seasonId) return;

    const channel = supabase
      .channel(`tournament-live-${seasonId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tournament_broadcast_state', filter: `season_id=eq.${seasonId}` },
        () => {
          qc.invalidateQueries({ queryKey: ['tournament-broadcast-state', seasonId] });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'teams', filter: `season_id=eq.${seasonId}` },
        () => {
          qc.invalidateQueries({ queryKey: ['tournament-teams', seasonId] });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'matches', filter: `season_id=eq.${seasonId}` },
        () => {
          qc.invalidateQueries({ queryKey: ['tournament-matches', seasonId] });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'standings', filter: `season_id=eq.${seasonId}` },
        () => {
          qc.invalidateQueries({ queryKey: ['tournament-standings', seasonId] });
        }
      )
      .subscribe();

    return () => {
      supabase?.removeChannel(channel);
    };
  }, [seasonId, qc]);
}
