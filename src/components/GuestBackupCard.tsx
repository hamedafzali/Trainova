"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Download, ShieldCheck, X } from "lucide-react";
import { isCloudEnabled } from "@/lib/auth";
import { backupSource, buildBackup, download } from "@/lib/backup";
import { useDurableStorage } from "@/lib/durableStorage";
import { useInstall } from "@/lib/install";
import { SIGN_IN_PATH } from "@/lib/paths";
import { useStore } from "@/lib/store";
import { SCHEMA_VERSION } from "@/domain/legacy";
import { localDayKey } from "@/domain/streak";

/** Workouts a guest logs before being asked to keep them safe. */
export const GUEST_NUDGE_AFTER = 3;
const DISMISS_KEY = "trainova-guest-nudge";
const SNOOZE_MS = 30 * 24 * 60 * 60 * 1000;

function snoozed(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY));
    return Number.isFinite(at) && Date.now() - at < SNOOZE_MS;
  } catch {
    return false;
  }
}

/**
 * Guests keep everything on this device only. After a few workouts this asks
 * them to create an account (their log carries over) or save a backup, and on
 * an iPhone browser tab it says plainly that Safari can clear the log. It also
 * asks the browser to keep the site's storage. "Not now" hides it for 30 days.
 */
export function GuestBackupCard({ completed }: { completed: number }) {
  const router = useRouter();
  const session = useStore((s) => s.session);
  const leaveSession = useStore((s) => s.leaveSession);
  const [install] = useInstall();
  const guest = session?.mode === "guest";
  const [kept] = useDurableStorage(guest && completed > 0);
  const [hidden, setHidden] = useState(true);
  useEffect(() => setHidden(snoozed()), []);

  if (!guest || completed < GUEST_NUDGE_AFTER || hidden) return null;
  const iosTab = install === "ios";
  const cloud = isCloudEnabled();

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* hide for this visit only */
    }
    setHidden(true);
  };

  const saveBackup = () => {
    const st = useStore.getState();
    download(
      `trainova-backup-${localDayKey(new Date())}.json`,
      JSON.stringify(buildBackup(backupSource(st), SCHEMA_VERSION), null, 2),
      "application/json",
    );
  };

  const createAccount = () => {
    // Leaving guest mode keeps the data; the account merges it in on sign-up.
    leaveSession();
    router.push(`${SIGN_IN_PATH}?mode=signup`);
  };

  return (
    <section className="card rise relative p-5" aria-labelledby="guest-backup-title">
      <button
        type="button"
        onClick={dismiss}
        className="absolute right-2 top-2 grid h-11 w-11 place-items-center rounded-full text-muted hover:text-ink"
        aria-label="Not now"
      >
        <X className="h-4 w-4" aria-hidden />
      </button>
      <p className="eyebrow mb-2 text-accent">
        <ShieldCheck className="h-3.5 w-3.5" aria-hidden /> Keep your log safe
      </p>
      <h2 id="guest-backup-title" className="mb-1.5 pr-8 text-[15px] font-semibold text-ink">
        {completed} workouts are saved on this phone only
      </h2>
      <p className="mb-4 text-sm text-inkSoft">
        {iosTab
          ? "Safari can delete them if you don't open Trainova for a few weeks. Create an account, or add Trainova to your Home Screen (Share, then Add to Home Screen)."
          : kept === "kept"
            ? "If you lose or reset this phone, they're gone. An account backs them up and brings them to your other devices."
            : "Your browser may clear them to free up space, and a lost phone loses them. An account backs them up."}
      </p>
      <div className="flex flex-wrap gap-2">
        {cloud && (
          <button type="button" className="btn-primary px-4 py-2.5 text-sm" onClick={createAccount}>
            Create free account
          </button>
        )}
        <button type="button" className="btn-secondary px-4 py-2.5 text-sm" onClick={saveBackup}>
          <Download className="h-4 w-4" aria-hidden /> Save a backup
        </button>
      </div>
    </section>
  );
}
