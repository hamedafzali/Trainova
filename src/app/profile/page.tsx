"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ChevronRight, Download, FileSpreadsheet, LogOut, Share, Shield, ShieldCheck, Smartphone, Trash2, Upload, Users, X } from "lucide-react";
import { useHydrated, useStore } from "@/lib/store";
import { signOut } from "@/lib/auth";
import { SIGN_IN_PATH } from "@/lib/paths";
import { pushState } from "@/lib/sync";
import type { UserProfile, Units } from "@/domain/types";
import {
  COACHING_LIMITS,
  normalizeCoaching,
  type EquipmentAccess,
  type RpePreference,
  type Weekday,
} from "@/domain/coachingProfile";
import { SCHEMA_VERSION } from "@/domain/legacy";
import { ThemeToggle } from "@/components/ThemeToggle";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { AccountPrivacy } from "@/components/AccountPrivacy";
import { NotificationSettings } from "@/components/NotificationSettings";
import { disablePush } from "@/lib/push";
import { Stepper } from "@/components/Stepper";
import { CardSkeleton } from "@/components/Skeleton";
import { PageHeader } from "@/components/kit";
import { Segmented } from "@/components/ui/Segmented";
import { backupSource, buildBackup, buildSetsCsv, download } from "@/lib/backup";
import { localDayKey } from "@/domain/streak";
import { formatWeight, fromDisplay, toDisplay } from "@/lib/units";
import { toast } from "@/lib/toast";
import { useInstall } from "@/lib/install";
import { useDurableStorage } from "@/lib/durableStorage";
import pkg from "../../../package.json";

const GOALS: { key: NonNullable<UserProfile["goal"]>; label: string }[] = [
  { key: "strength", label: "Strength" },
  { key: "hypertrophy", label: "Muscle" },
  { key: "fat_loss", label: "Fat loss" },
  { key: "health", label: "Health" },
];
const LEVELS: { key: NonNullable<UserProfile["experience"]>; label: string }[] = [
  { key: "beginner", label: "Beginner" },
  { key: "intermediate", label: "Intermediate" },
  { key: "advanced", label: "Advanced" },
];

