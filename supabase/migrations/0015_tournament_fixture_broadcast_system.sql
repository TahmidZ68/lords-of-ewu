-- ============================================================================
-- Migration 0015: Tournament Fixture, Draw, Standings, Knockout & Broadcast
-- ============================================================================

-- 1. Live Broadcast & Draw State (1 row per season, Realtime-enabled)
CREATE TABLE IF NOT EXISTS tournament_broadcast_state (
  season_id UUID PRIMARY KEY REFERENCES seasons(id) ON DELETE CASCADE,
  active_scene TEXT NOT NULL DEFAULT 'intro',
  selected_group TEXT NOT NULL DEFAULT 'ALL',
  group_count INTEGER NOT NULL DEFAULT 4,
  qualifiers_per_group INTEGER NOT NULL DEFAULT 2,
  draw_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  is_shuffling BOOLEAN NOT NULL DEFAULT FALSE,
  revealed_count INTEGER NOT NULL DEFAULT 0,
  team_rep_pairs JSONB NOT NULL DEFAULT '[]'::jsonb,
  group_draw_order JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE tournament_broadcast_state ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read broadcast state" ON tournament_broadcast_state;
CREATE POLICY "Public can read broadcast state"
  ON tournament_broadcast_state FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Admins can manage broadcast state" ON tournament_broadcast_state;
CREATE POLICY "Admins can manage broadcast state"
  ON tournament_broadcast_state FOR ALL
  USING (has_any_role(ARRAY['SUPER_ADMIN', 'TOURNAMENT_ADMIN']::admin_role[]))
  WITH CHECK (has_any_role(ARRAY['SUPER_ADMIN', 'TOURNAMENT_ADMIN']::admin_role[]));

-- Enable Realtime for tournament_broadcast_state, teams, matches, standings
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE tournament_broadcast_state;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 2. Server-side Random Group Draw RPC
CREATE OR REPLACE FUNCTION draw_tournament_groups(
  p_season_id UUID,
  p_team_ids UUID[],
  p_group_count INTEGER DEFAULT 4
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total INTEGER;
  v_team RECORD;
  v_idx INTEGER := 0;
  v_base_size INTEGER;
  v_rem INTEGER;
  v_group_idx INTEGER;
  v_pos INTEGER;
  v_group_name TEXT;
  v_draw_order JSONB := '[]'::jsonb;
  v_group_counts INTEGER[];
BEGIN
  IF NOT has_any_role(ARRAY['SUPER_ADMIN', 'TOURNAMENT_ADMIN']::admin_role[]) THEN
    RAISE EXCEPTION 'Permission denied.';
  END IF;

  v_total := COALESCE(array_length(p_team_ids, 1), 0);
  IF v_total < 2 THEN
    RAISE EXCEPTION 'Select at least 2 teams for the group draw.';
  END IF;

  IF p_group_count < 1 OR p_group_count > 8 THEN
    RAISE EXCEPTION 'Group count must be between 1 and 8.';
  END IF;

  -- Clear previous group assignments for this season
  UPDATE teams SET group_name = NULL WHERE season_id = p_season_id;

  -- Even distribution: e.g. 15 teams / 4 groups => 4, 4, 4, 3
  v_base_size := v_total / p_group_count;
  v_rem := v_total % p_group_count;
  v_group_counts := array_fill(0, ARRAY[p_group_count]);

  FOR v_team IN
    SELECT id, name
    FROM teams
    WHERE season_id = p_season_id AND id = ANY(p_team_ids)
    ORDER BY random()
  LOOP
    v_idx := v_idx + 1;
    -- Assign sequentially into groups respecting even sizes (4-4-4-3)
    v_group_idx := 1;
    WHILE v_group_idx <= p_group_count LOOP
      IF v_group_counts[v_group_idx] < (v_base_size + CASE WHEN v_group_idx <= v_rem THEN 1 ELSE 0 END) THEN
        EXIT;
      END IF;
      v_group_idx := v_group_idx + 1;
    END LOOP;

    v_group_counts[v_group_idx] := v_group_counts[v_group_idx] + 1;
    v_pos := v_group_counts[v_group_idx];
    v_group_name := 'Group ' || chr(64 + v_group_idx);

    UPDATE teams SET group_name = v_group_name WHERE id = v_team.id;

    v_draw_order := v_draw_order || jsonb_build_object(
      'team_id', v_team.id,
      'team_name', v_team.name,
      'group_name', v_group_name,
      'position', v_pos,
      'revealed', true
    );
  END LOOP;

  INSERT INTO tournament_broadcast_state (
    season_id, group_count, draw_confirmed, is_shuffling, revealed_count, group_draw_order, updated_at
  )
  VALUES (
    p_season_id, p_group_count, FALSE, FALSE, v_idx, v_draw_order, NOW()
  )
  ON CONFLICT (season_id) DO UPDATE SET
    group_count = EXCLUDED.group_count,
    draw_confirmed = FALSE,
    is_shuffling = FALSE,
    revealed_count = EXCLUDED.revealed_count,
    group_draw_order = EXCLUDED.group_draw_order,
    updated_at = NOW();

  RETURN v_draw_order;
END;
$$;

-- 3. Server-side Round-Robin Fixture Generator (Circle Method with BYE support)
CREATE OR REPLACE FUNCTION generate_round_robin_fixtures(
  p_season_id UUID
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_group RECORD;
  v_ids UUID[];
  v_n INTEGER;
  v_rounds INTEGER;
  v_half INTEGER;
  v_r INTEGER;
  v_i INTEGER;
  v_home UUID;
  v_away UUID;
  v_match_num INTEGER := 0;
  v_temp UUID;
BEGIN
  IF NOT has_any_role(ARRAY['SUPER_ADMIN', 'TOURNAMENT_ADMIN']::admin_role[]) THEN
    RAISE EXCEPTION 'Permission denied.';
  END IF;

  -- Prevent accidental duplicates: clear existing unplayed group matches
  DELETE FROM matches
  WHERE season_id = p_season_id
    AND stage = 'group'
    AND status = 'scheduled';

  FOR v_group IN
    SELECT DISTINCT group_name
    FROM teams
    WHERE season_id = p_season_id AND group_name IS NOT NULL
    ORDER BY group_name
  LOOP
    SELECT array_agg(id ORDER BY name) INTO v_ids
    FROM teams
    WHERE season_id = p_season_id AND group_name = v_group.group_name;

    v_n := COALESCE(array_length(v_ids, 1), 0);
    IF v_n < 2 THEN
      CONTINUE;
    END IF;

    -- Pad with NULL (BYE) if odd number of teams
    IF v_n % 2 = 1 THEN
      v_ids := v_ids || NULL::UUID;
      v_n := v_n + 1;
    END IF;

    v_rounds := v_n - 1;
    v_half := v_n / 2;

    FOR v_r IN 1..v_rounds LOOP
      FOR v_i IN 1..v_half LOOP
        v_home := v_ids[v_i];
        v_away := v_ids[v_n - v_i + 1];

        IF v_home IS NOT NULL AND v_away IS NOT NULL AND v_home <> v_away THEN
          v_match_num := v_match_num + 1;
          INSERT INTO matches (
            season_id, stage, group_name, home_team_id, away_team_id,
            status, match_number, notes, is_published
          )
          VALUES (
            p_season_id, 'group', v_group.group_name, v_home, v_away,
            'scheduled', v_match_num, 'Round ' || v_r, TRUE
          );
        END IF;
      END LOOP;

      -- Rotate all except index 1
      v_temp := v_ids[v_n];
      FOR v_i IN REVERSE v_n..3 LOOP
        v_ids[v_i] := v_ids[v_i - 1];
      END LOOP;
      v_ids[2] := v_temp;
    END LOOP;
  END LOOP;

  RETURN v_match_num;
END;
$$;
