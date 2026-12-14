import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DownloadCloud, Plus, Upload, UserCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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
import { useAuction, useAuctionList, useAuctionPool } from '@/hooks/useAuction';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import type { AuctionCategory, Registration } from '@/types/database';

const CATEGORIES: AuctionCategory[] = ['A', 'B', 'C', 'D', 'E', 'GK'];

export function AdminAuctionPoolPage() {
  const { can } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const canManage = can('manage_tournaments');

  const { data: auctions = [] } = useAuctionList();
  const [auctionId, setAuctionId] = useState('');
  const [catFilter, setCatFilter] = useState('all');

  // Manual Add Player state
  const [manualOpen, setManualOpen] = useState(false);
  const [manualName, setManualName] = useState('');
  const [manualCategory, setManualCategory] = useState<AuctionCategory>('B');
  const [manualPosition, setManualPosition] = useState('');
  const [manualPhone, setManualPhone] = useState('');
  const [manualPhotoUrl, setManualPhotoUrl] = useState('');
  const [savingManual, setSavingManual] = useState(false);

  // CSV Import state
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvImporting, setCsvImporting] = useState(false);

  // 15-Bidder selection state
  const [selectedBidderIds, setSelectedBidderIds] = useState<string[]>([]);
  const [savingBidders, setSavingBidders] = useState(false);

  useEffect(() => {
    if (auctions.length > 0 && !auctionId) setAuctionId(auctions[0].id);
  }, [auctions, auctionId]);

  const { data: auction } = useAuction(auctionId);
  const { data: pool = [] } = useAuctionPool(auctionId);

  useEffect(() => {
    setSelectedBidderIds(pool.filter((p) => p.is_bidder).map((p) => p.id));
  }, [pool]);

  const toggleBidder = (poolId: string) => {
    setSelectedBidderIds((prev) =>
      prev.includes(poolId) ? prev.filter((id) => id !== poolId) : [...prev, poolId]
    );
  };

  const confirm15Bidders = async () => {
    if (!supabase || !auction || !canManage) return;
    if (selectedBidderIds.length !== 15) {
      toast({
        title: 'Select Exactly 15 Bidders',
        description: `Currently selected: ${selectedBidderIds.length} / 15.`,
        variant: 'error',
      });
      return;
    }
    setSavingBidders(true);
    const { error } = await supabase.rpc('select_auction_bidders', {
      p_auction_id: auction.id,
      p_pool_ids: selectedBidderIds,
    });
    setSavingBidders(false);
    if (error) {
      toast({ title: 'Bidder Selection Failed', description: error.message, variant: 'error' });
      return;
    }
    qc.invalidateQueries({ queryKey: ['auction_pool', auction.id] });
    qc.invalidateQueries({ queryKey: ['auction_teams', auction.id] });
    toast({
      title: '15 Bidders Confirmed & Budgets Calculated',
      description: 'Bidders separated from pool with B_p = round(100000 × V_p / 495000).',
      variant: 'success',
    });
  };

  const { data: approvedRegs = [] } = useQuery({
    queryKey: ['auction_eligible_regs', auction?.season_id],
    enabled: Boolean(auction?.season_id),
    queryFn: async () => {
      if (!supabase || !auction?.season_id) return [];
      const { data } = await supabase
        .from('registrations')
        .select('*')
        .eq('season_id', auction.season_id)
        .eq('registration_status', 'approved')
        .order('full_name');
      return (data ?? []) as Registration[];
    },
  });

  const importEligiblePlayers = async () => {
    if (!supabase || !auction || !canManage) return;
    const existingIds = new Set(pool.map((p) => p.registration_id));
    const toImport = approvedRegs.filter((r) => !existingIds.has(r.id));

    if (toImport.length === 0) {
      toast({ title: 'All Approved Players Already Imported' });
      return;
    }

    const rows = toImport.map((r) => {
      const isGk = r.preferred_position?.toLowerCase().includes('goal');
      const category: AuctionCategory = isGk ? 'GK' : 'B';
      const basePrice = isGk
        ? Number(auction.base_prices?.GK ?? 5000)
        : Number(auction.base_prices?.B ?? 6000);
      return {
        auction_id: auction.id,
        registration_id: r.id,
        category,
        base_price: basePrice,
        status: 'available',
      };
    });

    const { error } = await supabase.from('auction_pool').insert(rows);
    if (error) {
      toast({ title: 'Import Failed', description: error.message, variant: 'error' });
      return;
    }

    qc.invalidateQueries({ queryKey: ['auction_pool', auction.id] });
    toast({ title: `Imported ${rows.length} Approved Players`, variant: 'success' });
  };

  const addPlayersToDb = async (
    items: Array<{
      full_name: string;
      category: AuctionCategory;
      position?: string;
      phone?: string;
      email?: string;
      photo_url?: string;
    }>
  ) => {
    if (!supabase || !auction || !canManage || items.length === 0) return;

    const regRows = items.map((item, idx) => {
      const uid = crypto.randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase();
      return {
        season_id: auction.season_id,
        reference_code: `LOE-AUC-${uid}-${idx}`,
        full_name: item.full_name.trim(),
        email: item.email?.trim() || `player.${uid.toLowerCase()}.${idx}@lordsofewu.local`,
        phone: item.phone?.trim() || `019${uid.slice(0, 8)}`,
        facebook_url: 'https://facebook.com',
        preferred_position: item.position?.trim() || null,
        public_avatar_url: item.photo_url?.trim() || null,
        agreed_to_rules: true,
        registration_status: 'approved',
      };
    });

    const { data: insertedRegs, error: regErr } = await supabase
      .from('registrations')
      .insert(regRows)
      .select('id');

    if (regErr || !insertedRegs) {
      toast({
        title: 'Player Insert Failed',
        description: regErr?.message || 'Unable to create player records',
        variant: 'error',
      });
      return;
    }

    const poolRows = insertedRegs.map((reg, idx) => {
      const cat = items[idx].category;
      const defaultPrices: Record<string, number> = { A: 10000, B: 8000, C: 6000, D: 4000, E: 2000, GK: 5000 };
      const basePrice = Number(auction.base_prices?.[cat] ?? defaultPrices[cat] ?? 3000);
      return {
        auction_id: auction.id,
        registration_id: reg.id,
        category: cat,
        base_price: basePrice,
        status: 'available',
      };
    });

    const { error: poolErr } = await supabase
      .from('auction_pool')
      .upsert(poolRows, { onConflict: 'auction_id,registration_id' });
    if (poolErr) {
      toast({ title: 'Pool Insert Failed', description: poolErr.message, variant: 'error' });
      return;
    }

    qc.invalidateQueries({ queryKey: ['auction_pool', auction.id] });
    qc.invalidateQueries({ queryKey: ['auction_eligible_regs', auction.season_id] });
    toast({ title: `Added ${poolRows.length} Player(s) to Auction Pool`, variant: 'success' });
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualName.trim()) return;
    setSavingManual(true);
    await addPlayersToDb([
      {
        full_name: manualName,
        category: manualCategory,
        position: manualPosition,
        phone: manualPhone,
        photo_url: manualPhotoUrl,
      },
    ]);
    setSavingManual(false);
    setManualName('');
    setManualPosition('');
    setManualPhone('');
    setManualPhotoUrl('');
    setManualOpen(false);
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvImporting(true);
    try {
      const text = await file.text();
      const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
      if (lines.length < 2) {
        toast({ title: 'CSV must have a header row and at least 1 player', variant: 'error' });
        return;
      }

      const headers = lines[0].split(',').map((h) => h.trim().toLowerCase().replace(/['"]/g, ''));
      const nameIdx = headers.findIndex((h) => h.includes('name'));
      const catIdx = headers.findIndex((h) => h.includes('cat') || h.includes('plot'));
      const posIdx = headers.findIndex((h) => h.includes('pos'));
      const phoneIdx = headers.findIndex((h) => h.includes('phone'));
      const emailIdx = headers.findIndex((h) => h.includes('email'));
      const photoIdx = headers.findIndex((h) => h.includes('photo') || h.includes('image'));

      if (nameIdx === -1) {
        toast({ title: 'CSV must include a "name" or "full_name" column', variant: 'error' });
        return;
      }

      const parsed = lines
        .slice(1)
        .map((line) => {
          const cols = line.split(',').map((c) => c.trim().replace(/^["']|["']$/g, ''));
          const rawCat = (catIdx >= 0 ? cols[catIdx] : 'B').toUpperCase().replace('PLOT ', '').trim();
          const validCat: AuctionCategory = (['A', 'B', 'C', 'D', 'E', 'GK'] as AuctionCategory[]).includes(
            rawCat as AuctionCategory
          )
            ? (rawCat as AuctionCategory)
            : 'B';
          return {
            full_name: cols[nameIdx] || '',
            category: validCat,
            position: posIdx >= 0 ? cols[posIdx] : undefined,
            phone: phoneIdx >= 0 ? cols[phoneIdx] : undefined,
            email: emailIdx >= 0 ? cols[emailIdx] : undefined,
            photo_url: photoIdx >= 0 ? cols[photoIdx] : undefined,
          };
        })
        .filter((p) => p.full_name.length > 0);

      await addPlayersToDb(parsed);
      setCsvOpen(false);
    } finally {
      setCsvImporting(false);
    }
  };

  const updateCategory = async (poolId: string, category: AuctionCategory) => {
    if (!supabase || !auction || !canManage) return;
    const defaultPrices: Record<string, number> = { A: 10000, B: 8000, C: 6000, D: 4000, E: 2000, GK: 5000 };
    const basePrice = Number(auction.base_prices?.[category] ?? defaultPrices[category] ?? 3000);
    const { error } = await supabase
      .from('auction_pool')
      .update({ category, base_price: basePrice })
      .eq('id', poolId);
    if (error) {
      toast({ title: 'Update Failed', description: error.message, variant: 'error' });
      return;
    }
    qc.invalidateQueries({ queryKey: ['auction_pool', auction.id] });
  };

  const filtered = pool.filter((p) => (catFilter === 'all' ? true : p.category === catFilter));

  return (
    <div className="space-y-6">
      <SeoHead title="Player Auction Pool" />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-bold">Player Auction Pool</h1>
          <p className="text-sm text-charcoal-400">
            Import approved players from registrations (zero duplicates) and assign Plots B–E, GK,
            or Plot A (non-auctioned).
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
                    {a.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {canManage && auction && (
            <>
              <Button onClick={() => setManualOpen(true)}>
                <Plus className="h-4 w-4" />
                Add Player Manually
              </Button>
              <Button variant="outline" onClick={() => setCsvOpen(true)}>
                <Upload className="h-4 w-4" />
                Import CSV
              </Button>
              <Button variant="secondary" onClick={importEligiblePlayers}>
                <DownloadCloud className="h-4 w-4" />
                Import Approved ({approvedRegs.length})
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Select value={catFilter} onValueChange={setCatFilter}>
          <SelectTrigger className="w-48">
            <SelectValue placeholder="Filter Category" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Categories ({pool.length})</SelectItem>
            {CATEGORIES.map((c) => (
              <SelectItem key={c} value={c}>
                {c === 'GK' ? 'Goalkeeper (GK)' : `Plot ${c}`}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {canManage && auction && (
          <div className="flex flex-wrap items-center gap-2 rounded-sm border border-gold/50 bg-cream-100 px-3 py-2">
            <span className="text-xs font-semibold">
              Selected Bidders: <strong>{selectedBidderIds.length} / 15</strong>
            </span>
            <Button
              size="sm"
              variant={selectedBidderIds.length === 15 ? 'gold' : 'outline'}
              disabled={savingBidders || auction.status !== 'draft'}
              onClick={confirm15Bidders}
            >
              <UserCheck className="h-3.5 w-3.5" />
              {savingBidders ? 'Calculating...' : 'Confirm 15 Bidders & Budgets'}
            </Button>
          </div>
        )}
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-12">Bidder</TableHead>
                <TableHead>Player</TableHead>
                <TableHead>ID</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Base Price</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Sold To</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>
                    <Checkbox
                      disabled={!canManage || auction?.status !== 'draft'}
                      checked={selectedBidderIds.includes(item.id)}
                      onCheckedChange={() => toggleBidder(item.id)}
                    />
                  </TableCell>
                  <TableCell className="font-semibold">
                    {item.registration?.full_name ?? 'Player'}
                    {item.is_bidder && (
                      <Badge variant="gold" className="ml-2 text-[10px]">
                        BIDDER
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="font-display text-xs text-forest">
                    {item.registration?.reference_code}
                  </TableCell>
                  <TableCell>
                    {canManage && item.status === 'available' ? (
                      <Select
                        value={item.category}
                        onValueChange={(v) => updateCategory(item.id, v as AuctionCategory)}
                      >
                        <SelectTrigger className="h-8 w-28">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {CATEGORIES.map((c) => (
                            <SelectItem key={c} value={c}>
                              {c === 'GK' ? 'GK' : `Plot ${c}`}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <Badge variant="muted">
                        {item.category === 'GK' ? 'GK' : `Plot ${item.category}`}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="font-semibold">
                    {item.category === 'A'
                      ? 'Rep (Not Auctioned)'
                      : `${Number(item.base_price).toLocaleString()} coins`}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        item.status === 'sold'
                          ? 'default'
                          : item.status === 'currently_auctioning'
                          ? 'gold'
                          : 'outline'
                      }
                    >
                      {item.status.replace('_', ' ')}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs">
                    {item.sold_to_team?.name
                      ? `${item.sold_to_team.name} (${Number(item.sold_price).toLocaleString()})`
                      : '—'}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Manual Add Player Dialog */}
      <Dialog open={manualOpen} onOpenChange={setManualOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Player Manually to Auction Pool</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleManualSubmit} className="space-y-3">
            <div className="space-y-1">
              <Label>Player Full Name *</Label>
              <Input
                required
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                placeholder="e.g., Tahmid Zoayed"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Plot / Category *</Label>
                <Select
                  value={manualCategory}
                  onValueChange={(v) => setManualCategory(v as AuctionCategory)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c === 'GK' ? 'Goalkeeper (GK)' : `Plot ${c}`}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Position (Optional)</Label>
                <Input
                  value={manualPosition}
                  onChange={(e) => setManualPosition(e.target.value)}
                  placeholder="Forward, Midfielder..."
                />
              </div>
              <div className="space-y-1">
                <Label>Phone (Optional)</Label>
                <Input
                  value={manualPhone}
                  onChange={(e) => setManualPhone(e.target.value)}
                  placeholder="01XXXXXXXXX"
                />
              </div>
              <div className="space-y-1">
                <Label>Photo URL (Optional)</Label>
                <Input
                  value={manualPhotoUrl}
                  onChange={(e) => setManualPhotoUrl(e.target.value)}
                  placeholder="https://..."
                />
              </div>
            </div>
            <Button type="submit" disabled={savingManual}>
              {savingManual ? 'Adding...' : 'Add to Auction Pool'}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* CSV Import Dialog */}
      <Dialog open={csvOpen} onOpenChange={setCsvOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Import Players from CSV (Excel / Google Sheets)</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 text-sm">
            <p className="text-xs text-charcoal-500">
              Export your Excel or Google Sheet as <strong>.csv</strong> with columns:{' '}
              <code>name</code>, <code>category</code> (B, C, D, E, GK, or A), and optional{' '}
              <code>position</code>, <code>phone</code>, <code>email</code>, <code>photo_url</code>.
            </p>
            <Input
              type="file"
              accept=".csv,text/csv"
              disabled={csvImporting}
              onChange={handleCsvUpload}
            />
            {csvImporting && <p className="text-xs text-forest">Importing players...</p>}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