/** Settings choices: lime pills. `onClear` lets a tap on the selected one clear it. */
function Choices<T extends string>({
  label,
  options,
  value,
  onChange,
  onClear,
  compact,
}: {
  label: string;
  options: { key: T; label: string }[];
  value: T | null;
  onChange: (v: T) => void;
  /** When set, tapping the selected option clears it. */
  onClear?: () => void;
  /** Round 44 px buttons for short labels (numbers). */
  compact?: boolean;
}) {
  return (
    <Segmented
      variant="choice"
      label={label}
      options={options}
      value={value}
      onChange={(k) => (onClear && value === k ? onClear() : onChange(k))}
      className={compact ? "grid max-w-[22rem] grid-cols-7 gap-1.5" : undefined}
      itemClassName={compact ? "aspect-square" : undefined}
    />
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2.5 p-4 sm:p-5">
      <div>
        <h3 className="text-sm font-semibold text-ink">{label}</h3>
        {hint && <p className="text-xs text-muted">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

function Section({ title, id, children }: { title: string; id?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 space-y-2">
      <h2 className="section-label px-1">{title}</h2>
      <div className="card divide-y divide-border overflow-hidden p-0">{children}</div>
    </section>
  );
}

/** Install to the home screen: a button where the browser offers it, steps on iOS, nothing once installed. */
function InstallRow() {
  const [state, install] = useInstall();
  if (state === "prompt")
    return (
      <Row label="Install app" hint="Open Trainova from your home screen, full screen and offline.">
        <button type="button" className="btn-secondary px-4 py-2.5 text-sm" onClick={install}>
          <Smartphone className="h-4 w-4" aria-hidden /> Install Trainova
        </button>
      </Row>
    );
  if (state === "ios")
    return (
      <Row label="Install app" hint="Open Trainova from your home screen, full screen and offline.">
        <p className="text-sm text-inkSoft">
          In Safari, tap <Share className="inline h-4 w-4 align-text-bottom" aria-label="Share" /> Share, then{" "}
          <span className="font-semibold text-ink">Add to Home Screen</span>.
        </p>
      </Row>
    );
  return null;
}

/** Whether the browser promised to keep this site's data (Safari can otherwise clear it after weeks unused). */
function StorageRow() {
  const [state, keep] = useDurableStorage();
  if (state === "unsupported" || state === "unknown") return null;
  return (
    <Row
      label="Storage on this device"
      hint={
        state === "kept"
          ? "Your browser keeps Trainova's data and won't clear it to free up space."
          : "Your browser may clear Trainova's data to free up space or after weeks unused. Ask it to keep the data, and export a backup now and then."
      }
    >
      {state === "kept" ? (
        <span className="badge-success">Kept</span>
      ) : (
        <button type="button" className="btn-secondary px-4 py-2.5 text-sm" onClick={keep}>
          <ShieldCheck className="h-4 w-4" aria-hidden /> Keep my data
        </button>
      )}
    </Row>
  );
}

const DAY_OPTIONS = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ key: String(n), label: String(n) }));
const WEEKDAYS: { day: Weekday; label: string; name: string }[] = [
  { day: 1, label: "M", name: "Monday" },
  { day: 2, label: "T", name: "Tuesday" },
  { day: 3, label: "W", name: "Wednesday" },
  { day: 4, label: "T", name: "Thursday" },
  { day: 5, label: "F", name: "Friday" },
  { day: 6, label: "S", name: "Saturday" },
  { day: 0, label: "S", name: "Sunday" },
];
const MINUTES = [30, 45, 60, 75, 90].map((n) => ({ key: String(n), label: `${n} min` }));
const EQUIPMENT_OPTIONS: { key: EquipmentAccess; label: string }[] = [
  { key: "gym", label: "Full gym" },
  { key: "machines", label: "Mostly machines" },
  { key: "dumbbells", label: "Dumbbells" },
  { key: "bodyweight", label: "No equipment" },
];
const RPE_OPTIONS: { key: RpePreference; label: string }[] = [
  { key: "always", label: "Every set" },
  { key: "sometimes", label: "Sometimes" },
  { key: "never", label: "Never" },
];

function NoteField({
  label,
  value,
  max,
  placeholder,
  onSave,
}: {
  label: string;
  value: string | null;
  max: number;
  placeholder: string;
  onSave: (v: string | null) => void;
}) {
  return (
    <textarea
      className="input min-h-[5.5rem] resize-y py-3 leading-relaxed"
      aria-label={label}
      maxLength={max}
      placeholder={placeholder}
      defaultValue={value ?? ""}
      onBlur={(e) => {
        const v = e.target.value.trim() || null;
        if (v !== value) {
          onSave(v);
          toast("Saved");
        }
      }}
    />
  );
}

