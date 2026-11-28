/**
 * Resin calibration: the calibration runs (newest first), a button to start
 * a new one, and the resins and mixes. A resin or a mix is added in a sheet.
 *
 * Everything comes from the relay (calibrationApi.ts). The page asks again
 * every few seconds while a run generates, so its progress shows here too.
 *
 * @internal
 */
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import * as React from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { markTap, useOpenTiming } from "../perfMonitor";
import type { RootStackParamList } from "../RootNavigator";
import { colors } from "../colors";
import { useScreenBackground, useTextColors } from "../theme";
import {
  addMix,
  addResin,
  calibrationBusy,
  calibrationRunsRoute,
  type Mix,
  type MixComponent,
  mixLine,
  mixesRoute,
  type Resin,
  RESIN_TYPE_LABEL,
  type ResinType,
  resinsRoute,
} from "./calibrationApi";
import { Choices, Input, rangeOf, stageOf } from "./CalibrationParts";
import { fmtShortDate } from "./resinFormat";
import { LIVE_REFRESH_MS, loadCatalog, REFRESH_MS, useCatalog } from "./resinApi";
import { relayBaseOf } from "./sdcp";
import { Button, Card, CatalogProblem, Chip, Note } from "./ui";

type Props = NativeStackScreenProps<RootStackParamList, "ServerResinCalibration">;

const RESIN_TYPES: ReadonlyArray<{ readonly value: ResinType; readonly label: string }> = (["standard", "abs-like", "texture", "flexible", "other"] as const).map((value) => ({ value, label: RESIN_TYPE_LABEL[value] }));

/** The sheet that adds a resin. */
const NewResinSheet = (props: { readonly relayBase: string; readonly open: boolean; readonly onClose: () => void }): React.ReactElement => {
  const text = useTextColors();
  const [brand, setBrand] = React.useState("");
  const [name, setName] = React.useState("");
  const [type, setType] = React.useState<ResinType | undefined>("standard");
  const [notes, setNotes] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | undefined>(undefined);
  const save = (): void => {
    if (type === undefined) return;
    setBusy(true);
    addResin(props.relayBase, { brand: brand.trim(), name: name.trim(), type, notes: notes.trim() })
      .then(() => {
        loadCatalog(props.relayBase, resinsRoute);
        setBrand("");
        setName("");
        setNotes("");
        setError(undefined);
        props.onClose();
      })
      .catch((cause: unknown) => {
        console.error("[calibration] adding the resin failed", cause);
        setError(cause instanceof Error ? cause.message : String(cause));
      })
      .finally(() => setBusy(false));
  };
  return (
    <Modal visible={props.open} animationType="slide" presentationStyle="pageSheet" onRequestClose={props.onClose}>
      <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.sheet} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <Text style={[styles.sheetTitle, { color: text.label }]}>New resin</Text>
        <Input label="Brand" value={brand} onChange={setBrand} placeholder="Sunlu" autoCapitalize="words" />
        <Input label="Name" value={name} onChange={setName} placeholder="14K Standard" autoCapitalize="words" />
        <Choices label="Type" options={RESIN_TYPES} value={type} onChange={setType} />
        <Input label="Notes" value={notes} onChange={setNotes} placeholder="What it is for" long />
        {error !== undefined ? <Note text={error} tone="bad" /> : null}
        <Button label="Add resin" kind="primary" busy={busy} disabled={brand.trim() === "" || name.trim() === "" || type === undefined} onPress={save} style={styles.sheetAction} />
        <Button label="Cancel" onPress={props.onClose} />
      </ScrollView>
    </Modal>
  );
};

/** One line of the mix form: a resin and its percent. */
interface Part {
  readonly resinId: string | undefined;
  readonly percent: string;
}

const partsTotal = (parts: ReadonlyArray<Part>): number => parts.reduce((sum, part) => sum + (Number(part.percent) || 0), 0);

