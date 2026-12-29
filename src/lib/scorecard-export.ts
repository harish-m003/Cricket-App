import * as Print from 'expo-print';
import { Platform } from 'react-native';

import { dismissalText, formatText, nameLookup, oversText, rate, strikeRate, teamName } from '@/domain/cricket-format';
import { reduceInnings } from '@/domain/scoring';
import type { MatchBundle } from '@/domain/types';
import { toast } from '@/store/ui';

import { formatDate } from './dates';
import { errorText } from './errors';

const esc = (s: string | number) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);

export function scoreText(b: MatchBundle): string {
  const lines = b.innings.map((i) => {
    const s = reduceInnings(i, b.players, b.match.players_per_side);
    return `${teamName(b.match, i.batting_side)}${i.is_super_over ? ' (Super Over)' : ''}: ${s.runs}/${s.wickets} (${oversText(s.legalBalls)} ov)`;
  });
  return [`${b.match.team_a_name} v ${b.match.team_b_name}`, ...lines, b.match.result_text, `Match ID: ${b.match.code}`].filter(Boolean).join('\n');
}

function html(b: MatchBundle): string {
  const name = nameLookup(b.players);
  const m = b.match;
  const row = (cells: (string | number)[]) => `<tr>${cells.map((x, i) => `<td${i ? ' class="n"' : ''}>${i ? esc(x) : x}</td>`).join('')}</tr>`;
  const head = (cells: string[]) => `<tr>${cells.map((x, i) => `<th${i ? ' class="n"' : ''}>${x}</th>`).join('')}</tr>`;
  const innings = b.innings.map((i) => {
    const s = reduceInnings(i, b.players, m.players_per_side);
    const x = s.extras;
    return `<section><h2>${esc(teamName(m, i.batting_side))}${i.is_super_over ? ', Super Over' : ''} <b>${s.runs}/${s.wickets}</b> (${oversText(s.legalBalls)} ov)</h2>
      <table>${head(['Batting', 'R', 'B', '4s', '6s', 'SR'])}${s.batters.map((p) => row([`${esc(name(p.id))}<br><small>${esc(dismissalText(p, name, false))}</small>`, p.runs, p.balls, p.fours, p.sixes, strikeRate(p.runs, p.balls)])).join('')}</table>
      <p>Extras ${x.total} (wd ${x.wides}, nb ${x.noballs}, b ${x.byes}, lb ${x.legbyes})</p>
      <table>${head(['Bowling', 'O', 'M', 'R', 'W', 'Econ'])}${s.bowlers.map((p) => row([esc(name(p.id)), oversText(p.balls), p.maidens, p.runs, p.wickets, rate(p.runs, p.balls)])).join('')}</table>
      ${s.fallOfWickets.length ? `<p>Fall of wickets: ${s.fallOfWickets.map((f) => `${f.wicket}-${f.runs} (${esc(name(f.batterId))}, ${oversText(f.balls)})`).join(', ')}</p>` : ''}</section>`;
  }).join('');
  const toss = m.toss_winner ? `${teamName(m, m.toss_winner)} won the toss and chose to ${m.toss_decision === 'bat' ? 'bat' : 'bowl'}` : '';
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>
    @page{margin:18mm}body{font:12px system-ui,sans-serif;color:#101c16}h1{font-size:22px;margin:0 0 4px}h2{font-size:15px;margin:22px 0 6px;font-weight:500}
    table{width:100%;border-collapse:collapse;margin:6px 0}th{text-align:left;font-size:10px;color:#54645b}td,th{padding:5px 4px;border-bottom:1px solid #d7ded7;vertical-align:top}
    .n{text-align:right;font-variant-numeric:tabular-nums}small,p{color:#54645b}.r{font-size:15px;color:#0b6e45;font-weight:600}section{break-inside:avoid}</style></head><body>
    <h1>${esc(m.team_a_name)} v ${esc(m.team_b_name)}</h1><p>${esc([formatText(m), m.venue, formatDate(m.scheduled_at), b.tournament_name].filter(Boolean).join(', '))}<br>${esc(toss)}</p>
    ${m.result_text ? `<p class="r">${esc(m.result_text)}</p>` : ''}${m.player_of_match ? `<p>Player of the Match: ${esc(name(m.player_of_match))}</p>` : ''}${innings}<p>Match ID ${esc(m.code)}</p></body></html>`;
}

/** Saves the scorecard as a PDF and opens the share panel. */
export async function exportScorecard(b: MatchBundle) {
  try {
    if (Platform.OS === 'web') {
      const w = window.open('', '_blank');
      if (!w) return toast('Allow pop-ups to export the scorecard', 'error');
      w.document.write(html(b));
      w.document.close();
      return w.print();
    }
    const { uri } = await Print.printToFileAsync({ html: html(b) });
    const Sharing = await import('expo-sharing');
    await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: 'Share scorecard' });
  } catch (e) {
    toast(errorText(e), 'error');
  }
}