/** Schedule, equipment, limitations and preferences the coach plans around. */
function TrainingSetup() {
  const coaching = useStore((s) => normalizeCoaching(s.profile.coaching));
  const update = useStore((s) => s.updateCoaching);
  const toggleDay = (d: Weekday) =>
    update({
      trainingDays: coaching.trainingDays.includes(d)
        ? coaching.trainingDays.filter((x) => x !== d)
        : [...coaching.trainingDays, d],
    });
  return (
    <Section title="Training setup" id="training">
      <Row label="Days per week" hint="How often you can realistically train. Tap again to clear.">
        <Choices
          label="Days per week"
          options={DAY_OPTIONS}
          compact
          value={coaching.daysPerWeek ? String(coaching.daysPerWeek) : null}
          onChange={(v) => update({ daysPerWeek: Number(v) })}
          onClear={() => update({ daysPerWeek: null })}
        />
      </Row>
      <Row label="Usual days" hint="Optional — leave empty if it changes week to week.">
        <div role="group" aria-label="Usual training days" className="grid max-w-[22rem] grid-cols-7 gap-1.5">
          {WEEKDAYS.map((w) => {
            const on = coaching.trainingDays.includes(w.day);
            return (
              <button
                key={w.day}
                type="button"
                aria-pressed={on}
                aria-label={w.name}
                onClick={() => toggleDay(w.day)}
                className={`grid aspect-square min-h-11 place-items-center rounded-full border text-sm font-semibold transition-colors ${
                  on ? "border-accentFill bg-accentFill text-onAccent" : "border-border bg-surface2 text-inkSoft hover:text-ink"
                }`}
              >
                {w.label}
              </button>
            );
          })}
        </div>
      </Row>
      <Row label="Session length" hint="Plans and AI suggestions are sized to fit.">
        <Choices
          label="Session length"
          options={MINUTES}
          value={coaching.sessionMinutes ? String(coaching.sessionMinutes) : null}
          onChange={(v) => update({ sessionMinutes: Number(v) })}
          onClear={() => update({ sessionMinutes: null })}
        />
      </Row>
      <Row label="Equipment">
        <Choices
          label="Equipment"
          options={EQUIPMENT_OPTIONS}
          value={coaching.equipment}
          onChange={(equipment) => update({ equipment })}
          onClear={() => update({ equipment: null })}
        />
      </Row>
      <Row label="Effort rating (RPE)" hint="Choose Never to hide the RPE picker while logging. Progression then uses smaller, safer jumps.">
        <Choices
          label="Effort rating"
          options={RPE_OPTIONS}
          value={coaching.rpe}
          onChange={(rpe) => update({ rpe })}
          onClear={() => update({ rpe: null })}
        />
      </Row>
      <Row label="Injuries and limitations" hint="Pain, injuries or movements to avoid. The coach won't program them. Not medical advice — see a clinician for pain.">
        <NoteField
          label="Injuries and limitations"
          value={coaching.limitations}
          max={COACHING_LIMITS.limitationsChars}
          placeholder="e.g. left knee hurts on deep squats; no overhead pressing"
          onSave={(limitations) => update({ limitations })}
        />
      </Row>
      <Row label="Notes for your coach" hint="Likes, dislikes, context — anything that helps.">
        <NoteField
          label="Notes for your coach"
          value={coaching.coachNotes}
          max={COACHING_LIMITS.notesChars}
          placeholder="e.g. I enjoy deadlifts, hate lunges; training for a hike in spring"
          onSave={(coachNotes) => update({ coachNotes })}
        />
      </Row>
    </Section>
  );
}

