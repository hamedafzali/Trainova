import { afterEach, describe, expect, it, vi } from "vitest";
import { useRestTimer } from "./restTimer";
import { watchRestForPush } from "./push";

const ENDPOINT = "https://fcm.googleapis.com/fcm/send/abc";

function setVisibility(v: "hidden" | "visible") {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => v });
  document.dispatchEvent(new Event("visibilitychange"));
}

afterEach(() => {
  useRestTimer.getState().stop();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("rest timer hand-off to web push", () => {
  it("schedules a push when the app is hidden mid-rest and cancels it on return", () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    localStorage.setItem("trainova-push", JSON.stringify({ endpoint: ENDPOINT, rest: true, reminder: null }));
    watchRestForPush();

    useRestTimer.getState().start(90);
    setVisibility("hidden");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/push/rest");
    expect(init.method).toBe("POST");
    expect(init.keepalive).toBe(true);
    expect(JSON.parse(init.body as string)).toEqual({ endpoint: ENDPOINT, at: useRestTimer.getState().endsAt });

    setVisibility("visible");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect((fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1].method).toBe("DELETE");

    // Nothing scheduled, nothing to cancel.
    setVisibility("visible");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does nothing without a rest running or with rest alerts off", () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    watchRestForPush();
    localStorage.setItem("trainova-push", JSON.stringify({ endpoint: ENDPOINT, rest: true, reminder: null }));
    setVisibility("hidden"); // no rest
    setVisibility("visible");
    localStorage.setItem("trainova-push", JSON.stringify({ endpoint: ENDPOINT, rest: false, reminder: { days: [1], minute: 60 } }));
    useRestTimer.getState().start(90);
    setVisibility("hidden"); // alerts off
    setVisibility("visible");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
