/**
 * The relay's resin calibration (saturn-uploader `Calibration.ts`): resins,
 * mixes, calibration runs, the result fields, and the guide.
 *
 * Reads go through the catalog store (resinApi.ts), so the pages preload
 * and refresh like the other Resin pages. Writes are plain requests here.
 * Every reply is decoded with `Schema`: it crosses the network. The shapes
 * match the relay's.
 *
 * @internal
 */
import { Option, Schema } from "effect";
import { authedFetch } from "../auth/serverTokens";
import { CatalogError, type CatalogRoute } from "./resinApi";

export const ResinType = Schema.Literals(["standard", "abs-like", "texture", "flexible", "other"]);
export type ResinType = typeof ResinType.Type;

/** How each resin type reads on screen. */
export const RESIN_TYPE_LABEL: Readonly<Record<ResinType, string>> = {
  standard: "Standard",
  "abs-like": "ABS-like",
  texture: "Texture",
  flexible: "Tenacious / flexible",
  other: "Other",
};

export const Resin = Schema.Struct({
  id: Schema.String,
  brand: Schema.String,
  name: Schema.String,
  type: ResinType,
  notes: Schema.String,
  created: Schema.Number,
});
export type Resin = typeof Resin.Type;

export const MixComponent = Schema.Struct({ resinId: Schema.String, percent: Schema.Number });
export type MixComponent = typeof MixComponent.Type;

export const Mix = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  notes: Schema.String,
  components: Schema.Array(MixComponent),
  created: Schema.Number,
});
export type Mix = typeof Mix.Type;

export const Zone = Schema.Struct({ zone: Schema.Number, exposureSeconds: Schema.Number, label: Schema.String });
export type Zone = typeof Zone.Type;

export const Outcome = Schema.Literals(["succeeded", "failed"]);
export type Outcome = typeof Outcome.Type;

export const RatingValue = Schema.Union([Schema.Number, Schema.String]);
export type RatingValue = typeof RatingValue.Type;

export const ZoneResult = Schema.Struct({
  zone: Schema.Number,
  outcome: Schema.NullOr(Outcome),
  ratings: Schema.Record(Schema.String, RatingValue),
  noted: Schema.Number,
});
export type ZoneResult = typeof ZoneResult.Type;

export const RunStage = Schema.Literals(["generating", "ready", "failed"]);
export type RunStage = typeof RunStage.Type;

export const CalibrationRun = Schema.Struct({
  id: Schema.String,
  mixId: Schema.String,
  suffix: Schema.String,
  templateExposureSeconds: Schema.Number,
  stage: RunStage,
  step: Schema.NullOr(Schema.String),
  error: Schema.NullOr(Schema.String),
  filePath: Schema.NullOr(Schema.String),
  sha256: Schema.NullOr(Schema.String),
  uploadJob: Schema.NullOr(Schema.String),
  created: Schema.Number,
  updated: Schema.Number,
  zones: Schema.Array(Zone),
  results: Schema.Array(ZoneResult),
});
export type CalibrationRun = typeof CalibrationRun.Type;

/** One result field, as the relay defines it. The app renders the list as given. */
export const Field = Schema.Struct({
  key: Schema.String,
  label: Schema.String,
  group: Schema.String,
  kind: Schema.Literals(["number", "text", "choice"]),
  unit: Schema.optional(Schema.String),
  hint: Schema.optional(Schema.String),
  options: Schema.optional(Schema.Array(Schema.String)),
  long: Schema.optional(Schema.Boolean),
});
export type Field = typeof Field.Type;

export const FieldsReply = Schema.Struct({
  fields: Schema.Array(Field),
  printer: Schema.String,
  zoneCount: Schema.Number,
  /** The exposures the form starts with, zone 1 first (the relay's T01 spacing). */
  defaultExposures: Schema.Array(Schema.Number),
  /** The id the next run gets: "T02". The labels preview with it. */
  nextRunId: Schema.String,
});
export type FieldsReply = typeof FieldsReply.Type;

export const ResinsReply = Schema.Struct({ resins: Schema.Array(Resin) });
export type ResinsReply = typeof ResinsReply.Type;
export const MixesReply = Schema.Struct({ mixes: Schema.Array(Mix) });
export type MixesReply = typeof MixesReply.Type;
export const RunsReply = Schema.Struct({ runs: Schema.Array(CalibrationRun) });
export type RunsReply = typeof RunsReply.Type;

export const resinsRoute: CatalogRoute<ResinsReply> = { path: "/api/resin/calibration/resins", schema: ResinsReply };
export const mixesRoute: CatalogRoute<MixesReply> = { path: "/api/resin/calibration/mixes", schema: MixesReply };
export const fieldsRoute: CatalogRoute<FieldsReply> = { path: "/api/resin/calibration/fields", schema: FieldsReply };
export const calibrationRunsRoute: CatalogRoute<RunsReply> = { path: "/api/resin/calibration/runs", schema: RunsReply };
export const calibrationRunRoute = (id: string): CatalogRoute<CalibrationRun> => ({ path: `/api/resin/calibration/runs/${encodeURIComponent(id)}`, schema: CalibrationRun });

/** The relay is still making the file: ask again soon. */
export const calibrationBusy = (run: CalibrationRun): boolean => run.stage === "generating";

