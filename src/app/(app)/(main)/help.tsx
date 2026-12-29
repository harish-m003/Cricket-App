import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';

import { IdChip } from '@/components/player/id-chip';
import { Button } from '@/components/ui/button';
import { Card, Section } from '@/components/ui/card';
import { ChevronDown } from '@/components/ui/icons';
import { Screen } from '@/components/ui/screen';
import { T } from '@/components/ui/text';
import { useTheme } from '@/lib/theme';
import { useSession } from '@/store/session';
import { toast } from '@/store/ui';

const TOPICS: { title: string; items: [string, string][] }[] = [
  {
    title: 'Scoring',
    items: [
      ['How do I score a match?', 'Create a match, pick both sides, then open it and tap Go to toss. After the openers are chosen, tap one button per ball. Overs, strike and totals look after themselves.'],
      ['I tapped the wrong button', 'Tap Undo. It takes back the last ball, along with any new batter or bowler picked after it. You can keep tapping to go further back in the current innings.'],
      ['The wrong batter is on strike', 'Open the options menu on the scoring screen and tap Swap strike.'],
      ['Can I score without a connection?', 'Yes. Every ball is saved on your phone first and sent when you are back online. You need a connection to create the match.'],
      ['What if two people score the same match?', 'Only one should score at a time. If the scores clash, you are asked whether to keep trying or load the version already saved.'],
      ['How are extras counted?', 'A wide or no-ball adds one run plus anything run, and is bowled again. Byes and leg byes count to the team but not to the bowler or batter.'],
    ],
  },
  {
    title: 'Teams and players',
    items: [
      ['Why can I only create three teams?', 'Each account can own up to three teams. Deleting one opens a place. Teams entered in a tournament you organise do not count.'],
      ['How do I add someone who is not on the app?', 'Choose Add by hand when adding a player. They get their own Player ID, but only registered players keep a career profile they control.'],
      ['Someone added me to the wrong team', 'Open the team and tap Leave team at the bottom.'],
    ],
  },
  {
    title: 'Your account',
    items: [
      ['How do I move to a new phone?', 'On the old phone, go to Settings and create a recovery code. On the new one, tap "I have a recovery code" on the first screen.'],
      ['How do I delete my account?', 'Go to Settings and tap Delete my account. It removes your profile, teams, tournaments and photos straight away and cannot be undone.'],
      ['How do I delete a match or tournament?', 'Open it, tap the menu at the top right and choose Delete. Only the person who created it can do this.'],
      ['What happens if I change my role?', 'Your dashboard shows different figures first. Nothing in your record is lost.'],
    ],
  },
];

function Question({ q, a, first }: { q: string; a: string; first: boolean }) {
  const [open, setOpen] = useState(false);
  const { c } = useTheme();
  return (
    <View className={first ? '' : 'border-t border-line'}>
      <Pressable accessibilityRole="button" aria-expanded={open} onPress={() => setOpen(!open)} className="min-h-[56px] flex-row items-center gap-3 py-2.5 active:opacity-60">
        <T variant="strong" className="min-w-0 flex-1">{q}</T>
        <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}><ChevronDown size={18} color={c.muted} /></View>
      </Pressable>
      {open ? <T tone="muted" className="pb-4">{a}</T> : null}
    </View>
  );
}

const SUPPORT = process.env.EXPO_PUBLIC_SUPPORT_EMAIL;

export default function HelpScreen() {
  const profile = useSession((s) => s.profile)!;
  const mail = () =>
    Linking.openURL(`mailto:${SUPPORT}?subject=${encodeURIComponent(`Help with CricketApp (${profile.player_code})`)}`).catch(() => toast(`Email us at ${SUPPORT}`, 'info'));
  return (
    <Screen main title="Help & Support" maxWidth={720}>
      {TOPICS.map((t) => (
        <Section key={t.title} title={t.title}>
          <Card className="py-1">{t.items.map(([q, a], i) => <Question key={q} q={q} a={a} first={i === 0} />)}</Card>
        </Section>
      ))}
      <Section title="Still stuck?">
        <T tone="muted">Include your Player ID so we can find your account.</T>
        <IdChip kind="Player" code={profile.player_code} name={profile.full_name} />
        {SUPPORT ? <Button label="Email support" onPress={() => void mail()} /> : null}
      </Section>
    </Screen>
  );
}
