# Mobile plan

Trainova ships today as an installable PWA. This plan describes how to get it
into the app stores without forking the codebase, and what has to be true
before each step.

## Where we are

- **Installable PWA:** `public/manifest.webmanifest`, standalone display,
  maskable icons, Apple web-app meta in `src/app/layout.tsx`.
- **Offline:** logging and progress run entirely on the device.
  `public/sw.js` keeps the app shell loadable with no network.
- **Phone-first layout:** a 5-tab bottom bar, safe-area insets on bars and
  sheets, 44 px touch targets, haptics through `navigator.vibrate` (Android
  only), and a full-screen live workout.
- **Data:** stored in IndexedDB on the device. An account syncs it.

Current limits:

- **iOS storage:** iOS Safari may evict site storage for sites that go
  unused for weeks, unless the app was added to the Home Screen. A guest
  with no account can lose data that way.
- **Push needs an account:** rest-timer alerts and reminders are sent by
  the server, so guests only get the timer while the app is open. On
  iPhone, only the Home Screen app can receive them.
- **No health data:** no access to HealthKit or Health Connect.
- **Not in the stores:** some users only find apps through the stores.

## Phase 1: harden the PWA (no new platform)

1. **Account nudge (done):** after the third workout, Home shows guests a
   card to create an account (their log carries over) or save a backup. In
   iPhone Safari it warns that Safari can delete the log
   (`src/components/GuestBackupCard.tsx`). "Not now" hides it for 30 days.
2. **Durable storage (done):** guests with a workout ask the browser to keep
   the site's storage (`src/lib/durableStorage.ts`); Profile → Your data
   shows the result and offers "Keep my data".
3. **Larger local store (done):** on the web the store lives in IndexedDB
   (`src/lib/idbStorage.ts`). On first load the localStorage copy moves
   over and is removed once IndexedDB has it; where IndexedDB can't be
   opened, it stays in localStorage. The native app keeps its SQLite-backed
   localStorage. Accounts still sync at most 5 MB (`PUT /api/state`).
4. **Wake lock (done):** the screen stays on during a live workout
   (`src/lib/wakeLock.ts` on the web where the Wake Lock API exists;
   `expo-keep-awake` in the native app).
5. **Web push (done, needs keys):** signed-in browsers can turn on
   rest-timer alerts and workout reminders in Profile → Notifications
   (`src/lib/push.ts`, `src/server/push.ts`, `public/sw.js`). On iPhone it
   works only in the app added to the Home Screen (iOS 16.4+). When the app
   goes to the background mid-rest it asks the server to push when the rest
   ends, and cancels that on return. Reminders go out once on each chosen
   day at the chosen time (local to the browser's time zone), and are
   skipped if a workout was already started that day. The server sends from
   a loop started at boot (`src/instrumentation.ts`), safe with several
   instances. Off until `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and
   `VAPID_SUBJECT` are set. The native app doesn't use web push: it
   schedules a local notification for the rest timer
   (`mobile/src/features/restAlerts.ts`) and has no reminders yet.

Exit criteria: no reported data loss for guests, and push works on an
installed iPhone and an Android phone.

## Phase 2: store builds with Capacitor

Wrap the same web app in Capacitor, rather than rewriting in React Native,
for three reasons:

- **One codebase:** the domain logic, the UI and the tests stay single.
- **Free updates:** web changes reach the app without store review, for
  anything that isn't native code.
- **Fit:** the app is already offline-first and touch-sized.

How:

- **Loading strategy:** decide between a static export and a remote shell.
  The app depends on server routes (`/api/*`), so start with a bundled
  offline shell that calls the hosted API, and avoid a thin
  remote-URL wrapper. Apple rejects pure web wrappers under guideline 4.2,
  and a bundled shell keeps the app usable offline.
- **Auth:** the cookie session needs the API on the same site. Otherwise add
  a token transport for the native app, stored in the Keychain or Keystore
  and never in JavaScript storage.
- **Native plugins:** haptics (iOS has none today), local notifications for
  the rest timer, keep-awake, and the status bar.
- **Accounts:** in-app account deletion already exists, which Apple
  requires.
- **Store listing:** the privacy labels must match `docs/AI.md`: data sent to
  the AI provider only with consent, nothing used for ads.

Exit criteria: TestFlight and an internal Play track pass a two-week workout
diary on real devices.

## Phase 3: native features

- **Health data:** HealthKit / Health Connect write-back of workouts and
  bodyweight, plus a bodyweight read to fill in the body log.
- **Watch:** an Apple Watch / Wear OS companion for set logging and the rest
  timer. This is a separate native project, so take it on only once Phase 2
  retention justifies it.
- **Widgets:** a home-screen widget showing the next workout and the streak.

## Not planned

- **React Native or Flutter rewrite:** it would duplicate the domain logic
  and the test suite with little gain for this kind of app.
- **Paid features:** none until store billing rules and a subscription model
  are decided.