/** The sheet that makes a mix: components with percentages that add to 100. */
const NewMixSheet = (props: { readonly relayBase: string; readonly resins: ReadonlyArray<Resin>; readonly open: boolean; readonly onClose: () => void }): React.ReactElement => {
  const text = useTextColors();
  const [name, setName] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [parts, setParts] = React.useState<ReadonlyArray<Part>>([
    { resinId: undefined, percent: "85" },
    { resinId: undefined, percent: "15" },
  ]);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | undefined>(undefined);
  const total = partsTotal(parts);
  const components: ReadonlyArray<MixComponent> = parts.flatMap((part) => (part.resinId === undefined || !(Number(part.percent) > 0) ? [] : [{ resinId: part.resinId, percent: Number(part.percent) }]));
  const complete = components.length === parts.length && Math.abs(total - 100) < 0.01 && name.trim() !== "";
  const setPart = (index: number, change: Partial<Part>): void => setParts((current) => current.map((part, at) => (at === index ? { ...part, ...change } : part)));
  const save = (): void => {
    setBusy(true);
    addMix(props.relayBase, { name: name.trim(), notes: notes.trim(), components })
      .then(() => {
        loadCatalog(props.relayBase, mixesRoute);
        setName("");
        setNotes("");
        setError(undefined);
        props.onClose();
      })
      .catch((cause: unknown) => {
        console.error("[calibration] adding the mix failed", cause);
        setError(cause instanceof Error ? cause.message : String(cause));
      })
      .finally(() => setBusy(false));
  };
  const resinOptions = props.resins.map((resin) => ({ value: resin.id, label: `${resin.brand} ${resin.name}` }));
  return (
    <Modal visible={props.open} animationType="slide" presentationStyle="pageSheet" onRequestClose={props.onClose}>
      <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.sheet} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <Text style={[styles.sheetTitle, { color: text.label }]}>New mix</Text>
        <Input label="Name" value={name} onChange={setName} placeholder="Standard + 15 % Tenacious" autoCapitalize="sentences" />
        {parts.map((part, index) => (
          <View key={index} style={styles.part}>
            <Text style={[styles.partTitle, { color: text.secondaryLabel }]}>Component {index + 1}</Text>
            <Choices options={resinOptions} value={part.resinId} onChange={(resinId) => setPart(index, { resinId })} />
            <Input label="Percent" value={part.percent} onChange={(percent) => setPart(index, { percent })} keyboard="decimal-pad" />
            {parts.length > 1 ? (
              <Pressable onPress={() => setParts((current) => current.filter((_, at) => at !== index))} accessibilityRole="button">
                <Text style={[styles.remove, { color: text.tertiaryLabel }]}>Remove this component</Text>
              </Pressable>
            ) : null}
          </View>
        ))}
        <Button label="Add a component" onPress={() => setParts((current) => [...current, { resinId: undefined, percent: "" }])} />
        <Text style={[styles.total, { color: Math.abs(total - 100) < 0.01 ? text.secondaryLabel : "#FF453A" }]}>Total {total} % {Math.abs(total - 100) < 0.01 ? "" : "— must be 100 %"}</Text>
        <Input label="Notes" value={notes} onChange={setNotes} placeholder="Why this mix" long />
        {error !== undefined ? <Note text={error} tone="bad" /> : null}
        <Button label="Add mix" kind="primary" busy={busy} disabled={!complete} onPress={save} style={styles.sheetAction} />
        <Button label="Cancel" onPress={props.onClose} />
      </ScrollView>
    </Modal>
  );
};

