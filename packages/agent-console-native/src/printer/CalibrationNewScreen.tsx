/**
 * New calibration: a walk-through in four steps. Choose the resin or mix,
 * give each zone its exposure (zone 1 the highest, each next zone lower),
 * add a note, then choose the file: the relay's generator makes it, or the
 * run records a file that is already sliced. The labels that will be printed
 * ("T02 Z1" …) show before the button.
 *
 * The page opens the run. A generated file shows its progress there; a
 * recorded file is ready at once.
 *
 * @internal
 */
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import * as React from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { markTap } from "../perfMonitor";
import type { RootStackParamList } from "../RootNavigator";
import { useScreenBackground, useTextColors } from "../theme";
import { calibrationRunsRoute, exposuresProblem, fieldsRoute, labelOf, type Mix, mixLine, mixesRoute, resinsRoute, startCalibration } from "./calibrationApi";
import { Choices, Input } from "./CalibrationParts";
import { libraryRoute, loadCatalog, useCatalog } from "./resinApi";
import { relayBaseOf } from "./sdcp";
import { Button, Card, Note } from "./ui";

type Props = NativeStackScreenProps<RootStackParamList, "ServerResinCalibrationNew">;

/** Where the run's file comes from. */
type FileSource = "generate" | "record";

/** The exposures the form starts with until the relay's arrive: the relay's T01 spacing. */
const FIRST_GUESS: ReadonlyArray<number> = [2.25, 2.05, 1.9, 1.8, 1.7, 1.6, 1.5, 1.3];

/** The id the labels preview with until the relay's arrives. */
const FIRST_RUN_ID = "T??";

const asText = (exposures: ReadonlyArray<number>): ReadonlyArray<string> => exposures.map((seconds) => seconds.toFixed(2));

/** One step of the walk-through: a card with its number and title. */
const Step = (props: { readonly n: number; readonly title: string; readonly children: React.ReactNode }): React.ReactElement => <Card title={`Step ${props.n} · ${props.title}`}>{props.children}</Card>;