export default function ProfilePage() {
  const hydrated = useHydrated();
  const router = useRouter();
  const state = useStore();
  const { profile, session, units, bodyLog } = state;
  const [weight, setWeight] = useState<number | null>(null);
  const [weightDate, setWeightDate] = useState(() => localDayKey(new Date()));
  const [pendingImport, setPendingImport] = useState<Record<string, unknown> | null>(null);
  const [resetting, setResetting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  if (!hydrated)
    return (
      <main className="mx-auto max-w-2xl">
        <CardSkeleton />
      </main>
    );

  const exit = async () => {
    const account = session?.mode === "account";
    // Flush pending changes, then clear this device so the next account starts clean.
    if (account) await pushState();
    // This browser stops getting the old account's notifications.
    if (account) await disablePush().catch(() => undefined);
    await signOut();
    state.leaveSession({ wipe: account });
    router.push(SIGN_IN_PATH);
  };

  const persisted = () => backupSource(state);
  const stamp = localDayKey(new Date());

  const onFile = async (file: File) => {
    try {
      const data = JSON.parse(await file.text());
      if (!data || !Array.isArray(data.sessions) || !Array.isArray(data.sets)) throw new Error("bad");
      setPendingImport(data);
    } catch {
      toast("That file isn't a Trainova backup");
    }
  };

  const latest = [...bodyLog].sort((a, b) => b.date.localeCompare(a.date));
  const currentWeight = weight ?? Math.round(toDisplay(latest[0]?.weightKg ?? profile.weightKg ?? 75, units) * 10) / 10;
  const isTrainerOrAdmin = session?.role === "trainer" || session?.role === "admin";
  const completed = state.sessions.filter((s) => s.status === "completed").length;

  return (
    <main className="mx-auto max-w-2xl space-y-8 pb-12">
      <PageHeader title="Profile" subtitle="Your details, preferences and data." />

      <section className="hero-card rise flex items-center gap-4" aria-label="You">
        <span className="font-display grid h-14 w-14 shrink-0 place-items-center rounded-full bg-volt text-xl font-bold text-night" aria-hidden>
          {(profile.displayName?.trim()[0] ?? "T").toUpperCase()}
        </span>
        <div className="min-w-0">
          <p className="font-display truncate text-xl font-bold text-white">{profile.displayName?.trim() || "Athlete"}</p>
          <p className="text-sm text-white/60">
            {completed} workout{completed === 1 ? "" : "s"} logged
          </p>
        </div>
      </section>

      <Section title="About you">
        <Row label="Name">
          <input
            className="input"
            placeholder="Your name"
            aria-label="Name"
            maxLength={40}
            defaultValue={profile.displayName ?? ""}
            onBlur={(e) => {
              const v = e.target.value.trim() || null;
              if (v !== profile.displayName) {
                state.updateProfile({ displayName: v });
                toast("Saved");
              }
            }}
          />
        </Row>
        <Row label="Goal" hint="Shapes program recommendations and coaching.">
          <Choices label="Goal" options={GOALS} value={profile.goal} onChange={(goal) => state.updateProfile({ goal })} />
        </Row>
        <Row label="Experience">
          <Choices
            label="Experience"
            options={LEVELS}
            value={profile.experience}
            onChange={(experience) => state.updateProfile({ experience })}
          />
        </Row>
      </Section>

      <TrainingSetup />

      <Section title="Bodyweight" id="bodyweight">
        <Row label="Log your weight" hint="Used for bodyweight exercises and your progress chart.">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              type="date"
              aria-label="Date"
              className="input sm:w-44"
              value={weightDate}
              max={localDayKey(new Date())}
              onChange={(e) => setWeightDate(e.target.value)}
            />
            <div className="flex-1">
              <Stepper label="Bodyweight" value={currentWeight} step={0.1} min={20} max={units === "kg" ? 300 : 660} unit={units} decimals={1} onChange={setWeight} />
            </div>
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                state.addBodyweight(weightDate, fromDisplay(currentWeight, units));
                setWeight(null);
                toast("Weight logged");
              }}
            >
              Save
            </button>
          </div>
        </Row>
        {latest.length > 0 && (
          <ul className="divide-y divide-border">
            {latest.slice(0, 8).map((b) => (
              <li key={b.id} className="flex items-center gap-3 px-4 py-2.5 text-sm sm:px-5">
                <span className="flex-1 text-inkSoft">
                  {new Date(b.date + "T00:00:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" })}
                </span>
                <span className="font-semibold tabular-nums text-ink">{formatWeight(b.weightKg, units)}</span>
                <button
                  type="button"
                  aria-label={`Delete entry for ${b.date}`}
                  className="icon-btn hover:bg-danger/10 hover:text-danger"
                  onClick={() => state.removeBodyweight(b.id)}
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Preferences">
        <Row label="Weight unit" hint="Everything is stored precisely; switching only changes how weights are shown.">
          <Choices<Units>
            label="Weight unit"
            options={[
              { key: "kg", label: "Kilograms (kg)" },
              { key: "lb", label: "Pounds (lb)" },
            ]}
            value={units}
            onChange={(u) => state.setUnits(u)}
          />
        </Row>
        <Row label="Appearance">
          <ThemeToggle />
        </Row>
        <InstallRow />
      </Section>

      {session?.mode === "account" && (
        <Section title="Notifications" id="notifications">
          <NotificationSettings />
        </Section>
      )}

      <Section title="Your data">
        <Row
          label="Export"
          hint={`${completed} workout${completed === 1 ? "" : "s"} and ${state.sets.filter((x) => x.completed).length} sets. Your data is yours — take it anywhere.`}
        >
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-secondary px-4 py-2.5 text-sm"
              onClick={() =>
                download(`trainova-backup-${stamp}.json`, JSON.stringify(buildBackup(persisted(), SCHEMA_VERSION), null, 2), "application/json")
              }
            >
              <Download className="h-4 w-4" aria-hidden /> Full backup (JSON)
            </button>
            <button
              type="button"
              className="btn-secondary px-4 py-2.5 text-sm"
              onClick={() => download(`trainova-sets-${stamp}.csv`, buildSetsCsv(state), "text/csv")}
            >
              <FileSpreadsheet className="h-4 w-4" aria-hidden /> Workout log (CSV)
            </button>
          </div>
        </Row>
        <StorageRow />
        <Row label="Restore from backup" hint="Replaces the data on this device with a Trainova JSON backup.">
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onFile(f);
              e.target.value = "";
            }}
          />
          <button type="button" className="btn-ghost px-4 py-2.5 text-sm" onClick={() => fileRef.current?.click()}>
            <Upload className="h-4 w-4" aria-hidden /> Choose backup file
          </button>
        </Row>
        <Row label="Delete all data" hint="Removes every workout, plan and measurement. Export a backup first.">
          <button
            type="button"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-control border border-danger/40 px-4 py-2.5 text-sm font-semibold text-danger hover:bg-danger/10"
            onClick={() => setResetting(true)}
          >
            <Trash2 className="h-4 w-4" aria-hidden /> Delete all data
          </button>
        </Row>
      </Section>

      <Section title="Account">
        <div className="flex items-center gap-3 p-4 sm:p-5">
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
              {session?.mode === "account" ? session.email : "Guest"}
              {profile.role !== "user" && <span className="badge-accent capitalize">{profile.role}</span>}
            </p>
            <p className="text-xs text-muted">
              {session?.mode === "account"
                ? "Signed in — your data syncs across devices."
                : "Your data is stored on this device only. Export a backup to keep it safe."}
            </p>
          </div>
        </div>
        {isTrainerOrAdmin && (
          <Link href="/trainer" className="flex items-center gap-3 px-4 py-3.5 text-sm text-ink hover:bg-surface2/60 sm:px-5">
            <Users className="h-4 w-4 text-muted" aria-hidden />
            <span className="flex-1">Trainer · clients</span>
            <ChevronRight className="h-4 w-4 text-muted" aria-hidden />
          </Link>
        )}
        {session?.role === "admin" && (
          <Link href="/admin" className="flex items-center gap-3 px-4 py-3.5 text-sm text-ink hover:bg-surface2/60 sm:px-5">
            <Shield className="h-4 w-4 text-muted" aria-hidden />
            <span className="flex-1">Admin panel</span>
            <ChevronRight className="h-4 w-4 text-muted" aria-hidden />
          </Link>
        )}
        <button
          type="button"
          className="flex w-full items-center gap-3 px-4 py-3.5 text-left text-sm text-inkSoft hover:bg-surface2/60 hover:text-ink sm:px-5"
          onClick={exit}
        >
          <LogOut className="h-4 w-4" aria-hidden />
          {session?.mode === "account" ? "Sign out" : "Switch account / sign in"}
        </button>
      </Section>

      {session?.mode === "account" && <AccountPrivacy />}

      <p className="text-center text-xs text-muted">Trainova v{pkg.version}</p>

      <ConfirmDialog
        open={!!pendingImport}
        title="Restore this backup?"
        body={
          pendingImport
            ? `It contains ${(pendingImport.sessions as unknown[]).length} workouts. The data currently on this device will be replaced.`
            : undefined
        }
        confirmLabel="Restore"
        onConfirm={() => {
          const ok = pendingImport ? state.importBackup(pendingImport) : false;
          setPendingImport(null);
          toast(ok ? "Backup restored" : "Couldn't restore that backup");
        }}
        onCancel={() => setPendingImport(null)}
      />
      <ConfirmDialog
        open={resetting}
        title="Delete all your data?"
        body="Every workout, plan, record and measurement will be permanently removed. This can't be undone."
        confirmLabel="Delete everything"
        danger
        onConfirm={() => {
          state.resetUserData({ forget: true });
          setResetting(false);
          router.push("/");
        }}
        onCancel={() => setResetting(false)}
      />
    </main>
  );
}
