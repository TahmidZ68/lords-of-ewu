-- ============================================================================
-- Migration 0013: Update bidder budget formula to:
--   ROUND((100000 * (Eligible Value / Total Value)) / 500) * 500
-- where Eligible Value = sum of base_price outside bidder's original_plot,
-- and Total Value = dynamic sum of base_price across all plots in the pool.
-- ============================================================================

-- 1. Update select_auction_bidders RPC
DROP FUNCTION IF EXISTS select_auction_bidders(UUID, UUID[]);
CREATE OR REPLACE FUNCTION select_auction_bidders(
  p_auction_id UUID,
  p_pool_ids UUID[]
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_auction RECORD;
  v_count INTEGER;
  v_lot RECORD;
  v_idx INTEGER := 0;
  v_plot TEXT;
  v_total_vp BIGINT;
  v_eligible_vp BIGINT;
  v_bp INTEGER;
  v_team_name TEXT;
  v_team_id UUID;
BEGIN
  IF array_length(p_pool_ids, 1) IS DISTINCT FROM 15 THEN
    RAISE EXCEPTION 'Exactly 15 bidders must be selected (got %).', COALESCE(array_length(p_pool_ids, 1), 0);
  END IF;

  SELECT * INTO v_auction FROM auctions WHERE id = p_auction_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Auction not found.';
  END IF;

  IF v_auction.status <> 'draft' THEN
    RAISE EXCEPTION 'Bidders can only be reselected while auction is in draft status.';
  END IF;

  SELECT COUNT(DISTINCT id) INTO v_count
  FROM auction_pool
  WHERE auction_id = p_auction_id AND id = ANY(p_pool_ids);

  IF v_count <> 15 THEN
    RAISE EXCEPTION 'All 15 selected bidders must belong to this auction pool.';
  END IF;

  UPDATE auction_pool SET is_bidder = FALSE WHERE auction_id = p_auction_id;
  DELETE FROM auction_teams WHERE auction_id = p_auction_id;

  UPDATE auction_pool
  SET is_bidder = TRUE
  WHERE auction_id = p_auction_id
    AND id = ANY(p_pool_ids);

  -- Dynamic total base-price value across all plots in this auction
  SELECT COALESCE(SUM(base_price), 0) INTO v_total_vp
  FROM auction_pool
  WHERE auction_id = p_auction_id;

  FOR v_lot IN
    SELECT ap.id AS pool_id, ap.category, r.id AS reg_id, r.full_name, r.public_avatar_url
    FROM auction_pool ap
    JOIN registrations r ON r.id = ap.registration_id
    WHERE ap.auction_id = p_auction_id
      AND ap.id = ANY(p_pool_ids)
    ORDER BY ap.category, r.full_name
  LOOP
    v_idx := v_idx + 1;
    v_plot := v_lot.category::TEXT;

    -- Eligible base-price value = all plots outside bidder's original_plot
    SELECT COALESCE(SUM(base_price), 0) INTO v_eligible_vp
    FROM auction_pool
    WHERE auction_id = p_auction_id
      AND category::TEXT <> v_plot;

    IF v_total_vp > 0 THEN
      v_bp := (ROUND((100000.0 * v_eligible_vp / v_total_vp) / 500.0) * 500)::INTEGER;
    ELSE
      v_bp := 0;
    END IF;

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
      v_lot.public_avatar_url, v_plot::auction_category, v_bp, 0, v_bp
    );
  END LOOP;
END;
$$;

-- 2. Update recalculate_auction_budgets RPC (idempotent, preserves spent_amount)
CREATE OR REPLACE FUNCTION recalculate_auction_budgets(p_auction_id UUID)
RETURNS TABLE (
  squad_name TEXT,
  original_plot TEXT,
  v_p BIGINT,
  initial_budget INTEGER,
  spent_amount INTEGER,
  remaining_budget INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_team RECORD;
  v_total_vp BIGINT;
  v_eligible_vp BIGINT;
  v_bp INTEGER;
BEGIN
  -- Ensure all pool records in this auction have valid base_price
  UPDATE auction_pool ap
  SET base_price = COALESCE(
    NULLIF((a.base_prices ->> ap.category::TEXT)::INTEGER, 0),
    CASE ap.category
      WHEN 'A' THEN 10000
      WHEN 'B' THEN 8000
      WHEN 'C' THEN 6000
      WHEN 'D' THEN 4000
      WHEN 'E' THEN 2000
      WHEN 'GK' THEN 5000
      ELSE 3000
    END
  )
  FROM auctions a
  WHERE a.id = ap.auction_id
    AND ap.auction_id = p_auction_id
    AND (ap.base_price IS NULL OR ap.base_price <= 0);

  -- Dynamic total base-price value across all plots
  SELECT COALESCE(SUM(ap.base_price), 0) INTO v_total_vp
  FROM auction_pool ap
  WHERE ap.auction_id = p_auction_id;

  FOR v_team IN
    SELECT at.id, at.original_plot, at.spent_amount, t.name AS team_name
    FROM auction_teams at
    JOIN teams t ON t.id = at.team_id
    WHERE at.auction_id = p_auction_id
      AND at.original_plot IS NOT NULL
    ORDER BY at.original_plot, t.name
  LOOP
    SELECT COALESCE(SUM(ap.base_price), 0) INTO v_eligible_vp
    FROM auction_pool ap
    WHERE ap.auction_id = p_auction_id
      AND ap.category::TEXT <> v_team.original_plot::TEXT;

    IF v_total_vp > 0 THEN
      v_bp := (ROUND((100000.0 * v_eligible_vp / v_total_vp) / 500.0) * 500)::INTEGER;
    ELSE
      v_bp := 0;
    END IF;

    UPDATE auction_teams
    SET
      initial_budget = v_bp,
      remaining_budget = GREATEST(0, v_bp - COALESCE(v_team.spent_amount, 0))
    WHERE id = v_team.id;

    squad_name := v_team.team_name;
    original_plot := v_team.original_plot;
    v_p := v_eligible_vp;
    initial_budget := v_bp;
    spent_amount := COALESCE(v_team.spent_amount, 0);
    remaining_budget := GREATEST(0, v_bp - COALESCE(v_team.spent_amount, 0));
    RETURN NEXT;
  END LOOP;
END;
$$;

-- 3. Immediately recalculate budgets for all existing auctions
DO $$
DECLARE
  v_auction RECORD;
BEGIN
  FOR v_auction IN SELECT id FROM auctions LOOP
    PERFORM recalculate_auction_budgets(v_auction.id);
  END LOOP;
END;
$$;
