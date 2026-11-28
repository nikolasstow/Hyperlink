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
  defaults: Schema.Struct({ startSeconds: Schema.Number, stepSeconds: Schema.Number, count: Schema.Number }),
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

/** `count` exposures from `start` down by `step`, rounded to 0.01 s: the same rule as the relay's. */
export const exposuresOf = (startSeconds: number, stepSeconds: number, count: number): ReadonlyArray<number> =>
  Array.from({ length: count }, (_, index) => Math.round((startSeconds - index * stepSeconds) * 100) / 100);

/** The text printed on a zone's piece: "Z1 2.40s SS" (the relay's rule). */
export const labelOf = (zone: number, exposureSeconds: number, suffix: string): string =>
  `Z${zone} ${exposureSeconds.toFixed(2)}s${suffix.trim() === "" ? "" : ` ${suffix.trim()}`}`;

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

/** Starts a run: the relay's generator makes the file. Resolves with the run in its `generating` stage. */
export const startCalibration = (relayBase: string, request: { readonly mixId: string; readonly exposures: ReadonlyArray<number>; readonly suffix: string }): Promise<CalibrationRun> =>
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
