/**
 * One calibration run: the generator's progress and log, the ready file
 * with the owner's Upload button (a confirm step, never automatic), the
 * printer setup steps with the zone table, the guide, and each zone's
 * result in a sheet.
 *
 * The page asks the relay every few seconds while the file is generated or
 * an upload runs, and every 30 s otherwise.
 *
 * @internal
 */
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import * as React from "react";
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { Markdown } from "../Markdown";
import { markTap } from "../perfMonitor";
import type { RootStackParamList } from "../RootNavigator";
import { colors } from "../colors";
import { useScreenBackground, useTextColors } from "../theme";
import {
  calibrationBusy,
  calibrationRunRoute,
  calibrationRunsRoute,
  type CalibrationRun,
  fetchCalibrationLog,
  fetchGuide,
  type Field,
  fieldsRoute,
  mixesRoute,
  type Outcome,
  type RatingValue,
  resinsRoute,
  saveZoneResult,
  uploadCalibration,
  type ZoneResult,
} from "./calibrationApi";
import { Choices, Input, rangeOf, stageOf } from "./CalibrationParts";
import { fetchUploads, type UploadJob } from "./relayApi";
import { LIVE_REFRESH_MS, loadCatalog, REFRESH_MS, useCatalog } from "./resinApi";
import { fmtShortDate } from "./resinFormat";
import { relayBaseOf } from "./sdcp";
import { Button, Card, CatalogProblem, Chip, Note, Row, usePalette } from "./ui";

type Props = NativeStackScreenProps<RootStackParamList, "ServerResinCalibrationRun">;

/** The base name of a library path. */
const baseName = (path: string): string => path.split("/").pop() ?? path;

