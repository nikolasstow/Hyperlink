/**
 * The print gate's state as the relay sends it (`GET /api/print-gate`), and
 * the pure helpers the plate panel uses. No native module: the tests load
 * it in Node. The routes are in printGateApi.ts.
 *
 * @internal
 */
import { Schema } from "effect";

/** The plate: a print runs on it, it is not empty, it is empty, or no print and no mark are known. */
export const PlateState = Schema.Literals([
  "in-use",
  "not-empty",
  "empty",
  "unknown",
]);
export type PlateState = typeof PlateState.Type;

/** What the owner said about the plate: it is empty, or (after a failed print) the printer is ready. */
export const PlateKind = Schema.Literals([
  "plate-empty",
  "printer-ready",
]);
export type PlateKind = typeof PlateKind.Type;

export const GateApproval = Schema.Struct({
  id: Schema.Number,
  sha256: Schema.String,
  name: Schema.String,
  path: Schema.String,
  at: Schema.Number,
  by: Schema.String,
  source: Schema.String,
  withdrawnAt: Schema.NullOr(Schema.Number),
  valid: Schema.optional(Schema.Boolean),
});
export type GateApproval = typeof GateApproval.Type;

export const GateLastPrint = Schema.Struct({
  name: Schema.String,
  startedAt: Schema.Number,
  endedAt: Schema.optional(Schema.Number),
  outcome: Schema.optional(Schema.String),
  reason: Schema.optional(Schema.String),
});
export type GateLastPrint = typeof GateLastPrint.Type;

export const GateView = Schema.Struct({
  now: Schema.Number,
  plate: Schema.Struct({
    state: PlateState,
    markedAt: Schema.optional(Schema.Number),
    markedBy: Schema.optional(Schema.String),
    kind: Schema.optional(PlateKind),
  }),
  printing: Schema.optional(
    Schema.Struct({
      name: Schema.String,
      layer: Schema.Number,
      totalLayers: Schema.Number,
    }),
  ),
  lastPrint: Schema.optional(GateLastPrint),
  approvals: Schema.Array(GateApproval),
  ready: Schema.optional(GateApproval),
  waiting: Schema.optional(GateApproval),
  owners: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      enrolledAt: Schema.Number,
    }),
  ),
  historyRead: Schema.Boolean,
});
export type GateView = typeof GateView.Type;

/** True when the most recent print did not complete: the printer may show an error that the owner clears at its display. */
export const lastPrintFailed = (view: GateView): boolean =>
  view.lastPrint?.endedAt !== undefined && (view.lastPrint.outcome === "failed" || view.lastPrint.outcome === "stopped");

/** A time of day, as "23:14". */
export const clockOf = (at: number): string =>
  new Date(at).toLocaleTimeString(
    undefined,
    { hour: "2-digit", minute: "2-digit" },
  );

/** What the app says when the relay has no print gate (a relay from before the gate). */
export const GATE_NOT_DEPLOYED =
  "The print gate is not on the relay yet. The app starts no print until the relay update.";

/**
 * What the plate panel says when it cannot read the gate. A relay without the
 * gate answers 404 with no JSON, and the catalog store says "(HTTP 404)"
 * (resinApi.ts `readCatalog`).
 */
export const gateProblemOf = (error: string): string =>
  error.includes("(HTTP 404)")
    ? GATE_NOT_DEPLOYED
    : `The app cannot read the print gate: ${error}`;

/** How long ago `at` was, as "12 min ago" or "7 h ago". */
export const agoOf = (at: number, now: number): string => {
  const minutes = Math.max(0, Math.round((now - at) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours} h ago` : `${Math.round(hours / 24)} d ago`;
};
