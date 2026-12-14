import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type {
  Auction,
  AuctionBid,
  AuctionLog,
  AuctionPoolItem,
  AuctionTeam,
  PublicAuctionPoolItem,
} from '@/types/database';

export function useAuctionList() {
  return useQuery({
    queryKey: ['auctions_list'],
    queryFn: async (): Promise<Auction[]> => {
      if (!isSupabaseConfigured || !supabase) return [];
      const { data } = await supabase
        .from('auctions')
        .select('*, season:seasons(*)')
        .order('created_at', { ascending: false });
      return (data ?? []) as Auction[];
    },
  });
}

export function useAuctionRealtime(auctionId?: string) {
  const qc = useQueryClient();

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || !auctionId) return;

    const channel = supabase
      .channel(`auction-live-${auctionId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'auctions', filter: `id=eq.${auctionId}` },
        () => {
          qc.invalidateQueries({ queryKey: ['auction', auctionId] });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'auction_teams', filter: `auction_id=eq.${auctionId}` },
        () => {
          qc.invalidateQueries({ queryKey: ['auction_teams', auctionId] });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'auction_pool', filter: `auction_id=eq.${auctionId}` },
        () => {
          qc.invalidateQueries({ queryKey: ['auction_pool', auctionId] });
          qc.invalidateQueries({ queryKey: ['public_auction_pool', auctionId] });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'auction_bids', filter: `auction_id=eq.${auctionId}` },
        () => {
          qc.invalidateQueries({ queryKey: ['auction_bids', auctionId] });
        }
      )
      .subscribe();

    return () => {
      supabase?.removeChannel(channel);
    };
  }, [auctionId, qc]);
}

export function useAuction(auctionId?: string) {
  return useQuery({
    queryKey: ['auction', auctionId],
    enabled: Boolean(auctionId),
    queryFn: async (): Promise<Auction | null> => {
      if (!isSupabaseConfigured || !supabase || !auctionId) return null;
      const { data } = await supabase
        .from('auctions')
        .select('*, season:seasons(*)')
        .eq('id', auctionId)
        .maybeSingle();
      return (data as Auction) ?? null;
    },
  });
}

export function useAuctionTeams(auctionId?: string) {
  return useQuery({
    queryKey: ['auction_teams', auctionId],
    enabled: Boolean(auctionId),
    queryFn: async (): Promise<AuctionTeam[]> => {
      if (!isSupabaseConfigured || !supabase || !auctionId) return [];
      const { data } = await supabase
        .from('auction_teams')
        .select('*, team:teams(*)')
        .eq('auction_id', auctionId)
        .order('created_at', { ascending: true });
      return (data ?? []) as AuctionTeam[];
    },
  });
}

export function useAuctionPool(auctionId?: string) {
  return useQuery({
    queryKey: ['auction_pool', auctionId],
    enabled: Boolean(auctionId),
    queryFn: async (): Promise<AuctionPoolItem[]> => {
      if (!isSupabaseConfigured || !supabase || !auctionId) return [];
      const { data } = await supabase
        .from('auction_pool')
        .select('*, registration:registrations(*), sold_to_team:teams(*)')
        .eq('auction_id', auctionId)
        .order('category', { ascending: true });
      return (data ?? []) as AuctionPoolItem[];
    },
  });
}

export function usePublicAuctionPool(auctionId?: string) {
  return useQuery({
    queryKey: ['public_auction_pool', auctionId],
    enabled: Boolean(auctionId),
    queryFn: async (): Promise<PublicAuctionPoolItem[]> => {
      if (!isSupabaseConfigured || !supabase || !auctionId) return [];
      const { data } = await supabase
        .from('public_auction_pool_display')
        .select('*')
        .eq('auction_id', auctionId);
      return (data ?? []) as PublicAuctionPoolItem[];
    },
  });
}

export function useAuctionBids(auctionId?: string, poolId?: string | null) {
  return useQuery({
    queryKey: ['auction_bids', auctionId, poolId],
    enabled: Boolean(auctionId && poolId),
    queryFn: async (): Promise<AuctionBid[]> => {
      if (!isSupabaseConfigured || !supabase || !auctionId || !poolId) return [];
      const { data } = await supabase
        .from('auction_bids')
        .select('*, team:teams(*)')
        .eq('auction_id', auctionId)
        .eq('pool_id', poolId)
        .order('created_at', { ascending: false })
        .limit(10);
      return (data ?? []) as AuctionBid[];
    },
  });
}

export function useAuctionLogs(auctionId?: string) {
  return useQuery({
    queryKey: ['auction_logs', auctionId],
    enabled: Boolean(auctionId),
    queryFn: async (): Promise<AuctionLog[]> => {
      if (!isSupabaseConfigured || !supabase || !auctionId) return [];
      const { data } = await supabase
        .from('auction_logs')
        .select('*')
        .eq('auction_id', auctionId)
        .order('created_at', { ascending: false })
        .limit(100);
      return (data ?? []) as AuctionLog[];
    },
  });
}
