-- ============================================================================
-- Migration 0012: Fix Plot A (and any zero/null) base prices & idempotently
-- recalculate bidder budgets without touching spent_amount or purchases.
-- ============================================================================

-- 1. Fix any existing auction_pool rows with missing or zero base_price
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
  AND (ap.base_price IS NULL OR ap.base_price <= 0);

-- 2. Idempotent RPC to recalculate initial & remaining budgets for an auction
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
  v_vp BIGINT;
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

  -- Recalculate each bidder's initial_budget & remaining_budget without
  -- modifying spent_amount or any confirmed purchase records
  FOR v_team IN
    SELECT at.id, at.original_plot, at.spent_amount, t.name AS team_name
    FROM auction_teams at
    JOIN teams t ON t.id = at.team_id
    WHERE at.auction_id = p_auction_id
    ORDER BY at.original_plot, t.name
  LOOP
    SELECT COALESCE(SUM(ap.base_price), 0) INTO v_vp
    FROM auction_pool ap
    WHERE ap.auction_id = p_auction_id
      AND ap.category = v_team.original_plot;

    v_bp := ROUND(100000.0 * v_vp / 495000.0)::INTEGER;

    UPDATE auction_teams
    SET
      initial_budget = v_bp,
      remaining_budget = GREATEST(0, v_bp - COALESCE(v_team.spent_amount, 0))
    WHERE id = v_team.id;

    squad_name := v_team.team_name;
    original_plot := v_team.original_plot;
    v_p := v_vp;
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
