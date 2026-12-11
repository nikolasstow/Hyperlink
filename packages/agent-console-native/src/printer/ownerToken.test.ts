/**
 * The owner token against a fake relay: a relay from before the print gate,
 * the first Print tap after the relay update, and a relay that forgot the
 * phone. The refusal texts are the relay's own (saturn-uploader
 * `src/PrintGate.ts`).
 */
import { Effect, Option } from "effect";
import { beforeEach, describe, expect, it, vi } from "vitest";

const kept = new Map<string, string>();

vi.mock("../auth/secretStoreNative", () => ({
  keychain: {
    available: true,
    get: (key: string) => Effect.succeed(Option.fromNullishOr(kept.get(key))),
    set: (key: string, value: string) => Effect.sync(() => void kept.set(key, value)),
    remove: (key: string) => Effect.sync(() => void kept.delete(key)),
  },
}));

vi.mock("../deviceName", () => ({
  deviceInfo: () => ({ name: "Owner's iPhone" }),
}));

const { OWNER_HEADER, withOwnerToken } = await import("./ownerToken");
const { GATE_NOT_DEPLOYED } = await import("./printGate");

const RELAY = "http://mini:5197";

/** A fake relay. `gate: false` is a relay from before the print gate. */
const fakeRelay = (gate: boolean) => {
  const enrolled = new Set<string>();
  const calls: Array<string> = [];
  const json = (status: number, body: unknown): Response =>
    new Response(
      JSON.stringify(body),
      { status, headers: { "content-type": "application/json" } },
    );
  const fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input));
    calls.push(`${init?.method ?? "GET"} ${url.pathname}`);
    if (!gate) return new Response(null, { status: 404 });
    if (url.pathname === "/api/print-gate/owner-devices") {
      const body = JSON.parse(String(init?.body)) as { name: string; token: string };
      if (enrolled.size > 0) return json(403, { error: "A phone is already enrolled. Only an enrolled phone can enroll another one." });
      enrolled.add(body.token);
      return json(200, { name: body.name });
    }
    const token = new Headers(init?.headers).get(OWNER_HEADER) ?? "";
    if (!enrolled.has(token)) return json(403, { error: "The owner token is not known to the relay. Enroll this phone again in the Resin app." });
    return json(200, { marked: true });
  };
  return { enrolled, calls, fetch };
};

const markPlate = (headers: Record<string, string>): Promise<Response> =>
  fetch(
    `${RELAY}/api/print-gate/plate`,
    { method: "POST", headers, body: JSON.stringify({ kind: "plate-empty" }) },
  );

describe("ownerToken", () => {
  beforeEach(() => {
    kept.clear();
    vi.unstubAllGlobals();
  });

  it("says the gate is not deployed on a relay from before the gate, and keeps no token", async () => {
    const relay = fakeRelay(false);
    vi.stubGlobal("fetch", relay.fetch);
    await expect(withOwnerToken(RELAY, markPlate)).rejects.toThrow(GATE_NOT_DEPLOYED);
    expect(relay.calls).toEqual(["POST /api/print-gate/owner-devices"]);
    expect(kept.size).toBe(0);
  });

  it("enrolls the phone on the first tap after the relay update, then sends as the owner", async () => {
    const relay = fakeRelay(true);
    vi.stubGlobal("fetch", relay.fetch);
    const response = await withOwnerToken(RELAY, markPlate);
    expect(response.status).toBe(200);
    expect(relay.calls).toEqual(["POST /api/print-gate/owner-devices", "POST /api/print-gate/plate"]);
    const [token] = [...kept.values()];
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect([...relay.enrolled]).toEqual([token]);

    // The next tap uses the kept token and enrolls nothing.
    relay.calls.length = 0;
    expect((await withOwnerToken(RELAY, markPlate)).status).toBe(200);
    expect(relay.calls).toEqual(["POST /api/print-gate/plate"]);
  });

  it("enrolls again once when the relay does not know the kept token", async () => {
    const relay = fakeRelay(true);
    vi.stubGlobal("fetch", relay.fetch);
    await withOwnerToken(RELAY, markPlate);
    relay.enrolled.clear();
    relay.calls.length = 0;
    expect((await withOwnerToken(RELAY, markPlate)).status).toBe(200);
    expect(relay.calls).toEqual([
      "POST /api/print-gate/plate",
      "POST /api/print-gate/owner-devices",
      "POST /api/print-gate/plate",
    ]);
  });
});
