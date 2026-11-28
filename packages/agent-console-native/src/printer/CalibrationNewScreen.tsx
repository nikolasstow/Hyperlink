/**
 * New calibration: a walk-through in three steps. Choose the resin or mix,
 * choose the zone exposures (start, step, count), give the label suffix,
 * then generate. The labels that will be printed show before the button.
 *
 * The relay starts its generator and the page opens the run, where its
 * progress shows.
 *
 * @internal
 */
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import * as React from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { markTap } from "../perfMonitor";
import type { RootStackParamList } from "../RootNavigator";
import { useScreenBackground, useTextColors } from "../theme";
import { calibrationRunsRoute, exposuresOf, fieldsRoute, labelOf, type Mix, mixLine, mixesRoute, resinsRoute, startCalibration } from "./calibrationApi";
import { Choices, Input } from "./CalibrationParts";
import { loadCatalog, useCatalog } from "./resinApi";
import { relayBaseOf } from "./sdcp";
import { Button, Card, Note, Row } from "./ui";

type Props = NativeStackScreenProps<RootStackParamList, "ServerResinCalibrationNew">;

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
  const defaults = fields.value?.defaults;
  const zoneCount = fields.value?.zoneCount ?? 8;
  const [mixId, setMixId] = React.useState<string | undefined>(undefined);
  const [start, setStart] = React.useState("2.40");
  const [step, setStep] = React.useState("0.15");
  const [count, setCount] = React.useState("8");
  const [suffix, setSuffix] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | undefined>(undefined);
  // The relay's defaults replace the first guess once they arrive, unless the owner typed already.
  const touched = React.useRef(false);
  React.useEffect(() => {
    if (defaults === undefined || touched.current) return;
    setStart(defaults.startSeconds.toFixed(2));
    setStep(defaults.stepSeconds.toFixed(2));
    setCount(String(defaults.count));
  }, [defaults]);
  const edit = (set: (next: string) => void) => (next: string): void => {
    touched.current = true;
    set(next);
  };

  const mixList: ReadonlyArray<Mix> = mixes.value?.mixes ?? [];
  const resinList = resins.value?.resins ?? [];
  const chosen = mixList.find((mix) => mix.id === mixId);
  const startN = Number(start);
  const stepN = Number(step);
  const countN = Math.round(Number(count));
  const countOk = Number.isInteger(countN) && countN >= 1 && countN <= zoneCount;
  const exposures = Number.isFinite(startN) && Number.isFinite(stepN) && countOk ? exposuresOf(startN, stepN, countN) : [];
  const exposuresOk = exposures.length > 0 && exposures.every((seconds) => seconds > 0);
  const ready = chosen !== undefined && exposuresOk && !busy;

  const generate = (): void => {
    if (chosen === undefined || !exposuresOk) return;
    markTap("generate calibration");
    setBusy(true);
    startCalibration(relayBase, { mixId: chosen.id, exposures, suffix: suffix.trim() })
      .then((run) => {
        loadCatalog(relayBase, calibrationRunsRoute);
        props.navigation.replace("ServerResinCalibrationRun", { serverName, serverAddress, runId: run.id });
      })
      .catch((cause: unknown) => {
        console.error("[calibration] starting the run failed", cause);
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
          <View style={styles.triple}>
            <View style={styles.third}>
              <Input label="Zone 1 (s)" value={start} onChange={edit(setStart)} keyboard="decimal-pad" />
            </View>
            <View style={styles.third}>
              <Input label="Step down (s)" value={step} onChange={edit(setStep)} keyboard="decimal-pad" />
            </View>
            <View style={styles.third}>
              <Input label="Zones" value={count} onChange={edit(setCount)} keyboard="number-pad" note={`1 to ${zoneCount}`} />
            </View>
          </View>
          {exposuresOk ? (
            <View style={styles.table}>
              {exposures.map((seconds, index) => (
                <Row key={index} label={`Zone ${index + 1}`} value={`${seconds.toFixed(2)} s`} last={index === exposures.length - 1} />
              ))}
            </View>
          ) : (
            <Note text="Every exposure must be above 0 s. Lower the step or the count." tone="bad" />
          )}
          <Text style={[styles.hint, { color: text.tertiaryLabel }]}>Zone 1 gets the highest exposure. The printer numbers its zones row by row from its top left. Each zone&apos;s exposure is set on the printer; the file holds zone 1&apos;s as its template.</Text>
        </Step>
        <Step n={3} title="Label suffix">
          <Input label="Suffix" value={suffix} onChange={setSuffix} placeholder="SS" autoCapitalize="characters" note="Printed after the exposure on each piece. Short: a few letters." />
          {exposuresOk ? (
            <View style={styles.labels}>
              {exposures.map((seconds, index) => (
                <View key={index} style={styles.labelChip}>
                  <Text style={[styles.labelText, { color: text.label }]}>{labelOf(index + 1, seconds, suffix)}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </Step>
        {error !== undefined ? <Note text={error} tone="bad" /> : null}
        <Button label={busy ? "Starting…" : "Generate the file"} icon="wand.and.stars" kind="primary" busy={busy} disabled={!ready} onPress={generate} style={styles.generate} />
        <Text style={[styles.foot, { color: text.tertiaryLabel }]}>The relay&apos;s generator writes the file. Your phone gets a note when it is ready. Nothing goes to the printer until you press Upload on the run.</Text>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  narrow: { width: "100%", maxWidth: 700, alignSelf: "center" },
  hint: { fontSize: 13, lineHeight: 18, marginTop: 4 },
  triple: { flexDirection: "row", gap: 10 },
  third: { flex: 1 },
  table: { marginTop: 4 },
  labels: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  labelChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: "rgba(127,127,127,0.14)" },
  labelText: { fontSize: 14, fontWeight: "600", fontVariant: ["tabular-nums"] },
  generate: { marginTop: 8 },
  foot: { fontSize: 12, lineHeight: 17, textAlign: "center", marginTop: 14, paddingHorizontal: 12 },
});
