-- ============================================================================
-- LORDS OF EWU — Dynamic Live Player Auction System
-- Migration: 0010_auction_system.sql
-- ============================================================================

DO $$ BEGIN
  CREATE TYPE auction_status AS ENUM ('draft', 'live', 'paused', 'completed', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE auction_pool_status AS ENUM ('available', 'currently_auctioning', 'sold', 'unsold');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE auction_category AS ENUM ('A', 'B', 'C', 'D', 'E', 'GK');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ----------------------------------------------------------------------------
-- 1. AUCTIONS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS auctions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  season_id UUID NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  status auction_status NOT NULL DEFAULT 'draft',
  default_budget NUMERIC(12, 2) NOT NULL DEFAULT 100000 CHECK (default_budget >= 0),
  min_increment NUMERIC(12, 2) NOT NULL DEFAULT 500 CHECK (min_increment > 0),
  timer_seconds INTEGER NOT NULL DEFAULT 30 CHECK (timer_seconds >= 5),
  squad_size_limit INTEGER CHECK (squad_size_limit IS NULL OR squad_size_limit >= 1),
  base_prices JSONB NOT NULL DEFAULT '{"B":6000,"C":4000,"D":3000,"E":2000,"GK":5000}'::jsonb,
  enabled_categories TEXT[] NOT NULL DEFAULT ARRAY['B','C','D','E','GK']::TEXT[],
  current_pool_id UUID,
  current_bid NUMERIC(12, 2) NOT NULL DEFAULT 0,
  highest_team_id UUID REFERENCES teams(id) ON DELETE SET NULL,
  timer_ends_at TIMESTAMPTZ,
  timer_paused_remaining INTEGER,
  created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_auctions_season ON auctions(season_id, created_at DESC);

CREATE TRIGGER trg_auctions_updated_at
  BEFORE UPDATE ON auctions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. AUCTION TEAMS (Dynamic participating teams + Plot A representative + budgets)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS auction_teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auction_id UUID NOT NULL REFERENCES auctions(id) ON DELETE CASCADE,
  team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  representative_registration_id UUID REFERENCES registrations(id) ON DELETE SET NULL,
  representative_name TEXT,
  representative_photo_url TEXT,
  initial_budget NUMERIC(12, 2) NOT NULL DEFAULT 100000 CHECK (initial_budget >= 0),
  spent_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (spent_amount >= 0),
  remaining_budget NUMERIC(12, 2) NOT NULL DEFAULT 100000 CHECK (remaining_budget >= 0),
  players_purchased INTEGER NOT NULL DEFAULT 0 CHECK (players_purchased >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (auction_id, team_id)
);

CREATE INDEX IF NOT EXISTS idx_auction_teams_auction ON auction_teams(auction_id);

CREATE TRIGGER trg_auction_teams_updated_at
  BEFORE UPDATE ON auction_teams
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. AUCTION PLAYER POOL (Linked to existing registrations, no duplicate players)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS auction_pool (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auction_id UUID NOT NULL REFERENCES auctions(id) ON DELETE CASCADE,
  registration_id UUID NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
  category auction_category NOT NULL DEFAULT 'B',
  base_price NUMERIC(12, 2) NOT NULL DEFAULT 6000 CHECK (base_price >= 0),
  status auction_pool_status NOT NULL DEFAULT 'available',
  sold_to_team_id UUID REFERENCES teams(id) ON DELETE SET NULL,
  sold_price NUMERIC(12, 2),
  sold_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (auction_id, registration_id)
);

CREATE INDEX IF NOT EXISTS idx_auction_pool_lookup ON auction_pool(auction_id, category, status);

CREATE TRIGGER trg_auction_pool_updated_at
  BEFORE UPDATE ON auction_pool
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. AUCTION BIDS & LOGS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS auction_bids (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auction_id UUID NOT NULL REFERENCES auctions(id) ON DELETE CASCADE,
  pool_id UUID NOT NULL REFERENCES auction_pool(id) ON DELETE CASCADE,
  team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  bid_amount NUMERIC(12, 2) NOT NULL CHECK (bid_amount > 0),
  placed_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_auction_bids_pool ON auction_bids(pool_id, created_at DESC);

CREATE TABLE IF NOT EXISTS auction_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auction_id UUID NOT NULL REFERENCES auctions(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_auction_logs_auction ON auction_logs(auction_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 5. SAFE PUBLIC VIEW FOR BROADCAST SCREEN (Zero PII)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public_auction_pool_display AS
SELECT
  ap.id,
  ap.auction_id,
  ap.registration_id,
  ap.category,
  ap.base_price,
  ap.status,
  ap.sold_to_team_id,
  ap.sold_price,
  ap.sold_at,
  r.reference_code AS player_code,
  r.full_name AS player_name,
  r.preferred_position,
  r.department,
  r.public_avatar_url AS photo_url,
  t.name AS sold_to_team_name
FROM auction_pool ap
JOIN registrations r ON r.id = ap.registration_id
LEFT JOIN teams t ON t.id = ap.sold_to_team_id;

GRANT SELECT ON public_auction_pool_display TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 6. ROW LEVEL SECURITY
-- ----------------------------------------------------------------------------
ALTER TABLE auctions ENABLE ROW LEVEL SECURITY;
ALTER TABLE auction_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE auction_pool ENABLE ROW LEVEL SECURITY;
ALTER TABLE auction_bids ENABLE ROW LEVEL SECURITY;
ALTER TABLE auction_logs ENABLE ROW LEVEL SECURITY;

-- Public can read live/paused/completed auctions & teams & bids for broadcast screen
CREATE POLICY "Public can read active or completed auctions"
  ON auctions FOR SELECT
  USING (status IN ('live', 'paused', 'completed') OR is_active_admin());

CREATE POLICY "Tournament and super admins manage auctions"
  ON auctions FOR ALL
  USING (has_any_role(ARRAY['SUPER_ADMIN', 'TOURNAMENT_ADMIN']::admin_role[]))
  WITH CHECK (has_any_role(ARRAY['SUPER_ADMIN', 'TOURNAMENT_ADMIN']::admin_role[]));

CREATE POLICY "Public can read auction teams"
  ON auction_teams FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM auctions a
      WHERE a.id = auction_teams.auction_id
        AND (a.status IN ('live', 'paused', 'completed') OR is_active_admin())
    )
  );

CREATE POLICY "Tournament and super admins manage auction teams"
  ON auction_teams FOR ALL
  USING (has_any_role(ARRAY['SUPER_ADMIN', 'TOURNAMENT_ADMIN']::admin_role[]))
  WITH CHECK (has_any_role(ARRAY['SUPER_ADMIN', 'TOURNAMENT_ADMIN']::admin_role[]));

CREATE POLICY "Admins read auction pool directly"
  ON auction_pool FOR SELECT
  USING (is_active_admin());

CREATE POLICY "Tournament and super admins manage auction pool"
  ON auction_pool FOR ALL
  USING (has_any_role(ARRAY['SUPER_ADMIN', 'TOURNAMENT_ADMIN']::admin_role[]))
  WITH CHECK (has_any_role(ARRAY['SUPER_ADMIN', 'TOURNAMENT_ADMIN']::admin_role[]));

CREATE POLICY "Public can read auction bids"
  ON auction_bids FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM auctions a
      WHERE a.id = auction_bids.auction_id
        AND (a.status IN ('live', 'paused', 'completed') OR is_active_admin())
    )
  );

