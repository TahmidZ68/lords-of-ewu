-- ============================================================================
-- LORDS OF EWU — 15-Bidder Selection, Plot Budget Formula & Plot-Lock Rules
-- Migration: 0011_bidder_selection_and_budget_formula.sql
-- ============================================================================

-- 1. Extend auction_teams with original_plot
ALTER TABLE auction_teams
  ADD COLUMN IF NOT EXISTS original_plot auction_category;

-- 2. Extend auction_pool with is_bidder flag (separates selected bidders from pool)
ALTER TABLE auction_pool
  ADD COLUMN IF NOT EXISTS is_bidder BOOLEAN NOT NULL DEFAULT FALSE;

-- 3. Update default base prices & enabled categories on auctions
ALTER TABLE auctions
  ALTER COLUMN base_prices SET DEFAULT '{"A":10000,"B":8000,"C":6000,"D":4000,"E":2000,"GK":5000}'::jsonb,
  ALTER COLUMN enabled_categories SET DEFAULT ARRAY['A','B','C','D','E','GK']::TEXT[];

-- 4. RPC: Select exactly 15 bidders from uploaded pool & compute B_p = round(100000 * V_p / 495000)
CREATE OR REPLACE FUNCTION select_auction_bidders(
  p_auction_id UUID,
  p_pool_ids UUID[]
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_auction auctions%ROWTYPE;
  v_count INTEGER;
  v_plot auction_category;
  v_vp NUMERIC;
  v_bp INTEGER;
  v_lot RECORD;
  v_team_id UUID;
  v_idx INTEGER := 0;
  v_team_name TEXT;
BEGIN
  IF NOT has_any_role(ARRAY['SUPER_ADMIN', 'TOURNAMENT_ADMIN']::admin_role[]) THEN
    RAISE EXCEPTION 'Permission denied.';
  END IF;

  SELECT * INTO v_auction FROM auctions WHERE id = p_auction_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Auction not found.';
  END IF;

  v_count := COALESCE(array_length(p_pool_ids, 1), 0);
  IF v_count <> 15 THEN
    RAISE EXCEPTION 'You must select exactly 15 bidders (currently selected: %).', v_count;
  END IF;

  -- Reset previous bidder flags & auction_teams for this auction (only allowed in draft)
  IF v_auction.status <> 'draft' THEN
    RAISE EXCEPTION 'Bidders can only be reselected while auction is in draft status.';
  END IF;

  UPDATE auction_pool SET is_bidder = FALSE WHERE auction_id = p_auction_id;
  DELETE FROM auction_teams WHERE auction_id = p_auction_id;

  -- Mark the 15 selected players as bidders
  UPDATE auction_pool
  SET is_bidder = TRUE
  WHERE auction_id = p_auction_id
    AND id = ANY(p_pool_ids);

  -- Create/link a team & auction_team for each of the 15 bidders with B_p = round(100000 * V_p / 495000)
  FOR v_lot IN
    SELECT ap.id AS pool_id, ap.category, r.id AS reg_id, r.full_name, r.public_avatar_url
    FROM auction_pool ap
    JOIN registrations r ON r.id = ap.registration_id
    WHERE ap.auction_id = p_auction_id
      AND ap.id = ANY(p_pool_ids)
    ORDER BY ap.category, r.full_name
  LOOP
    v_idx := v_idx + 1;
    v_plot := v_lot.category;

    -- V_p = total base-price value assigned to that plot
    SELECT COALESCE(SUM(base_price), 0) INTO v_vp
    FROM auction_pool
    WHERE auction_id = p_auction_id
      AND category = v_plot;

    v_bp := ROUND(100000.0 * v_vp / 495000.0)::INTEGER;

    v_team_name := 'Squad ' || v_idx || ' (' || v_lot.full_name || ')';

    SELECT id INTO v_team_id
    FROM teams
    WHERE season_id = v_auction.season_id AND LOWER(name) = LOWER(v_team_name)
    LIMIT 1;

    IF v_team_id IS NULL THEN
      INSERT INTO teams (season_id, name, short_name, primary_color)
      VALUES (v_auction.season_id, v_team_name, 'S' || v_idx, '#153D2B')
      RETURNING id INTO v_team_id;
    END IF;

    INSERT INTO auction_teams (
      auction_id, team_id, representative_registration_id, representative_name,
      representative_photo_url, original_plot, initial_budget, spent_amount, remaining_budget
    )
    VALUES (
      p_auction_id, v_team_id, v_lot.reg_id, v_lot.full_name,
      v_lot.public_avatar_url, v_plot, v_bp, 0, v_bp
    );
  END LOOP;

  INSERT INTO auction_logs (auction_id, actor_id, action, details)
  VALUES (p_auction_id, auth.uid(), 'bidders_selected', jsonb_build_object('count', v_idx));

  RETURN jsonb_build_object('bidders_count', v_idx);
END;
$$;

-- 5. Update select_next_auction_player: allow A-E & GK, exclude is_bidder = TRUE, support 2nd round unsold
CREATE OR REPLACE FUNCTION select_next_auction_player(
  p_auction_id UUID,
  p_category auction_category,
  p_pool_id UUID DEFAULT NULL,
  p_include_unsold BOOLEAN DEFAULT FALSE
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

  SELECT * INTO v_auction FROM auctions WHERE id = p_auction_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Auction not found.';
  END IF;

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
      AND is_bidder = FALSE
      AND status IN ('available', 'unsold')
    FOR UPDATE;
  ELSE
    SELECT * INTO v_lot
    FROM auction_pool
    WHERE auction_id = p_auction_id
      AND category = p_category
      AND is_bidder = FALSE
      AND (
        status = 'available'
        OR (p_include_unsold = TRUE AND status = 'unsold')
      )
    ORDER BY (CASE WHEN status = 'available' THEN 0 ELSE 1 END), random()
    LIMIT 1
    FOR UPDATE;
  END IF;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No eligible players remaining in Plot %.', p_category;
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

-- 6. Update place_auction_bid: enforce bidder cannot purchase from their own original_plot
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
  IF NOT FOUND OR v_auction.status <> 'live' OR v_auction.current_pool_id IS NULL THEN
    RAISE EXCEPTION 'Auction must be live with an active player on the block.';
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
    RAISE EXCEPTION 'Selected bidder is not participating in this auction.';
  END IF;

  -- Rule: A bidder cannot purchase players from their own original plot
  IF v_team.original_plot IS NOT NULL AND v_team.original_plot = v_lot.category THEN
    RAISE EXCEPTION 'Bidder (%) cannot purchase players from their own original plot (Plot %).', v_team.representative_name, v_team.original_plot;
  END IF;

  IF v_auction.squad_size_limit IS NOT NULL AND v_team.players_purchased >= v_auction.squad_size_limit THEN
    RAISE EXCEPTION 'This bidder has reached the squad size limit.';
  END IF;

  IF v_auction.highest_team_id IS NULL THEN
    v_min_required := v_lot.base_price;
  ELSE
    v_min_required := v_auction.current_bid + v_auction.min_increment;
  END IF;

  IF p_bid_amount < v_min_required THEN
    RAISE EXCEPTION 'Bid must be at least % points.', v_min_required;
  END IF;

  IF p_bid_amount > v_team.remaining_budget THEN
    RAISE EXCEPTION 'Bid exceeds available balance (% points).', v_team.remaining_budget;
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

GRANT EXECUTE ON FUNCTION select_auction_bidders TO authenticated;
