import { useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Maximize2, Radio, Shuffle, Trophy } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { ClubCrest } from '@/components/common/ClubCrest';
import { SeoHead } from '@/components/common/SeoHead';
import {
  useBroadcastState,
  useTournamentMatches,
  useTournamentRealtime,
  useTournamentSeasons,
  useTournamentStandings,
  useTournamentTeams,
} from '@/hooks/useTournamentBroadcast';
import type { Match, Standing, Team } from '@/types/database';

export function TournamentBroadcastPage() {
  const { seasonId: routeSeasonId } = useParams();
  const { data: seasons = [] } = useTournamentSeasons();
  const season =
    seasons.find((s) => s.id === routeSeasonId) ??
    seasons[0];
  const seasonId = season?.id;

  useTournamentRealtime(seasonId);
  const { data: state } = useBroadcastState(seasonId);
  const { data: teams = [] } = useTournamentTeams(seasonId);
  const { data: matches = [] } = useTournamentMatches(seasonId);
  const { data: standings = [] } = useTournamentStandings(seasonId);

  const scene = state?.active_scene ?? 'intro';
  const selectedGroup = state?.selected_group ?? 'ALL';
  const qualifiersCount = state?.qualifiers_per_group ?? 2;

  const groupedTeams = useMemo(() => {
    const map: Record<string, Team[]> = {};
    for (const t of teams) {
      if (!t.group_name) continue;
      if (selectedGroup !== 'ALL' && t.group_name !== selectedGroup) continue;
      if (!map[t.group_name]) map[t.group_name] = [];
      map[t.group_name].push(t);
    }
    return Object.entries(map).sort(([a], [b]) => a.localeCompare(b));
  }, [teams, selectedGroup]);

  const groupedFixtures = useMemo(() => {
    const map: Record<string, Match[]> = {};
    for (const m of matches) {
      if (m.stage !== 'group') continue;
      const g = m.group_name || 'Group';
      if (selectedGroup !== 'ALL' && g !== selectedGroup) continue;
      if (!map[g]) map[g] = [];
      map[g].push(m);
    }
    return Object.entries(map).sort(([a], [b]) => a.localeCompare(b));
  }, [matches, selectedGroup]);

  const groupedStandings = useMemo(() => {
    const map: Record<string, Standing[]> = {};
    for (const s of standings) {
      const g = s.group_name || 'Group';
      if (selectedGroup !== 'ALL' && g !== selectedGroup) continue;
      if (!map[g]) map[g] = [];
      map[g].push(s);
    }
    return Object.entries(map).sort(([a], [b]) => a.localeCompare(b));
  }, [standings, selectedGroup]);

  const knockoutMatches = useMemo(
    () => matches.filter((m) => m.stage !== 'group'),
    [matches]
  );

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  return (
    <div className="min-h-screen bg-charcoal text-cream pitch-lines">
      <SeoHead title="Lords Cup Live Broadcast" />

      <div className="mx-auto flex min-h-screen max-w-[1800px] flex-col justify-between px-8 py-6">
        {/* Broadcast Header */}
        <header className="flex items-center justify-between rounded-sm border border-gold/40 bg-forest/95 px-6 py-4 shadow-2xl">
          <div className="flex items-center gap-4">
            <ClubCrest size="md" />
            <div>
              <p className="font-display text-xs font-bold uppercase tracking-[0.3em] text-gold">
                Lords of EWU · Official Broadcast
              </p>
              <h1 className="font-serif text-2xl font-bold text-cream md:text-3xl">
                {season?.name || 'Lords Cup Tournament'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Badge variant="gold" className="flex items-center gap-1.5 px-3 py-1 text-xs">
              <Radio className="h-3.5 w-3.5 animate-pulse text-red-600" />
              LIVE SYNC
            </Badge>
            <button
              type="button"
              onClick={toggleFullscreen}
              title="Toggle Fullscreen"
              className="rounded-sm border border-gold/40 bg-charcoal/80 p-2 text-gold hover:bg-charcoal"
            >
              <Maximize2 className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Main 16:9 Stage */}
        <main className="my-6 flex-1">
          <AnimatePresence mode="wait">
            {/* SCENE A: TOURNAMENT INTRO */}
            {scene === 'intro' && (
              <motion.div
                key="intro"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                className="flex h-full flex-col items-center justify-center rounded-sm border-2 border-gold/40 bg-forest-900/90 p-10 text-center shadow-2xl"
              >
                <Trophy className="mb-4 h-16 w-16 text-gold" />
                <p className="font-display text-sm font-bold uppercase tracking-[0.35em] text-gold">
                  East West University · Lords of EWU
                </p>
                <h2 className="mt-2 font-serif text-5xl font-bold text-cream">
                  {season?.name || 'Lords Cup'}
                </h2>
                <p className="mt-3 text-lg text-cream/70">
                  {teams.length} Participating Squads · {state?.group_count ?? 4} Groups
                </p>
                <div className="mt-8 grid w-full max-w-4xl grid-cols-3 gap-3 sm:grid-cols-5">
                  {teams.map((t) => (
                    <div
                      key={t.id}
                      className="rounded-sm border border-gold/30 bg-charcoal/80 px-3 py-2 text-sm font-semibold text-cream"
                    >
                      {t.name}
                    </div>
                  ))}
                </div>
              </motion.div>
            )}

            {/* SCENE B: LIVE GROUP DRAW */}
            {scene === 'group_draw' && (
              <motion.div
                key="group_draw"
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                className="space-y-6"
              >
                <div className="flex items-center justify-between">
                  <h2 className="font-serif text-3xl font-bold text-gold">
                    Official Group Stage Draw
                  </h2>
                  {state?.is_shuffling && (
                    <Badge variant="gold" className="animate-pulse px-4 py-1 text-sm">
                      <Shuffle className="mr-2 h-4 w-4" /> SHUFFLING TEAMS...
                    </Badge>
                  )}
                </div>

                <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
                  {groupedTeams.map(([gName, gTeams]) => (
                    <motion.div
                      key={gName}
                      initial={{ opacity: 0, y: 16 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="rounded-sm border-2 border-gold/50 bg-forest-900/95 p-5 shadow-2xl"
                    >
                      <div className="mb-4 flex items-center justify-between border-b border-gold/30 pb-2">
                        <h3 className="font-serif text-2xl font-bold uppercase text-gold">
                          {gName}
                        </h3>
                        <Badge variant="outline" className="border-gold/50 text-gold">
                          {gTeams.length} Teams
                        </Badge>
                      </div>
                      <ul className="space-y-2.5">
                        {gTeams.map((t, idx) => (
                          <motion.li
                            key={t.id}
                            initial={{ opacity: 0, x: -12 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ delay: idx * 0.08 }}
                            className="flex items-center gap-3 rounded-sm bg-charcoal/80 px-4 py-2.5 text-base font-semibold"
                          >
                            <span className="font-display text-sm font-bold text-gold">
                              {idx + 1}.
                            </span>
                            <span>{t.name}</span>
                          </motion.li>
                        ))}
                      </ul>
                    </motion.div>
                  ))}
                </div>
              </motion.div>
            )}

            {/* SCENE C: GROUP FIXTURES */}
            {scene === 'fixtures' && (
              <motion.div
                key="fixtures"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="grid gap-6 lg:grid-cols-2"
              >
                {groupedFixtures.map(([gName, gMatches]) => (
                  <div
                    key={gName}
                    className="rounded-sm border border-gold/40 bg-forest-900/95 p-5 shadow-xl"
                  >
                    <h3 className="mb-4 border-b border-gold/30 pb-2 font-serif text-2xl font-bold text-gold">
                      {gName} Fixtures
                    </h3>
                    <div className="space-y-2">
                      {gMatches.map((m) => (
                        <div
                          key={m.id}
                          className="flex items-center justify-between rounded-sm bg-charcoal/80 px-4 py-2.5 text-sm"
                        >
                          <span className="font-display text-xs font-bold text-gold">
                            M{m.match_number ?? '—'}
                          </span>
                          <span className="flex-1 px-3 text-center font-semibold">
                            {m.home_team?.name}{' '}
                            <span className="mx-2 text-gold">
                              {m.status === 'completed'
                                ? `${m.home_score} - ${m.away_score}`
                                : 'vs'}
                            </span>{' '}
                            {m.away_team?.name}
                          </span>
                          <span className="text-xs text-cream/60">{m.notes}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </motion.div>
            )}

            {/* SCENE D: GROUP STANDINGS */}
            {scene === 'standings' && (
              <motion.div
                key="standings"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="grid gap-6 lg:grid-cols-2"
              >
                {groupedStandings.map(([gName, rows]) => (
                  <div
                    key={gName}
                    className="rounded-sm border border-gold/40 bg-forest-900/95 p-5 shadow-xl"
                  >
                    <h3 className="mb-3 font-serif text-2xl font-bold text-gold">{gName}</h3>
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-gold/30 text-xs uppercase text-gold">
                          <th className="py-2">#</th>
                          <th>Team</th>
                          <th className="text-center">MP</th>
                          <th className="text-center">W</th>
                          <th className="text-center">D</th>
                          <th className="text-center">L</th>
                          <th className="text-center">GD</th>
                          <th className="text-center">Pts</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((r) => (
                          <tr
                            key={r.id}
                            className={`border-b border-cream/10 ${
                              r.position <= qualifiersCount ? 'bg-gold/10' : ''
                            }`}
                          >
                            <td className="py-2 font-bold text-gold">{r.position}</td>
                            <td className="font-semibold">{r.team?.name}</td>
                            <td className="text-center">{r.played}</td>
                            <td className="text-center">{r.won}</td>
                            <td className="text-center">{r.drawn}</td>
                            <td className="text-center">{r.lost}</td>
                            <td className="text-center">{r.goal_difference}</td>
                            <td className="text-center font-bold text-gold">{r.points}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </motion.div>
            )}

            {/* SCENE E: KNOCKOUT BRACKET */}
            {scene === 'knockout' && (
              <motion.div
                key="knockout"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="rounded-sm border border-gold/40 bg-forest-900/95 p-6 shadow-2xl"
              >
                <h2 className="mb-6 font-serif text-3xl font-bold text-gold">
                  Knockout Stage Bracket
                </h2>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {knockoutMatches.map((m) => (
                    <div
                      key={m.id}
                      className="rounded-sm border border-gold/40 bg-charcoal/85 p-4"
                    >
                      <Badge variant="gold" className="mb-2 uppercase">
                        {m.stage.replace('_', ' ')}
                      </Badge>
                      <p className="font-serif text-lg font-bold">{m.home_team?.name}</p>
                      <p className="my-1 text-xs font-bold text-gold">
                        {m.status === 'completed'
                          ? `${m.home_score} - ${m.away_score}`
                          : 'VS'}
                      </p>
                      <p className="font-serif text-lg font-bold">{m.away_team?.name}</p>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}

            {/* SCENE F: TEAM & REPRESENTATIVE DRAW */}
            {scene === 'team_rep_draw' && (
              <motion.div
                key="team_rep_draw"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="space-y-6"
              >
                <div className="flex items-center justify-between">
                  <h2 className="font-serif text-3xl font-bold text-gold">
                    Team &amp; Representative Draw
                  </h2>
                  {state?.is_shuffling && (
                    <Badge variant="gold" className="animate-pulse px-4 py-1 text-sm">
                      <Shuffle className="mr-2 h-4 w-4" /> SHUFFLING...
                    </Badge>
                  )}
                </div>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                  {(state?.team_rep_pairs ?? []).map((p, idx) => (
                    <motion.div
                      key={p.team_id}
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ delay: idx * 0.04 }}
                      className={`rounded-sm border p-4 ${
                        p.revealed
                          ? 'border-gold bg-forest-900/95 shadow-lg'
                          : 'border-cream/20 bg-charcoal/70'
                      }`}
                    >
                      <p className="text-xs font-bold uppercase text-gold">#{idx + 1}</p>
                      <p className="mt-1 font-serif text-lg font-bold text-cream">
                        {p.team_name}
                      </p>
                      <p className="mt-2 border-t border-cream/15 pt-2 text-sm font-semibold text-gold">
                        {p.revealed ? p.rep_name : 'Drawing...'}
                      </p>
                    </motion.div>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}
