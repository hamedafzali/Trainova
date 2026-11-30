// Account-only privacy controls on the native Profile, matching the web's: AI data-sharing consent, analytics
// opt-out, coach access, and signing out on every device.
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Alert, Switch, View } from "react-native";
import { router } from "expo-router";
import { LogOut } from "lucide-react-native";
import { apiFetch, fetchMeCached, signOut, type Me } from "@/lib/auth";
import { setAnalyticsOptOut } from "@/lib/analytics";
import { pushState } from "@/lib/sync";
import { useStore } from "@/lib/store";
import { toast } from "@/lib/toast";
import { Button, ListCard, ListRow, Txt } from "~/ui/kit";
import { usePalette } from "~/ui/theme";

type CoachLink = { trainerId: string; trainerEmail: string; status: "pending" | "active"; invitedAt: string };

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Txt v="eyebrow" style={{ paddingHorizontal: 4 }}>
        {title}
      </Txt>
      <ListCard>{children}</ListCard>
    </View>
  );
}

function ToggleRow({ label, hint, value, disabled, onChange, last }: { label: string; hint: string; value: boolean; disabled: boolean; onChange: (v: boolean) => void; last?: boolean }) {
  const p = usePalette();
  return (
    <View style={[{ flexDirection: "row", alignItems: "flex-start", gap: 12, padding: 16 }, !last && { borderBottomWidth: 1, borderBottomColor: p.border }]}>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt v="label">{label}</Txt>
        <Txt v="meta">{hint}</Txt>
      </View>
      <Switch
        accessibilityLabel={label}
        value={value}
        disabled={disabled}
        onValueChange={onChange}
        trackColor={{ true: p.accentFill, false: p.well }}
        ios_backgroundColor={p.well}
      />
    </View>
  );
}

export function AccountPrivacy() {
  const p = usePalette();
  const leaveSession = useStore((s) => s.leaveSession);
  const [me, setMe] = useState<Me | null>(null);
  const [links, setLinks] = useState<CoachLink[]>([]);
  const [busy, setBusy] = useState(false);

  const fetchAll = useCallback(
    () =>
      Promise.all([
        fetchMeCached(true),
        apiFetch("/api/account/coaches")
          .then(async (r) => (r.ok ? (((await r.json()) as { links?: CoachLink[] }).links ?? []) : null))
          .catch(() => null), // offline
      ]),
    [],
  );

  const load = useCallback(async () => {
    const [nextMe, nextLinks] = await fetchAll();
    setMe(nextMe);
    if (nextLinks) setLinks(nextLinks);
  }, [fetchAll]);

  useEffect(() => {
    let cancelled = false;
    fetchAll()
      .then(([nextMe, nextLinks]) => {
        if (cancelled) return;
        setMe(nextMe);
        if (nextLinks) setLinks(nextLinks);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [fetchAll]);

  const savePrivacy = async (patch: { aiConsent?: boolean; analyticsOptOut?: boolean }) => {
    setBusy(true);
    try {
      const r = await apiFetch("/api/account/privacy", { method: "POST", body: JSON.stringify(patch) });
      if (!r.ok) throw new Error();
      if (patch.analyticsOptOut !== undefined) setAnalyticsOptOut(patch.analyticsOptOut);
      setMe(await fetchMeCached(true));
      toast("Saved");
    } catch {
      toast("Couldn't save. Check your connection and try again.", { variant: "error" });
    } finally {
      setBusy(false);
    }
  };

  const answer = async (trainerId: string, action: "accept" | "decline" | "revoke") => {
    try {
      const r = await apiFetch("/api/account/coaches", { method: "POST", body: JSON.stringify({ trainerId, action }) });
      if (!r.ok) throw new Error();
      toast(action === "accept" ? "Coach added" : action === "decline" ? "Invitation declined" : "Coach access removed");
      void load();
    } catch {
      toast("Couldn't update. Try again.", { variant: "error" });
    }
  };

  const confirmRevoke = (l: CoachLink) =>
    Alert.alert("Remove coach access?", `${l.trainerEmail} will no longer see your workouts or assign plans.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Remove access", style: "destructive", onPress: () => void answer(l.trainerId, "revoke") },
    ]);

  const confirmEverywhere = () =>
    Alert.alert("Sign out everywhere?", "Every device signed in to this account, including this phone, will need to sign in again.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sign out everywhere",
        style: "destructive",
        onPress: async () => {
          await pushState(); // keep anything not yet synced
          await signOut({ everywhere: true });
          leaveSession({ wipe: true });
          router.replace("/welcome");
        },
      },
    ]);

  return (
    <>
      <Section title="Privacy">
        <ToggleRow
          label="AI coaching data sharing"
          value={Boolean(me?.aiConsent)}
          disabled={!me || busy}
          onChange={(v) => void savePrivacy({ aiConsent: v })}
          hint="When on, the AI coach receives your training history, profile (goal, experience, optional body stats) and any notes or limitations you entered. Data goes to our AI provider only when you use an AI feature; our server doesn't store your prompts or the coach's replies. AI features stop working while it's off."
        />
        <ToggleRow
          label="Product analytics"
          value={me ? !me.analyticsOptOut : true}
          disabled={!me || busy}
          onChange={(v) => void savePrivacy({ analyticsOptOut: !v })}
          hint="Usage events linked to your account (e.g. 'workout finished', never workout contents) that help improve Trainova. Turning this off also deletes events already collected."
          last
        />
      </Section>

      <Section title="Coaches">
        {links.length === 0 ? (
          <View style={{ padding: 16 }}>
            <Txt v="meta">No coaches. If a trainer invites you, the invitation appears here. They can&apos;t see your training until you accept.</Txt>
          </View>
        ) : (
          links.map((l, i) => (
            <View
              key={l.trainerId}
              style={[{ padding: 16, gap: 10 }, i < links.length - 1 && { borderBottomWidth: 1, borderBottomColor: p.border }]}
            >
              <View style={{ gap: 2 }}>
                <Txt v="label" lines={1}>
                  {l.trainerEmail}
                </Txt>
                <Txt v="meta">
                  {l.status === "pending" ? "Wants to coach you. Accepting lets them see your workouts and assign plans." : "Can see your workouts and assign plans."}
                </Txt>
              </View>
              {l.status === "pending" ? (
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Button small variant="ghost" label="Decline" onPress={() => void answer(l.trainerId, "decline")} />
                  <Button small label="Accept" onPress={() => void answer(l.trainerId, "accept")} />
                </View>
              ) : (
                <View style={{ flexDirection: "row" }}>
                  <Button small variant="ghost" label="Remove access" onPress={() => confirmRevoke(l)} />
                </View>
              )}
            </View>
          ))
        )}
      </Section>

      <Section title="Sessions">
        <ListRow icon={LogOut} title="Sign out on all devices" onPress={confirmEverywhere} last />
      </Section>
    </>
  );
}