/** The text printed on a zone's piece: "T01 Z3" (the relay's rule). The exposure lives in the run. */
export const labelOf = (runId: string, zone: number): string => `${runId} Z${zone}`;

/**
 * Why `exposures` cannot be a run's zones, or `undefined`. The printer's test
 * runs high to low, so zone 1 is the highest and each next zone is lower.
 * The same rule as the relay's: it refuses a list that does not go down.
 */
export const exposuresProblem = (exposures: ReadonlyArray<number>): string | undefined =>
  exposures.length === 0
    ? "Give at least one zone an exposure"
    : exposures.some((seconds) => !Number.isFinite(seconds) || seconds <= 0)
      ? "Every exposure must be a number above 0 s"
      : exposures.some((seconds, index) => index > 0 && !(seconds < (exposures[index - 1] ?? 0)))
        ? "Zone 1 takes the highest exposure; every next zone must be lower"
        : undefined;

/** A mix's components as "85 % Sunlu 14K Standard · 15 % Siraya Tech Tenacious". */
export const mixLine = (mix: Mix, resins: ReadonlyArray<Resin>): string =>
  mix.components
    .map((component) => {
      const resin = resins.find((each) => each.id === component.resinId);
      return `${component.percent} % ${resin === undefined ? component.resinId : `${resin.brand} ${resin.name}`}`;
    })
    .join(" · ");

const ErrorBody = Schema.Struct({ error: Schema.String });

const write = async <A>(relayBase: string, path: string, method: "POST" | "PUT", body: unknown, schema: Schema.Codec<A, unknown>): Promise<A> => {
  const response = await authedFetch(`${relayBase}${path}`, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await response.text();
  if (!response.ok && !(response.headers.get("content-type") ?? "").includes("json")) {
    throw new CatalogError(response.status === 404 ? "This relay has no calibration routes yet (HTTP 404). It needs a relay update." : `The relay answered HTTP ${response.status}`, false);
  }
  const reply = await Schema.decodeUnknownPromise(Schema.fromJsonString(Schema.Unknown))(text);
  if (!response.ok) {
    const error = Option.getOrUndefined(Schema.decodeUnknownOption(ErrorBody)(reply));
    throw new CatalogError(error?.error ?? `The relay answered HTTP ${response.status}`, false);
  }
  return Schema.decodeUnknownPromise(schema)(reply);
};

export const addResin = (relayBase: string, resin: { readonly brand: string; readonly name: string; readonly type: ResinType; readonly notes: string }): Promise<Resin> =>
  write(relayBase, "/api/resin/calibration/resins", "POST", resin, Resin);

export const addMix = (relayBase: string, mix: { readonly name: string; readonly notes: string; readonly components: ReadonlyArray<MixComponent> }): Promise<Mix> =>
  write(relayBase, "/api/resin/calibration/mixes", "POST", mix, Mix);

/** What a new run needs. `exposures` go zone 1 first, high to low. */
export interface NewCalibration {
  readonly mixId: string;
  readonly exposures: ReadonlyArray<number>;
  /** A note on the run; it is not printed. */
  readonly suffix?: string;
  /** A file that is already sliced: its `/server/…` library path. The run is `ready` at once; the generator does not run. */
  readonly filePath?: string;
}

/**
 * Adds a run under the next test id. Without `filePath` the relay's generator
 * makes the file and the run comes back `generating` (202). With `filePath`
 * the relay records the file and the run comes back `ready` (201).
 */
export const startCalibration = (relayBase: string, request: NewCalibration): Promise<CalibrationRun> =>
  write(relayBase, "/api/resin/calibration/runs", "POST", request, CalibrationRun);

const UploadStarted = Schema.Struct({ id: Schema.String });

/** The owner's upload of a ready file to the printer, through the relay's upload queue. Resolves with the upload job's id. */
export const uploadCalibration = (relayBase: string, runId: string): Promise<string> =>
  write(relayBase, `/api/resin/calibration/runs/${encodeURIComponent(runId)}/upload`, "POST", undefined, UploadStarted).then((job) => job.id);

/** Keeps a zone's result. Only the ratings given are kept: a blank field is not sent, so it is not saved. */
export const saveZoneResult = (relayBase: string, runId: string, zone: number, result: { readonly outcome: Outcome | null; readonly ratings: Readonly<Record<string, RatingValue>> }): Promise<CalibrationRun> =>
  write(relayBase, `/api/resin/calibration/runs/${encodeURIComponent(runId)}/zones/${zone}`, "PUT", result, CalibrationRun);

/** The guide, "How this calibration works", as Markdown. */
export const fetchGuide = async (relayBase: string): Promise<string> => {
  const response = await authedFetch(`${relayBase}/api/resin/calibration/guide`, { cache: "no-store" });
  if (!response.ok) throw new CatalogError(`The relay answered HTTP ${response.status}`, false);
  return response.text();
};

/** The generator's log for a run. */
export const fetchCalibrationLog = async (relayBase: string, runId: string): Promise<string> => {
  const response = await authedFetch(`${relayBase}/api/resin/calibration/runs/${encodeURIComponent(runId)}/log`, { cache: "no-store" });
  if (!response.ok) throw new CatalogError(`The relay answered HTTP ${response.status}`, false);
  return response.text();
};
