-- ============================================================================
-- Migration 0014: Enforce max 1 player per category/plot per bidder
-- ============================================================================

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

  -- Rule: A bidder can purchase at most ONE player per category/plot
  IF EXISTS (
    SELECT 1
    FROM auction_pool ap
    WHERE ap.auction_id = p_auction_id
      AND ap.sold_to_team_id = p_team_id
      AND ap.status = 'sold'
      AND ap.category = v_lot.category
  ) THEN
    RAISE EXCEPTION 'Bidder (%) has already purchased a player from Plot %.', v_team.representative_name, v_lot.category;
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
    timer_ends_at = NOW() + make_interval(secs => COALESCE(v_auction.timer_seconds, 20))
  WHERE id = p_auction_id;

  RETURN jsonb_build_object(
    'ok', true,
    'bid_amount', p_bid_amount,
    'team_id', p_team_id
  );
END;
$$;