export const CalibrationNewScreen = (props: Props): React.ReactElement => {
  const { serverName, serverAddress } = props.route.params;
  const relayBase = relayBaseOf(serverAddress);
  const background = useScreenBackground("grouped");
  const text = useTextColors();
  const resins = useCatalog(relayBase, resinsRoute);
  const mixes = useCatalog(relayBase, mixesRoute);
  const fields = useCatalog(relayBase, fieldsRoute);
  const library = useCatalog(relayBase, libraryRoute);
  const defaultExposures = fields.value?.defaultExposures;
  const runId = fields.value?.nextRunId ?? FIRST_RUN_ID;
  const [mixId, setMixId] = React.useState<string | undefined>(undefined);
  const [exposureText, setExposureText] = React.useState<ReadonlyArray<string>>(asText(FIRST_GUESS));
  const [suffix, setSuffix] = React.useState("");
  const [source, setSource] = React.useState<FileSource>("generate");
  const [filePath, setFilePath] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | undefined>(undefined);
  // The relay's defaults replace the first guess once they arrive, unless the owner typed already.
  const touched = React.useRef(false);
  React.useEffect(() => {
    if (defaultExposures === undefined || touched.current) return;
    setExposureText(asText(defaultExposures));
  }, [defaultExposures]);
  const editExposure = (index: number) => (next: string): void => {
    touched.current = true;
    setExposureText((current) => current.map((each, at) => (at === index ? next : each)));
  };

  const mixList: ReadonlyArray<Mix> = mixes.value?.mixes ?? [];
  const resinList = resins.value?.resins ?? [];
  const chosen = mixList.find((mix) => mix.id === mixId);
  const exposures = exposureText.map((each) => Number(each));
  const exposuresNote = exposuresProblem(exposures);
  const exposuresOk = exposuresNote === undefined;
  // Sliced files in the library that the relay can record (it takes their `/server/…` path).
  const recordable = (library.value?.files ?? [])
    .filter((file) => file.browserPath !== null && file.size > 0 && file.name.toLowerCase().endsWith(".goo"))
    .sort((a, b) => b.modified - a.modified);
  const filePathOk = source === "generate" || filePath.trim() !== "";
  const ready = chosen !== undefined && exposuresOk && filePathOk && !busy;

  const create = (): void => {
    if (chosen === undefined || !exposuresOk || !filePathOk) return;
    markTap(source === "generate" ? "generate calibration" : "record calibration");
    setBusy(true);
    const note = suffix.trim();
    startCalibration(relayBase, {
      mixId: chosen.id,
      exposures,
      ...(note === "" ? {} : { suffix: note }),
      ...(source === "record" ? { filePath: filePath.trim() } : {}),
    })
      .then((run) => {
        loadCatalog(relayBase, calibrationRunsRoute);
        props.navigation.replace("ServerResinCalibrationRun", { serverName, serverAddress, runId: run.id });
      })
      .catch((cause: unknown) => {
        console.error("[calibration] adding the run failed", cause);
        setError(cause instanceof Error ? cause.message : String(cause));
      })
      .finally(() => setBusy(false));
  };

  return (
    <ScrollView style={[styles.root, { backgroundColor: background }]} contentInsetAdjustmentBehavior="automatic" automaticallyAdjustKeyboardInsets keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }}>
      <View style={styles.narrow}>
        <Step n={1} title="Resin or mix">
          {mixes.error !== undefined && mixes.value === undefined ? (
            <Note text={mixes.error} tone="bad" />
          ) : mixList.length === 0 ? (
            <Note text={mixes.value === undefined ? "Reading the mixes…" : "No mix yet. Add one on the Calibration page: a pure resin is one component at 100 %."} />
          ) : (
            <>
              <Choices options={mixList.map((mix) => ({ value: mix.id, label: mix.name }))} value={mixId} onChange={setMixId} />
              {chosen !== undefined ? <Text style={[styles.hint, { color: text.secondaryLabel }]}>{mixLine(chosen, resinList)}</Text> : null}
            </>
          )}
        </Step>
        <Step n={2} title="Zone exposures">
          <View style={styles.grid}>
            {exposureText.map((value, index) => (
              <View key={index} style={styles.cell}>
                <Input label={`Zone ${index + 1} (s)`} value={value} onChange={editExposure(index)} keyboard="decimal-pad" />
              </View>
            ))}
          </View>
          {exposuresOk ? null : <Note text={exposuresNote} tone="bad" />}
          <Text style={[styles.hint, { color: text.tertiaryLabel }]}>The printer runs its test from high to low: zone 1 gets the highest exposure, and each next zone gets a lower one. The printer numbers its zones row by row from its top left. Each zone&apos;s exposure is set on the printer; the file holds zone 1&apos;s as its template.</Text>
        </Step>
        <Step n={3} title="Note">
          <Input label="Note (optional)" value={suffix} onChange={setSuffix} placeholder="What this test tries" note="Kept with the run. It is not printed. Short: 12 characters at most." />
          {exposuresOk ? (
            <View style={styles.labels}>
              {exposures.map((_, index) => (
                <View key={index} style={styles.labelChip}>
                  <Text style={[styles.labelText, { color: text.label }]}>{labelOf(runId, index + 1)}</Text>
                </View>
              ))}
            </View>
          ) : null}
          <Text style={[styles.hint, { color: text.tertiaryLabel }]}>Each piece is printed with its label: the test id and its zone.</Text>
        </Step>
        <Step n={4} title="File">
          <Choices<FileSource>
            options={[
              { value: "generate", label: "Generate it" },
              { value: "record", label: "Record an existing file" },
            ]}
            value={source}
            onChange={(next) => setSource(next ?? "generate")}
          />
          {source === "record" ? (
            <>
              {recordable.length > 0 ? (
                <Choices
                  label="Sliced file in the library"
                  options={recordable.map((file) => ({ value: file.browserPath ?? file.path, label: file.name }))}
                  value={recordable.some((file) => (file.browserPath ?? file.path) === filePath) ? filePath : undefined}
                  onChange={(next) => setFilePath(next ?? "")}
                  clearable
                />
              ) : (
                <Note text={library.value === undefined ? "Reading the library…" : "The library has no sliced file."} />
              )}
              <Input label="Or its path" value={filePath} onChange={setFilePath} placeholder="/server/Library/goo/Calibration.goo" autoCapitalize="none" note="A /server/… library path, or the relay's local path to the file. The relay hashes the file and the run is ready at once." />
            </>
          ) : (
            <Text style={[styles.hint, { color: text.tertiaryLabel }]}>The relay&apos;s generator writes the file. Your phone gets a note when it is ready.</Text>
          )}
        </Step>
        {error !== undefined ? <Note text={error} tone="bad" /> : null}
        <Button
          label={busy ? "Adding…" : source === "generate" ? "Generate the file" : "Record the run"}
          icon={source === "generate" ? "wand.and.stars" : "doc.badge.plus"}
          kind="primary"
          busy={busy}
          disabled={!ready}
          onPress={create}
          style={styles.create}
        />
        <Text style={[styles.foot, { color: text.tertiaryLabel }]}>Nothing goes to the printer until you press Upload on the run.</Text>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  narrow: { width: "100%", maxWidth: 700, alignSelf: "center" },
  hint: { fontSize: 13, lineHeight: 18, marginTop: 4 },
  grid: { flexDirection: "row", flexWrap: "wrap", columnGap: 10 },
  cell: { flexBasis: "22%", flexGrow: 1 },
  labels: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  labelChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: "rgba(127,127,127,0.14)" },
  labelText: { fontSize: 14, fontWeight: "600", fontVariant: ["tabular-nums"] },
  create: { marginTop: 8 },
  foot: { fontSize: 12, lineHeight: 17, textAlign: "center", marginTop: 14, paddingHorizontal: 12 },
});