CREATE POLICY "Tournament and super admins manage auction bids"
  ON auction_bids FOR ALL
  USING (has_any_role(ARRAY['SUPER_ADMIN', 'TOURNAMENT_ADMIN']::admin_role[]))
  WITH CHECK (has_any_role(ARRAY['SUPER_ADMIN', 'TOURNAMENT_ADMIN']::admin_role[]));

CREATE POLICY "Active admins read auction logs"
  ON auction_logs FOR SELECT
  USING (is_active_admin());

-- ----------------------------------------------------------------------------
-- 7. ATOMIC SERVER-SIDE AUCTION RPCs
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION start_auction(p_auction_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_auction auctions%ROWTYPE;
  v_team_count INTEGER;
  v_missing_reps INTEGER;
BEGIN
  IF NOT has_any_role(ARRAY['SUPER_ADMIN', 'TOURNAMENT_ADMIN']::admin_role[]) THEN
    RAISE EXCEPTION 'Permission denied: TOURNAMENT_ADMIN or SUPER_ADMIN required.';
  END IF;

  SELECT * INTO v_auction FROM auctions WHERE id = p_auction_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Auction not found.';
  END IF;

  SELECT COUNT(*) INTO v_team_count FROM auction_teams WHERE auction_id = p_auction_id;
  IF v_team_count < 2 THEN
    RAISE EXCEPTION 'At least 2 participating teams are required to start an auction.';
  END IF;

  SELECT COUNT(*) INTO v_missing_reps
  FROM auction_teams
  WHERE auction_id = p_auction_id
    AND COALESCE(NULLIF(TRIM(representative_name), ''), '') = ''
    AND representative_registration_id IS NULL;

  IF v_missing_reps > 0 THEN
    RAISE EXCEPTION 'Every participating team must have a designated Plot A representative before starting.';
  END IF;

  UPDATE auctions
  SET status = 'live'
  WHERE id = p_auction_id;

  INSERT INTO auction_logs (auction_id, actor_id, action, details)
  VALUES (p_auction_id, auth.uid(), 'auction_started', jsonb_build_object('team_count', v_team_count));

  RETURN jsonb_build_object('status', 'live', 'team_count', v_team_count);
END;
$$;

CREATE OR REPLACE FUNCTION select_next_auction_player(
  p_auction_id UUID,
  p_category auction_category,
  p_pool_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_auction auctions%ROWTYPE;
  v_lot auction_pool%ROWTYPE;
BEGIN
  IF NOT has_any_role(ARRAY['SUPER_ADMIN', 'TOURNAMENT_ADMIN']::admin_role[]) THEN
    RAISE EXCEPTION 'Permission denied.';
  END IF;

  IF p_category = 'A' THEN
    RAISE EXCEPTION 'Plot A representatives are not auctioned.';
  END IF;

  SELECT * INTO v_auction FROM auctions WHERE id = p_auction_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Auction not found.';
  END IF;

  -- Return any currently_auctioning lot to available before picking next
  IF v_auction.current_pool_id IS NOT NULL THEN
    UPDATE auction_pool
    SET status = 'available'
    WHERE id = v_auction.current_pool_id
      AND status = 'currently_auctioning';
  END IF;

  IF p_pool_id IS NOT NULL THEN
    SELECT * INTO v_lot
    FROM auction_pool
    WHERE id = p_pool_id
      AND auction_id = p_auction_id
      AND status IN ('available', 'unsold')
      AND category <> 'A'
    FOR UPDATE;
  ELSE
    SELECT * INTO v_lot
    FROM auction_pool
    WHERE auction_id = p_auction_id
      AND category = p_category
      AND status = 'available'
    ORDER BY random()
    LIMIT 1
    FOR UPDATE;
  END IF;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No available players remaining in this category.';
  END IF;

  UPDATE auction_pool
  SET status = 'currently_auctioning'
  WHERE id = v_lot.id;

  UPDATE auctions
  SET
    current_pool_id = v_lot.id,
    current_bid = 0,
    highest_team_id = NULL,
    timer_ends_at = NOW() + (v_auction.timer_seconds || ' seconds')::INTERVAL,
    timer_paused_remaining = NULL
  WHERE id = p_auction_id;

  INSERT INTO auction_logs (auction_id, actor_id, action, details)
  VALUES (
    p_auction_id,
    auth.uid(),
    'player_selected',
    jsonb_build_object('pool_id', v_lot.id, 'category', v_lot.category, 'base_price', v_lot.base_price)
  );

  RETURN jsonb_build_object('pool_id', v_lot.id, 'category', v_lot.category, 'base_price', v_lot.base_price);
END;
$$;

CREATE OR REPLACE FUNCTION place_auction_bid(
  p_auction_id UUID,
  p_team_id UUID,
  p_bid_amount NUMERIC
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_auction auctions%ROWTYPE;
  v_lot auction_pool%ROWTYPE;
  v_team auction_teams%ROWTYPE;
  v_min_required NUMERIC;
BEGIN
  IF NOT has_any_role(ARRAY['SUPER_ADMIN', 'TOURNAMENT_ADMIN']::admin_role[]) THEN
    RAISE EXCEPTION 'Permission denied.';
  END IF;

  SELECT * INTO v_auction FROM auctions WHERE id = p_auction_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Auction not found.';
  END IF;

  IF v_auction.status <> 'live' THEN
    RAISE EXCEPTION 'Auction must be live to place a bid.';
  END IF;

  IF v_auction.current_pool_id IS NULL THEN
    RAISE EXCEPTION 'No player is currently on the block.';
  END IF;

  SELECT * INTO v_lot FROM auction_pool WHERE id = v_auction.current_pool_id FOR UPDATE;
  IF NOT FOUND OR v_lot.status <> 'currently_auctioning' THEN
    RAISE EXCEPTION 'Current player is not active for bidding.';
  END IF;

  SELECT * INTO v_team
  FROM auction_teams
  WHERE auction_id = p_auction_id AND team_id = p_team_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Selected team is not participating in this auction.';
  END IF;

  IF v_auction.squad_size_limit IS NOT NULL AND v_team.players_purchased >= v_auction.squad_size_limit THEN
    RAISE EXCEPTION 'This team has already reached the squad size limit.';
  END IF;

  IF v_auction.highest_team_id IS NULL THEN
    v_min_required := v_lot.base_price;
  ELSE
    v_min_required := v_auction.current_bid + v_auction.min_increment;
  END IF;

  IF p_bid_amount < v_min_required THEN
    RAISE EXCEPTION 'Bid must be at least % coins.', v_min_required;
  END IF;

  IF p_bid_amount > v_team.remaining_budget THEN
    RAISE EXCEPTION 'Bid exceeds team remaining budget (% coins).', v_team.remaining_budget;
  END IF;

  INSERT INTO auction_bids (auction_id, pool_id, team_id, bid_amount, placed_by)
  VALUES (p_auction_id, v_lot.id, p_team_id, p_bid_amount, auth.uid());

  UPDATE auctions
  SET
    current_bid = p_bid_amount,
    highest_team_id = p_team_id,
    timer_ends_at = NOW() + (v_auction.timer_seconds || ' seconds')::INTERVAL,
    timer_paused_remaining = NULL
  WHERE id = p_auction_id;

  RETURN jsonb_build_object('current_bid', p_bid_amount, 'highest_team_id', p_team_id);
END;
$$;

CREATE OR REPLACE FUNCTION finalize_auction_sale(p_auction_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_auction auctions%ROWTYPE;
  v_lot auction_pool%ROWTYPE;
  v_team auction_teams%ROWTYPE;
BEGIN
  IF NOT has_any_role(ARRAY['SUPER_ADMIN', 'TOURNAMENT_ADMIN']::admin_role[]) THEN
    RAISE EXCEPTION 'Permission denied.';
  END IF;

  SELECT * INTO v_auction FROM auctions WHERE id = p_auction_id FOR UPDATE;
  IF NOT FOUND OR v_auction.current_pool_id IS NULL THEN
    RAISE EXCEPTION 'No active player on the block.';
  END IF;

  IF v_auction.highest_team_id IS NULL OR v_auction.current_bid <= 0 THEN
    RAISE EXCEPTION 'Cannot mark SOLD without a valid highest bid.';
  END IF;

  SELECT * INTO v_lot FROM auction_pool WHERE id = v_auction.current_pool_id FOR UPDATE;
  IF v_lot.status = 'sold' THEN
    RAISE EXCEPTION 'Player is already sold.';
  END IF;

  SELECT * INTO v_team
  FROM auction_teams
  WHERE auction_id = p_auction_id AND team_id = v_auction.highest_team_id
  FOR UPDATE;

  IF v_auction.current_bid > v_team.remaining_budget THEN
    RAISE EXCEPTION 'Insufficient remaining budget to finalize sale.';
  END IF;

  -- Atomic budget deduction
  UPDATE auction_teams
  SET
    spent_amount = spent_amount + v_auction.current_bid,
    remaining_budget = remaining_budget - v_auction.current_bid,
    players_purchased = players_purchased + 1
  WHERE id = v_team.id;

  -- Mark player SOLD
  UPDATE auction_pool
  SET
    status = 'sold',
    sold_to_team_id = v_team.team_id,
    sold_price = v_auction.current_bid,
    sold_at = NOW()
  WHERE id = v_lot.id;

  -- Assign player to season team_players roster
  INSERT INTO team_players (season_id, team_id, registration_id, assigned_by)
  VALUES (v_auction.season_id, v_team.team_id, v_lot.registration_id, auth.uid())
  ON CONFLICT (season_id, registration_id)
  DO UPDATE SET team_id = EXCLUDED.team_id, assigned_by = auth.uid(), assigned_at = NOW();

  -- Clear active block
  UPDATE auctions
  SET
    current_pool_id = NULL,
    current_bid = 0,
    highest_team_id = NULL,
    timer_ends_at = NULL,
    timer_paused_remaining = NULL
  WHERE id = p_auction_id;

  INSERT INTO auction_logs (auction_id, actor_id, action, details)
  VALUES (
    p_auction_id,
    auth.uid(),
    'player_sold',
    jsonb_build_object(
      'pool_id', v_lot.id,
      'registration_id', v_lot.registration_id,
      'team_id', v_team.team_id,
      'sold_price', v_auction.current_bid
    )
  );

  RETURN jsonb_build_object(
    'status', 'sold',
    'team_id', v_team.team_id,
    'sold_price', v_auction.current_bid
  );
END;
$$;

CREATE OR REPLACE FUNCTION mark_auction_unsold(p_auction_id UUID, p_skip_only BOOLEAN DEFAULT FALSE)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_auction auctions%ROWTYPE;
BEGIN
  IF NOT has_any_role(ARRAY['SUPER_ADMIN', 'TOURNAMENT_ADMIN']::admin_role[]) THEN
    RAISE EXCEPTION 'Permission denied.';
  END IF;

  SELECT * INTO v_auction FROM auctions WHERE id = p_auction_id FOR UPDATE;
  IF NOT FOUND OR v_auction.current_pool_id IS NULL THEN
    RAISE EXCEPTION 'No active player on the block.';
  END IF;

  UPDATE auction_pool
  SET status = CASE WHEN p_skip_only THEN 'available'::auction_pool_status ELSE 'unsold'::auction_pool_status END
  WHERE id = v_auction.current_pool_id
    AND status = 'currently_auctioning';

  UPDATE auctions
  SET
    current_pool_id = NULL,
    current_bid = 0,
    highest_team_id = NULL,
    timer_ends_at = NULL,
    timer_paused_remaining = NULL
  WHERE id = p_auction_id;

  INSERT INTO auction_logs (auction_id, actor_id, action, details)
  VALUES (
    p_auction_id,
    auth.uid(),
    CASE WHEN p_skip_only THEN 'player_skipped' ELSE 'player_unsold' END,
    jsonb_build_object('pool_id', v_auction.current_pool_id)
  );

  RETURN jsonb_build_object('status', CASE WHEN p_skip_only THEN 'available' ELSE 'unsold' END);
END;
$$;

GRANT EXECUTE ON FUNCTION start_auction TO authenticated;
GRANT EXECUTE ON FUNCTION select_next_auction_player TO authenticated;
GRANT EXECUTE ON FUNCTION place_auction_bid TO authenticated;
GRANT EXECUTE ON FUNCTION finalize_auction_sale TO authenticated;
GRANT EXECUTE ON FUNCTION mark_auction_unsold TO authenticated;

-- Enable Supabase Realtime on live auction tables
ALTER PUBLICATION supabase_realtime ADD TABLE auctions;
ALTER PUBLICATION supabase_realtime ADD TABLE auction_teams;
ALTER PUBLICATION supabase_realtime ADD TABLE auction_pool;
ALTER PUBLICATION supabase_realtime ADD TABLE auction_bids;
