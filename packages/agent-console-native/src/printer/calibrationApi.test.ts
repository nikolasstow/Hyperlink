import { describe, expect, it, vi } from "vitest";

// Only the pure helpers are under test. The module's request path reaches the
// device (the Keychain through serverTokens, React Navigation through resinApi),
// so those two are stubbed before it loads.
vi.mock("../auth/serverTokens", () => ({
  authedFetch: () => Promise.reject(new Error("no network in this test")),
}));
vi.mock("./resinApi", () => ({
  CatalogError: class CatalogError extends Error {},
}));

const { exposuresProblem, labelOf } = await import("./calibrationApi");

describe("labelOf", () => {
  it("is the test id and the zone, as the relay prints it", () => {
    expect(labelOf("T01", 3)).toBe("T01 Z3");
  });
});

describe("exposuresProblem", () => {
  it("accepts a list that goes down from zone 1", () => {
    expect(exposuresProblem([2.25, 2.05, 1.9, 1.8, 1.7, 1.6, 1.5, 1.3])).toBeUndefined();
    expect(exposuresProblem([1.8])).toBeUndefined();
  });

  it("refuses an empty list", () => {
    expect(exposuresProblem([])).toBe("Give at least one zone an exposure");
  });

  it("refuses a value that is not above 0 s", () => {
    expect(exposuresProblem([2, 0])).toBe("Every exposure must be a number above 0 s");
    expect(exposuresProblem([2, Number.NaN])).toBe("Every exposure must be a number above 0 s");
  });

  it("refuses a zone that does not go lower than the one before", () => {
    expect(exposuresProblem([2, 2])).toBe("Zone 1 takes the highest exposure; every next zone must be lower");
    expect(exposuresProblem([1.5, 1.8])).toBe("Zone 1 takes the highest exposure; every next zone must be lower");
  });
});
