# CricketApp

Teams, live ball-by-ball scoring, tournaments and career statistics for club cricket. Built with Expo SDK 58, React Native, TypeScript, NativeWind and Supabase. There are no login or sign-up pages: each device gets an anonymous account in the background.

## Set up

You need Node 22 or newer and a Supabase project.

### 1. Create the database

1. Open your project in the [Supabase dashboard](https://supabase.com/dashboard).
2. Go to **SQL Editor**, paste all of [`supabase/setup.sql`](supabase/setup.sql) and run it once. It runs as one transaction, so an error leaves nothing half-installed.
3. Optional: run [`supabase/seed.sql`](supabase/seed.sql) to add four demo opponent teams.

**Already set up?** Run only the files in [`supabase/updates`](supabase/updates) that you have not run yet, in name order.

If you prefer the CLI: `supabase link --project-ref <ref>`, then `supabase db push`.

### 2. Turn on anonymous sign-ins

**Authentication > Sign In / Providers > Allow anonymous sign-ins.** The app cannot create profiles without this. By default Supabase allows 30 anonymous sign-ins per hour from one IP address; raise it under **Authentication > Rate Limits** if a whole club will sign up on the same Wi-Fi.

### 3. Add your keys

Copy `.env.example` to `.env.local` and fill in the project URL and **publishable** key. Never put a secret or service-role key in this app.

### 4. Run it

```bash
npm install
npx expo start
```

Open it in Expo Go, or press `w` for a browser preview. Remote push notifications need a development build (see below).

## Commands

| Command | What it does |
|---|---|
| `npm test` | Scoring rules, database rules, tournaments and offline sync, run against real Postgres (PGlite) |
| `npm run typecheck` / `npm run lint` | Types and lint |
| `npm run db:bundle` | Rebuilds `supabase/setup.sql` and `supabase/updates` after you change a migration |
| `npm run backend:local` | A local stand-in for Supabase, to try the app without a cloud project |

To use the local backend, start it, then run Expo with `EXPO_PUBLIC_SUPABASE_URL=http://localhost:54321` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=local`. Its data is lost when it stops unless `LOCAL_BACKEND_DATA` names a folder.

## Build for phones

Change `ios.bundleIdentifier` and `android.package` in `app.json` to your own before the first store build. They cannot be changed after release.

```bash
npx eas-cli@latest init
npx eas-cli@latest build --profile development --platform android
npx eas-cli@latest build --profile production --platform all
```

`eas init` also adds the project id that push notifications need. Android push additionally needs FCM credentials uploaded with `eas credentials`. Delivery happens inside the database through `pg_net`, so there is no server to run.

## How it fits together

```
src/app          Screens (Expo Router). (app) is guarded; (app)/(main) is the sidebar.
src/components   UI kit (ui/) and feature components
src/domain       Cricket rules as pure functions: scoring, fixtures, wording
src/services     Every call to Supabase
src/store        Session, preferences, live scoring and sync
src/lib          Storage, theme, notifications, sharing
supabase         Migrations, setup.sql, seed.sql
tests            Test suites and the local backend
```

**Scoring is a list of events.** Totals, strike and statistics are always recalculated from the balls, so undo just removes the last one. The phone (`src/domain/scoring.ts`) and the server (`*_scoring.sql`) calculate independently, and `tests/scoring-parity.test.ts` plays random matches through both to prove they agree. If you change a rule in one, change it in the other.

**Offline scoring.** Each ball is saved to SQLite together with a queued operation, then sent in order. Every operation has an id that the server applies once, so a resent ball is never counted twice. If two people score the same match, the second is told and can keep trying or load the server's version.

**Security.** Row Level Security is on for every table. Scores, results and standings can only be changed through database functions that check who is calling. The three-team limit is enforced by a database trigger. Uploads are limited to 2 MB images in the user's own folder. The recovery code is stored only as a hash and works once.

**Deleting.** Deletes are real, not hidden rows. Deleting a match, team, tournament, photo or notification removes it from the database and storage, along with anything only it used. Deleting an account removes the profile, teams, tournaments, photos and sign-in. The one exception is a finished match that other registered players took part in: it stays in their records, with the person shown as "Deleted player".

## Rules worth knowing

- Standard formats need exactly 11 players a side. Custom overs allows 2 to 11.
- Wicketkeeper, captain and squad changes for a match do not alter the saved team.
- Super Over runs and wickets do not count towards career statistics or Net Run Rate.
- A side that is bowled out is charged its full overs in Net Run Rate.
- Win 2 points, tie or no result 1. Ties in the table are split by Net Run Rate, then wins.
- A run-out does not count as the bowler's wicket. Byes and leg byes are not charged to the bowler.
- There is no DLS or revised-target calculation, and no penalty-run entry.
