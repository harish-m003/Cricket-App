import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Choice } from '@/components/ui/fields';
import { T } from '@/components/ui/text';
import { oversText, teamName } from '@/domain/cricket-format';
import { availableBatters, availableBowlers, type InningsState, other } from '@/domain/scoring';
import type { Innings, MatchBundle, MatchPlayer, Side } from '@/domain/types';

function PickRow({ player, note, disabled, selected, onPress, first }: { player: MatchPlayer; note?: string; disabled?: boolean; selected?: boolean; onPress: () => void; first: boolean }) {
  return (
    <Pressable
      accessibilityRole="button" aria-disabled={disabled} aria-selected={selected} disabled={disabled} onPress={onPress}
      className={`min-h-[56px] flex-row items-center gap-3 rounded-lg px-2 py-2 active:bg-raised ${first ? '' : 'border-t border-line'} ${disabled ? 'opacity-45' : ''} ${selected ? 'bg-pitch/15' : ''}`}
    >
      <Avatar name={player.name} uri={player.photo_url} size={36} />
      <T variant="strong" className="min-w-0 flex-1" numberOfLines={1}>{player.name}</T>
      {note ? <T variant="small" tone="muted" className="max-w-[45%] text-right">{note}</T> : null}
    </Pressable>
  );
}

export function TossPanel({ bundle, onDone }: { bundle: MatchBundle; onDone: (winner: Side, decision: 'bat' | 'bowl') => void }) {
  const m = bundle.match;
  const [winner, setWinner] = useState<Side | null>(null);
  const [decision, setDecision] = useState<'bat' | 'bowl' | null>(null);
  const batting = winner && decision ? (decision === 'bat' ? winner : other(winner)) : null;
  return (
    <Card className="gap-5">
      <T variant="title">Toss</T>
      <Choice label="Who won the toss?" options={[{ value: 'a', label: m.team_a_name }, { value: 'b', label: m.team_b_name }]} value={winner} onChange={setWinner} />
      <Choice label="They chose to" options={[{ value: 'bat', label: 'Bat first' }, { value: 'bowl', label: 'Bowl first' }]} value={decision} onChange={setDecision} />
      {batting ? <T tone="muted">{teamName(m, batting)} will bat first.</T> : null}
      <Button label="Choose the openers" disabled={!batting} onPress={() => onDone(winner!, decision!)} />
    </Card>
  );
}

export function OpenersPanel({ bundle, battingSide, isSuper, target, startLabel, onStart }: {
  bundle: MatchBundle; battingSide: Side; isSuper: boolean; target: number | null; startLabel: string;
  onStart: (striker: string, nonStriker: string, bowler: string) => void;
}) {
  const [batters, setBatters] = useState<string[]>([]);
  const [bowler, setBowler] = useState<string | null>(null);
  const m = bundle.match;
  const list = (side: Side) => bundle.players.filter((p) => p.side === side && p.is_playing);
  const toggle = (id: string) => setBatters((b) => (b.includes(id) ? b.filter((x) => x !== id) : b.length < 2 ? [...b, id] : [b[0], id]));
  return (
    <View className="gap-4">
      {target !== null ? <Card><T variant="title">{teamName(m, battingSide)} need {target} to win</T></Card> : null}
      <View className="flex-row flex-wrap gap-4">
        <Card className="min-w-[270px] flex-1 gap-2">
          <T variant="heading">{isSuper ? 'Super Over batters' : 'Opening batters'}</T>
          <T variant="small" tone="muted">{teamName(m, battingSide)}. The first you tap faces the first ball.</T>
          <View>
            {list(battingSide).map((p, i) => <PickRow key={p.id} first={i === 0} player={p} selected={batters.includes(p.id)} note={batters[0] === p.id ? 'On strike' : batters[1] === p.id ? 'Non-striker' : undefined} onPress={() => toggle(p.id)} />)}
          </View>
        </Card>
        <Card className="min-w-[270px] flex-1 gap-2">
          <T variant="heading">Opening bowler</T>
          <T variant="small" tone="muted">{teamName(m, other(battingSide))}</T>
          <View>
            {list(other(battingSide)).map((p, i) => <PickRow key={p.id} first={i === 0} player={p} selected={bowler === p.id} note={bowler === p.id ? 'Opening bowler' : undefined} onPress={() => setBowler(p.id)} />)}
          </View>
        </Card>
      </View>
      <Button label={startLabel} disabled={batters.length < 2 || !bowler} onPress={() => onStart(batters[0], batters[1], bowler!)} />
    </View>
  );
}

export function NewBatterPanel({ bundle, innings, state, onPick }: { bundle: MatchBundle; innings: Innings; state: InningsState; onPick: (id: string, onStrike: boolean) => void }) {
  // By default the new batter takes the end the last one left.
  const [strike, setStrike] = useState<'new' | 'old' | null>(null);
  const newOnStrike = strike ? strike === 'new' : state.strikerId === null;
  const partner = bundle.players.find((p) => p.id === (state.strikerId ?? state.nonStrikerId));
  const hurt = new Set(state.batters.filter((b) => b.dismissal?.type === 'retired_hurt').map((b) => b.id));
  return (
    <Card className="gap-3">
      <T variant="heading">Who is in next?</T>
      {partner ? <Choice label="Who faces the next ball?" options={[{ value: 'new', label: 'New batter' }, { value: 'old', label: partner.name }]} value={newOnStrike ? 'new' : 'old'} onChange={setStrike} /> : null}
      <View>
        {availableBatters(innings, state, bundle.players).map((p, i) => <PickRow key={p.id} first={i === 0} player={p} note={hurt.has(p.id) ? 'Returning after retiring hurt' : undefined} onPress={() => onPick(p.id, newOnStrike)} />)}
      </View>
    </Card>
  );
}

export function NewBowlerPanel({ bundle, innings, state, onPick, midOver, onCancel }: {
  bundle: MatchBundle; innings: Innings; state: InningsState; onPick: (id: string) => void; midOver?: boolean; onCancel?: () => void;
}) {
  const strict = bundle.match.format !== 'custom';
  const list = availableBowlers(innings, state, bundle.players).filter((b) => b.player.id !== state.bowlerId);
  // Small sides can run out of bowlers with overs left, so their quota is advice, not a block.
  const blocked = (b: (typeof list)[number]) => b.bowledLast || (strict && b.quotaDone);
  return (
    <Card className="gap-3">
      <T variant="heading">{midOver ? 'Change bowler' : `Who bowls over ${Math.floor(state.legalBalls / 6) + 1}?`}</T>
      <View>
        {list.map((b, i) => {
          const figures = b.line ? `${oversText(b.line.balls)}-${b.line.maidens}-${b.line.runs}-${b.line.wickets}` : undefined;
          const note = b.bowledLast ? 'Bowled the last over' : b.quotaDone ? `${figures}, all overs used` : figures;
          return <PickRow key={b.player.id} first={i === 0} player={b.player} disabled={blocked(b)} note={note} onPress={() => onPick(b.player.id)} />;
        })}
      </View>
      {onCancel ? <Button compact kind="secondary" label="Keep the current bowler" onPress={onCancel} /> : null}
    </Card>
  );
}