/** The upload job of a run, polled while it runs. */
const useUploadJob = (relayBase: string, jobId: string | null): UploadJob | undefined => {
  const [job, setJob] = React.useState<UploadJob | undefined>(undefined);
  React.useEffect(() => {
    if (jobId === null) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = (): void => {
      fetchUploads(relayBase)
        .then((jobs) => {
          if (!alive) return;
          const found = jobs.find((each) => each.id === jobId);
          setJob(found);
          const settled = found === undefined || found.stage === "done" || found.stage === "failed" || found.stage === "cancelled";
          timer = setTimeout(tick, settled ? REFRESH_MS : 2000);
        })
        .catch((cause: unknown) => {
          console.error("[calibration] reading the uploads failed", cause);
          if (alive) timer = setTimeout(tick, REFRESH_MS);
        });
    };
    tick();
    return () => {
      alive = false;
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [relayBase, jobId]);
  return job;
};

/** How an upload job reads. */
const uploadLine = (job: UploadJob): string => {
  switch (job.stage) {
    case "done":
      return `On the printer as ${job.printerPath ?? job.name}`;
    case "failed":
      return `Upload failed: ${job.error ?? "no reason given"}`;
    case "cancelled":
      return "Upload cancelled";
    case "sending":
      return `Sending · ${job.size > 0 ? `${Math.round((job.sent / job.size) * 100)} %` : ""}${job.paced ? " · paced while the printer prints" : ""}`;
    default:
      return `Upload · ${job.stage}`;
  }
};

/** A field's value as text for its input. */
const textOf = (value: RatingValue | undefined): string => (value === undefined ? "" : String(value));

/** The sheet for one zone: Succeeded / Failed first, then the optional fields in their groups. */
const ResultSheet = (props: {
  readonly relayBase: string;
  readonly run: CalibrationRun;
  readonly zone: number | undefined;
  readonly fields: ReadonlyArray<Field>;
  readonly onClose: () => void;
  readonly onSaved: (run: CalibrationRun) => void;
}): React.ReactElement => {
  const text = useTextColors();
  const zone = props.run.zones.find((each) => each.zone === props.zone);
  const existing: ZoneResult | undefined = props.run.results.find((each) => each.zone === props.zone);
  const [outcome, setOutcome] = React.useState<Outcome | undefined>(undefined);
  const [values, setValues] = React.useState<Readonly<Record<string, string>>>({});
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | undefined>(undefined);
  // The sheet opens with what the zone has.
  React.useEffect(() => {
    setOutcome(existing?.outcome ?? undefined);
    setValues(Object.fromEntries(Object.entries(existing?.ratings ?? {}).map(([key, value]) => [key, textOf(value)])));
    setError(undefined);
  }, [props.zone, existing]);
  const groups = Array.from(new Set(props.fields.map((field) => field.group)));
  const save = (): void => {
    if (zone === undefined) return;
    // Only the filled fields go: a blank field is not saved.
    const ratings: Record<string, RatingValue> = {};
    props.fields.forEach((field) => {
      const raw = (values[field.key] ?? "").trim();
      if (raw === "") return;
      if (field.kind === "number") {
        const number = Number(raw.replace(",", "."));
        if (Number.isFinite(number)) ratings[field.key] = number;
      } else {
        ratings[field.key] = raw;
      }
    });
    setBusy(true);
    saveZoneResult(props.relayBase, props.run.id, zone.zone, { outcome: outcome ?? null, ratings })
      .then((run) => {
        props.onSaved(run);
        props.onClose();
      })
      .catch((cause: unknown) => {
        console.error("[calibration] saving the result failed", cause);
        setError(cause instanceof Error ? cause.message : String(cause));
      })
      .finally(() => setBusy(false));
  };
  return (
    <Modal visible={props.zone !== undefined} animationType="slide" presentationStyle="pageSheet" onRequestClose={props.onClose}>
      <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.sheet} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <Text style={[styles.sheetEyebrow, { color: text.tertiaryLabel }]}>ZONE {zone?.zone ?? ""}</Text>
        <Text style={[styles.sheetTitle, { color: text.label }]}>{zone?.label ?? ""}</Text>
        <Choices
          label="Outcome"
          options={[
            { value: "succeeded", label: "Succeeded", tone: "ok" },
            { value: "failed", label: "Failed", tone: "bad" },
          ]}
          value={outcome}
          onChange={setOutcome}
          clearable
        />
        {groups.map((group) => (
          <View key={group} style={styles.group}>
            <Text style={[styles.groupTitle, { color: text.secondaryLabel }]}>{group.toUpperCase()}</Text>
            {props.fields
              .filter((field) => field.group === group)
              .map((field) =>
                field.kind === "choice" ? (
                  <Choices
                    key={field.key}
                    label={field.label}
                    options={(field.options ?? []).map((option) => ({ value: option, label: option }))}
                    value={values[field.key] === "" ? undefined : values[field.key]}
                    onChange={(next) => setValues((current) => ({ ...current, [field.key]: next ?? "" }))}
                    clearable
                  />
                ) : (
                  <Input
                    key={field.key}
                    label={field.unit === undefined ? field.label : `${field.label} (${field.unit})`}
                    value={values[field.key] ?? ""}
                    onChange={(next) => setValues((current) => ({ ...current, [field.key]: next }))}
                    placeholder={field.hint}
                    keyboard={field.kind === "number" ? "decimal-pad" : "default"}
                    long={field.long === true}
                    autoCapitalize={field.kind === "number" ? "none" : "sentences"}
                  />
                ),
              )}
          </View>
        ))}
        <Text style={[styles.foot, { color: text.tertiaryLabel }]}>Every field is optional. Only the filled fields are saved.</Text>
        {error !== undefined ? <Note text={error} tone="bad" /> : null}
        <Button label="Save" kind="primary" busy={busy} onPress={save} style={styles.sheetAction} />
        <Button label="Cancel" onPress={props.onClose} />
      </ScrollView>
    </Modal>
  );
};

export const CalibrationRunScreen = (props: Props): React.ReactElement => {
  const { runId, serverAddress } = props.route.params;
  const relayBase = relayBaseOf(serverAddress);
  const background = useScreenBackground("grouped");
  const text = useTextColors();
  const palette = usePalette();
  const { width } = useWindowDimensions();
  const [live, setLive] = React.useState(true);
  const loaded = useCatalog(relayBase, calibrationRunRoute(runId), live ? LIVE_REFRESH_MS : REFRESH_MS);
  const run = loaded.value;
  React.useEffect(() => setLive(run === undefined || calibrationBusy(run)), [run]);
  const mixes = useCatalog(relayBase, mixesRoute);
  const resins = useCatalog(relayBase, resinsRoute);
  const fields = useCatalog(relayBase, fieldsRoute);
  const upload = useUploadJob(relayBase, run?.uploadJob ?? null);
  const [uploading, setUploading] = React.useState(false);
  const [uploadError, setUploadError] = React.useState<string | undefined>(undefined);
  const [zone, setZone] = React.useState<number | undefined>(undefined);
  const [guide, setGuide] = React.useState<string | undefined>(undefined);
  const [guideOpen, setGuideOpen] = React.useState(false);
  const [log, setLog] = React.useState<string | undefined>(undefined);
  const [logOpen, setLogOpen] = React.useState(false);

  React.useEffect(() => {
    if (!guideOpen || guide !== undefined) return;
    fetchGuide(relayBase)
      .then(setGuide)
      .catch((cause: unknown) => {
        console.error("[calibration] reading the guide failed", cause);
        setGuide(`The guide did not load: ${cause instanceof Error ? cause.message : String(cause)}`);
      });
  }, [guideOpen, guide, relayBase]);

  // The log follows the generator while it runs.
  const generating = run !== undefined && calibrationBusy(run);
  React.useEffect(() => {
    if (!logOpen) return;
    let alive = true;
    const tick = (): void => {
      fetchCalibrationLog(relayBase, runId)
        .then((next) => {
          if (alive) setLog(next);
        })
        .catch((cause: unknown) => {
          console.error("[calibration] reading the log failed", cause);
          if (alive) setLog(`The log did not load: ${cause instanceof Error ? cause.message : String(cause)}`);
        });
    };
    tick();
    const id = generating ? setInterval(tick, 2000) : undefined;
    return () => {
      alive = false;
      if (id !== undefined) clearInterval(id);
    };
  }, [logOpen, generating, relayBase, runId]);

  const mix = mixes.value?.mixes.find((each) => each.id === run?.mixId);
  const resinList = resins.value?.resins ?? [];
  const mixText = mix === undefined ? (run?.mixId ?? "") : mix.components.map((component) => {
    const resin = resinList.find((each) => each.id === component.resinId);
    return `${component.percent} % ${resin === undefined ? component.resinId : `${resin.brand} ${resin.name}`}`;
  }).join(" · ");

  const confirmUpload = (): void => {
    if (run === undefined || run.filePath === null) return;
    const name = baseName(run.filePath);
    Alert.alert("Upload to the printer?", `${name} goes to the printer's storage. Nothing starts printing. While a print runs, the relay paces the upload.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Upload",
        onPress: () => {
          markTap("upload calibration");
          setUploading(true);
          setUploadError(undefined);
          uploadCalibration(relayBase, run.id)
            .then(() => {
              loadCatalog(relayBase, calibrationRunRoute(run.id));
              loadCatalog(relayBase, calibrationRunsRoute);
            })
            .catch((cause: unknown) => {
              console.error("[calibration] starting the upload failed", cause);
              setUploadError(cause instanceof Error ? cause.message : String(cause));
            })
            .finally(() => setUploading(false));
        },
      },
    ]);
  };

  const onSaved = (): void => {
    loadCatalog(relayBase, calibrationRunRoute(runId));
    loadCatalog(relayBase, calibrationRunsRoute);
  };

  const stage = run === undefined ? undefined : stageOf(run);
  const guideWidth = Math.min(width, 700) - 32 - 32;

  return (
    <ScrollView style={[styles.root, { backgroundColor: background }]} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }}>
      <View style={styles.narrow}>
        {run === undefined || stage === undefined ? (
          <View style={styles.pad}>{loaded.error !== undefined ? <CatalogProblem error={loaded.error} unreachable={loaded.unreachable} /> : <Note text="Reading the run…" />}</View>
        ) : (
          <>
            <Card title="Calibration" right={<Chip tone={stage.tone} label={run.stage} />}>
              <Text style={[styles.title, { color: text.label }]}>
                {mix?.name ?? run.mixId}
                {run.suffix === "" ? "" : ` · ${run.suffix}`}
              </Text>
              <Text style={[styles.meta, { color: text.secondaryLabel }]}>{mixText}</Text>
              <Text style={[styles.meta, { color: text.secondaryLabel }]}>
                {rangeOf(run)} · {run.zones.length} zones · {fmtShortDate(run.created)}
              </Text>
              <View style={styles.stageRow}>
                {generating ? <ActivityIndicator color={palette.accent} /> : null}
                <Text style={[styles.stageText, { color: stage.tone === "bad" ? palette.bad : text.secondaryLabel }]}>{stage.label}</Text>
              </View>
              <Pressable onPress={() => setLogOpen((open) => !open)} accessibilityRole="button">
                <Text style={[styles.toggle, { color: palette.accentInk }]}>{logOpen ? "Hide the generator's log" : "Show the generator's log"}</Text>
              </Pressable>
              {logOpen ? (
                <View style={styles.log}>
                  <Text style={[styles.logText, { color: text.secondaryLabel }]} selectable>
                    {log === undefined ? "Reading…" : log === "" ? "(nothing yet)" : log}
                  </Text>
                </View>
              ) : null}
            </Card>

            {run.stage === "ready" && run.filePath !== null ? (
              <Card title="File">
                <Row label="Name" value={baseName(run.filePath)} />
                <Row label="In the library" value={run.filePath.replace(/^\/server\//, "")} />
                <Row label="SHA-256" value={run.sha256 === null ? "—" : run.sha256.slice(0, 16)} />
                <Row label="Header exposure" value={`${run.templateExposureSeconds.toFixed(2)} s (zone 1)`} last />
                {upload !== undefined ? <Note text={uploadLine(upload)} tone={upload.stage === "failed" ? "bad" : upload.stage === "done" ? "ok" : "uv"} /> : null}
                {uploadError !== undefined ? <Note text={uploadError} tone="bad" /> : null}
                <Button
                  label={run.uploadJob === null ? "Upload to printer" : "Upload again"}
                  icon="arrow.up.doc.fill"
                  kind="primary"
                  busy={uploading}
                  disabled={upload !== undefined && upload.stage !== "done" && upload.stage !== "failed" && upload.stage !== "cancelled"}
                  onPress={confirmUpload}
                  style={styles.upload}
                />
                <Text style={[styles.foot, { color: text.tertiaryLabel }]}>The upload asks you to confirm. It never starts a print.</Text>
              </Card>
            ) : null}

            <Card title="Zones" flush right={<Text style={[styles.count, { color: text.tertiaryLabel }]}>{run.stage === "ready" ? "Tap a zone to record its result" : ""}</Text>}>
              {run.zones.map((each, index) => {
                const result = run.results.find((candidate) => candidate.zone === each.zone);
                const rated = result === undefined ? 0 : Object.keys(result.ratings).length;
                const body = (
                  <>
                    <View style={[styles.zoneBadge, { backgroundColor: "rgba(127,127,127,0.14)" }]}>
                      <Text style={[styles.zoneNumber, { color: text.label }]}>Z{each.zone}</Text>
                    </View>
                    <View style={styles.rowText}>
                      <Text style={[styles.rowTitle, { color: text.label }]}>{each.exposureSeconds.toFixed(2)} s</Text>
                      <Text style={[styles.rowNote, { color: text.secondaryLabel }]} numberOfLines={1}>
                        {each.label}
                        {rated > 0 ? ` · ${rated} field${rated === 1 ? "" : "s"}` : ""}
                      </Text>
                    </View>
                    {result?.outcome === "succeeded" ? <Chip tone="ok" label="Succeeded" /> : result?.outcome === "failed" ? <Chip tone="bad" label="Failed" /> : rated > 0 ? <Chip tone="plain" label="Rated" /> : null}
                  </>
                );
                const line = index === run.zones.length - 1 ? null : styles.line;
                return run.stage === "ready" ? (
                  <Pressable key={each.zone} onPress={() => setZone(each.zone)} accessibilityRole="button" style={({ pressed }) => [styles.row, line, pressed && styles.pressed]}>
                    {body}
                  </Pressable>
                ) : (
                  <View key={each.zone} style={[styles.row, line]}>
                    {body}
                  </View>
                );
              })}
            </Card>

            <Card title="Printer setup">
              {[
                "Empty the vat.",
                `Fill it with ${mix?.name ?? "the chosen resin"}.`,
                "On the printer, open the exposure test.",
                `Choose ${run.zones.length} zones.`,
                `Set ${run.zones.map((each) => `Z${each.zone} to ${each.exposureSeconds.toFixed(2)} s`).join(", ")}.`,
                "Print the calibration file.",
              ].map((step, index) => (
                <View key={index} style={styles.stepRow}>
                  <Text style={[styles.stepNumber, { color: text.tertiaryLabel }]}>{index + 1}</Text>
                  <Text style={[styles.stepText, { color: text.label }]}>{step}</Text>
                </View>
              ))}
              <Text style={[styles.foot, { color: text.tertiaryLabel }]}>The printer numbers its zones row by row from its top left. Zone 1 gets the highest exposure. The file&apos;s header holds zone 1&apos;s exposure as its template; each zone&apos;s real exposure is the printer&apos;s setting.</Text>
            </Card>

            <Card title="How this calibration works">
              <Pressable onPress={() => setGuideOpen((open) => !open)} accessibilityRole="button">
                <Text style={[styles.toggle, { color: palette.accentInk }]}>{guideOpen ? "Hide the guide" : "Show the guide"}</Text>
              </Pressable>
              {guideOpen ? guide === undefined ? <ActivityIndicator style={styles.spinner} /> : <Markdown text={guide} width={guideWidth} /> : null}
            </Card>

            <ResultSheet relayBase={relayBase} run={run} zone={zone} fields={fields.value?.fields ?? []} onClose={() => setZone(undefined)} onSaved={onSaved} />
          </>
        )}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  narrow: { width: "100%", maxWidth: 700, alignSelf: "center" },
  pad: { paddingVertical: 24 },
  title: { fontSize: 20, fontWeight: "700", letterSpacing: -0.3 },
  meta: { fontSize: 13, marginTop: 4 },
  stageRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 12 },
  stageText: { fontSize: 14, flex: 1 },
  toggle: { fontSize: 13, fontWeight: "600", marginTop: 12 },
  log: { marginTop: 8, padding: 10, borderRadius: 10, backgroundColor: "rgba(127,127,127,0.1)" },
  logText: { fontSize: 12, fontFamily: "Menlo", lineHeight: 16 },
  count: { fontSize: 12 },
  upload: { marginTop: 14 },
  foot: { fontSize: 12, lineHeight: 17, marginTop: 10 },
  line: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "rgba(127,127,127,0.3)" },
  pressed: { backgroundColor: "rgba(127,127,127,0.12)" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, paddingHorizontal: 16, paddingVertical: 8 },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 16, fontWeight: "600", fontVariant: ["tabular-nums"] },
  rowNote: { fontSize: 13 },
  zoneBadge: { width: 40, height: 40, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  zoneNumber: { fontSize: 14, fontWeight: "700" },
  stepRow: { flexDirection: "row", gap: 12, paddingVertical: 6 },
  stepNumber: { width: 18, fontSize: 15, fontWeight: "700", fontVariant: ["tabular-nums"] },
  stepText: { flex: 1, fontSize: 15, lineHeight: 21 },
  spinner: { paddingVertical: 16 },
  sheet: { padding: 20, paddingBottom: 48 },
  sheetEyebrow: { fontSize: 11, fontWeight: "700", letterSpacing: 0.7 },
  sheetTitle: { fontSize: 22, fontWeight: "700", marginTop: 4, marginBottom: 16, letterSpacing: -0.3 },
  group: { marginTop: 8 },
  groupTitle: { fontSize: 12, fontWeight: "700", letterSpacing: 0.5, marginBottom: 8 },
  sheetAction: { marginTop: 8, marginBottom: 10 },
});
