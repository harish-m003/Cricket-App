import type { TournamentFormat } from './fixtures';

export const TOURNAMENT_FORMAT: Record<TournamentFormat, { label: string; hint: string }> = {
  round_robin: { label: 'Round robin', hint: 'Everyone plays everyone once. The top of the table wins.' },
  league: { label: 'League', hint: 'Everyone plays everyone, once or twice. The top of the table wins.' },
  knockout: { label: 'Knockout', hint: 'Lose and you are out. Top entries get a bye if the numbers are uneven.' },
  league_knockout: { label: 'League + knockout', hint: 'A league decides who reaches the knockout rounds.' },
};