export const CalibrationScreen = (props: Props): React.ReactElement => {
  useOpenTiming("ServerResinCalibration");
  const { serverName, serverAddress } = props.route.params;
  const relayBase = relayBaseOf(serverAddress);
  const background = useScreenBackground("grouped");
  const text = useTextColors();
  const resins = useCatalog(relayBase, resinsRoute);
  const mixes = useCatalog(relayBase, mixesRoute);
  // The list refreshes fast while a run generates.
  const [live, setLive] = React.useState(false);
  const runs = useCatalog(relayBase, calibrationRunsRoute, live ? LIVE_REFRESH_MS : REFRESH_MS);
  React.useEffect(() => setLive(runs.value?.runs.some(calibrationBusy) === true), [runs.value]);
  const [sheet, setSheet] = React.useState<"resin" | "mix" | undefined>(undefined);
  const list = runs.value?.runs;
  const problem = runs.error ?? resins.error ?? mixes.error;
  const resinList: ReadonlyArray<Resin> = resins.value?.resins ?? [];
  const mixList: ReadonlyArray<Mix> = mixes.value?.mixes ?? [];
  const mixName = (id: string): string => mixList.find((mix) => mix.id === id)?.name ?? id;
  return (
    <ScrollView style={[styles.root, { backgroundColor: background }]} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }}>
      <View style={styles.narrow}>
        <Button
          label="New calibration"
          icon="plus.circle.fill"
          kind="primary"
          onPress={() => {
            markTap("new calibration");
            props.navigation.navigate("ServerResinCalibrationNew", { serverName, serverAddress });
          }}
          style={styles.newButton}
        />
        <Card title="Calibration runs" flush>
          {problem !== undefined && list === undefined ? (
            <View style={styles.pad}>
              <CatalogProblem error={problem} unreachable={false} />
            </View>
          ) : list === undefined ? (
            <View style={styles.pad}>
              <Note text="Reading the runs…" />
            </View>
          ) : list.length === 0 ? (
            <View style={styles.pad}>
              <Note text="No calibration yet. Start one with the button above." />
            </View>
          ) : (
            list.map((run, index) => {
              const stage = stageOf(run);
              const rated = run.results.filter((result) => result.outcome !== null || Object.keys(result.ratings).length > 0).length;
              return (
                <Pressable
                  key={run.id}
                  onPress={() => {
                    markTap(`calibration ${run.id}`);
                    props.navigation.navigate("ServerResinCalibrationRun", { serverName, serverAddress, runId: run.id });
                  }}
                  style={({ pressed }) => [styles.row, index === list.length - 1 ? null : styles.line, pressed && styles.pressed]}
                >
                  <View style={styles.rowText}>
                    <Text style={[styles.rowTitle, { color: text.label }]} numberOfLines={1}>
                      {mixName(run.mixId)}
                      {run.suffix === "" ? "" : ` · ${run.suffix}`}
                    </Text>
                    <Text style={[styles.rowNote, { color: text.secondaryLabel }]} numberOfLines={1}>
                      {rangeOf(run)} · {fmtShortDate(run.created)}
                    </Text>
                    <Text style={[styles.rowNote, { color: text.tertiaryLabel }]} numberOfLines={1}>
                      {stage.label}
                      {rated > 0 ? ` · ${rated} of ${run.zones.length} zones rated` : ""}
                    </Text>
                  </View>
                  <Chip tone={stage.tone} label={run.stage} />
                </Pressable>
              );
            })
          )}
        </Card>
        <Card title="Mixes" flush right={<Pressable onPress={() => setSheet("mix")} accessibilityRole="button" disabled={resinList.length === 0}><Text style={[styles.add, { color: text.secondaryLabel }]}>Add</Text></Pressable>}>
          {mixes.error !== undefined && mixes.value === undefined ? (
            <View style={styles.pad}>
              <Note text={mixes.error} tone="bad" />
            </View>
          ) : mixList.length === 0 ? (
            <View style={styles.pad}>
              <Note text={mixes.value === undefined ? "Reading the mixes…" : "No mix yet. A pure resin is a mix of one component at 100 %."} />
            </View>
          ) : (
            mixList.map((mix, index) => (
              <View key={mix.id} style={[styles.row, index === mixList.length - 1 ? null : styles.line]}>
                <View style={styles.rowText}>
                  <Text style={[styles.rowTitle, { color: text.label }]} numberOfLines={1}>
                    {mix.name}
                  </Text>
                  <Text style={[styles.rowNote, { color: text.secondaryLabel }]} numberOfLines={2}>
                    {mixLine(mix, resinList)}
                  </Text>
                  {mix.notes !== "" ? (
                    <Text style={[styles.rowNote, { color: text.tertiaryLabel }]} numberOfLines={1}>
                      {mix.notes}
                    </Text>
                  ) : null}
                </View>
              </View>
            ))
          )}
        </Card>
        <Card title="Resins" flush right={<Pressable onPress={() => setSheet("resin")} accessibilityRole="button"><Text style={[styles.add, { color: text.secondaryLabel }]}>Add</Text></Pressable>}>
          {resins.error !== undefined && resins.value === undefined ? (
            <View style={styles.pad}>
              <Note text={resins.error} tone="bad" />
            </View>
          ) : resinList.length === 0 ? (
            <View style={styles.pad}>
              <Note text={resins.value === undefined ? "Reading the resins…" : "No resin yet."} />
            </View>
          ) : (
            resinList.map((resin, index) => (
              <View key={resin.id} style={[styles.row, index === resinList.length - 1 ? null : styles.line]}>
                <View style={styles.rowText}>
                  <Text style={[styles.rowTitle, { color: text.label }]} numberOfLines={1}>
                    {resin.brand} {resin.name}
                  </Text>
                  <Text style={[styles.rowNote, { color: text.secondaryLabel }]} numberOfLines={1}>
                    {RESIN_TYPE_LABEL[resin.type]}
                    {resin.notes === "" ? "" : ` · ${resin.notes}`}
                  </Text>
                </View>
              </View>
            ))
          )}
        </Card>
      </View>
      <NewResinSheet relayBase={relayBase} open={sheet === "resin"} onClose={() => setSheet(undefined)} />
      <NewMixSheet relayBase={relayBase} resins={resinList} open={sheet === "mix"} onClose={() => setSheet(undefined)} />
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  narrow: { width: "100%", maxWidth: 700, alignSelf: "center" },
  newButton: { marginTop: 8, marginBottom: 6 },
  pad: { paddingHorizontal: 16, paddingVertical: 12 },
  line: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "rgba(127,127,127,0.3)" },
  pressed: { backgroundColor: "rgba(127,127,127,0.12)" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64, paddingHorizontal: 16, paddingVertical: 10 },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 16, fontWeight: "600" },
  rowNote: { fontSize: 13 },
  add: { fontSize: 13, fontWeight: "600" },
  sheet: { padding: 20, paddingBottom: 48 },
  sheetTitle: { fontSize: 22, fontWeight: "700", marginBottom: 16, letterSpacing: -0.3 },
  sheetAction: { marginTop: 8, marginBottom: 10 },
  part: { padding: 12, borderRadius: 12, backgroundColor: "rgba(127,127,127,0.1)", marginBottom: 10 },
  partTitle: { fontSize: 12, fontWeight: "700", letterSpacing: 0.5, marginBottom: 8, textTransform: "uppercase" },
  remove: { fontSize: 13, marginTop: 2 },
  total: { fontSize: 14, fontWeight: "600", marginVertical: 12 },
});
