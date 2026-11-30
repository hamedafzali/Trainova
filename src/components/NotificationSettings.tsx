"use client";

import { useEffect, useState } from "react";
import { Toggle } from "@/components/Toggle";
import { disablePush, enablePush, pushSupport, updatePush, usePushPrefs, type PushPrefs, type PushSupport, type ReminderPrefs } from "@/lib/push";
import { toast } from "@/lib/toast";

const WEEKDAYS = [
  { day: 1, label: "M", name: "Monday" },
  { day: 2, label: "T", name: "Tuesday" },
  { day: 3, label: "W", name: "Wednesday" },
  { day: 4, label: "T", name: "Thursday" },
  { day: 5, label: "F", name: "Friday" },
  { day: 6, label: "S", name: "Saturday" },
  { day: 0, label: "S", name: "Sunday" },
];

const DEFAULT_REMINDER: ReminderPrefs = { days: [1, 3, 5], minute: 18 * 60 };

const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const fromTime = (v: string) => {
  const [h, m] = v.split(":").map(Number);
  return Number.isInteger(h) && Number.isInteger(m) ? h * 60 + m : null;
};

const NOTES: Record<Exclude<PushSupport, "ready">, string> = {
  "install-first": "On iPhone and iPad, add Trainova to your Home Screen first (Share, then Add to Home Screen), then turn notifications on here.",
  blocked: "Notifications are blocked for Trainova. Allow them in your browser or system settings, then come back.",
  unsupported: "This browser can't show notifications from Trainova.",
};

/** Profile → Notifications: rest-timer alerts and workout reminders on this browser (accounts only). */
export function NotificationSettings() {
  const [support, setSupport] = useState<PushSupport>("unsupported");
  const [prefs, setPrefs] = usePushPrefs();
  const [busy, setBusy] = useState(false);
  useEffect(() => setSupport(pushSupport()), []);

  const save = async (next: Omit<PushPrefs, "endpoint">) => {
    setBusy(true);
    try {
      if (!next.rest && !next.reminder) {
        await disablePush();
        setPrefs(null);
      } else {
        setPrefs(prefs ? await updatePush({ ...next, endpoint: prefs.endpoint }) : await enablePush(next));
      }
    } catch (e) {
      toast((e as Error).message);
      setSupport(pushSupport());
    } finally {
      setBusy(false);
    }
  };

  if (support !== "ready")
    return (
      <div className="p-4 sm:p-5">
        <h3 className="text-sm font-semibold text-ink">Notifications</h3>
        <p className="text-xs text-muted">{NOTES[support]}</p>
      </div>
    );

  const rest = prefs?.rest ?? false;
  const reminder = prefs?.reminder ?? null;
  const setReminder = (r: ReminderPrefs | null) => void save({ rest, reminder: r && r.days.length ? r : null });

  return (
    <>
      <Toggle
        label="Rest timer alerts"
        hint="A notification when your rest is over, if Trainova is in the background or the screen is off."
        checked={rest}
        disabled={busy}
        onChange={(v) => void save({ rest: v, reminder })}
      />
      <Toggle
        label="Workout reminders"
        hint="A nudge on the days you choose. Skipped if you've already trained that day."
        checked={!!reminder}
        disabled={busy}
        onChange={(v) => setReminder(v ? DEFAULT_REMINDER : null)}
      />
      {reminder && (
        <div className="space-y-3 p-4 sm:p-5">
          <div role="group" aria-label="Reminder days" className="grid max-w-[22rem] grid-cols-7 gap-1.5">
            {WEEKDAYS.map((w) => {
              const on = reminder.days.includes(w.day);
              return (
                <button
                  key={w.day}
                  type="button"
                  aria-pressed={on}
                  aria-label={w.name}
                  disabled={busy}
                  onClick={() => setReminder({ ...reminder, days: on ? reminder.days.filter((d) => d !== w.day) : [...reminder.days, w.day] })}
                  className={`grid aspect-square min-h-11 place-items-center rounded-full border text-sm font-semibold transition-colors disabled:opacity-50 ${
                    on ? "border-accentFill bg-accentFill text-onAccent" : "border-border bg-surface2 text-inkSoft hover:text-ink"
                  }`}
                >
                  {w.label}
                </button>
              );
            })}
          </div>
          <label className="flex items-center gap-3 text-sm text-inkSoft">
            Time
            <input
              type="time"
              className="input w-36"
              defaultValue={toTime(reminder.minute)}
              disabled={busy}
              onBlur={(e) => {
                const m = fromTime(e.target.value);
                if (m !== null && m !== reminder.minute) setReminder({ ...reminder, minute: m });
              }}
            />
          </label>
        </div>
      )}
    </>
  );
}
