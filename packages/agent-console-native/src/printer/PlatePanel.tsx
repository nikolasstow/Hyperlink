/**
 * The plate panel at the top of the printer page: the print gate's state
 * (printGateApi.ts), large when the owner must act.
 *
 * | State | The panel |
 * |---|---|
 * | A print ended, the plate is not marked | Red: "Plate is not empty", the print, how long ago it ended, and the button "Plate is empty" |
 * | The last print failed or stopped | Red: the reason, "Clear the error on the printer display", and the button "Printer is ready" |
 * | A file is approved, the plate is not marked | Orange: "Ready to print — waiting for an empty plate", and the same button |
 * | A file is approved, the plate is empty | Green: "Ready to print", the file, and Withdraw |
 * | A print runs, or the plate is empty with nothing approved | One small line |
 * | The app cannot read the gate (a relay from before the gate answers 404) | Orange: why, with no button |
 *
 * Also `askAndPrint`: the owner's Print tap. The tap is the approval. When
 * the plate is not marked, it asks "Is the plate empty?" (or, after a
 * failed print, "Is the printer ready?") first. On a relay with no gate it
 * starts nothing and says so.
 *
 * @internal
 */
import * as React from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { showToast } from "../AppToast";
import { SystemIcon } from "../SystemIcon";
import { useTextColors, withAlpha } from "../theme";
import {
  agoOf,
  clockOf,
  GATE_NOT_DEPLOYED,
  gateProblemOf,
  lastPrintFailed,
  type GateView,
  type PlateKind,
} from "./printGate";
import {
  fetchGate,
  markPlate,
  printAsOwner,
  printGateRoute,
  withdrawApproval,
} from "./printGateApi";
import { LIVE_REFRESH_MS, useCatalog } from "./resinApi";
import { usePalette } from "./ui";

/** The message of a thrown value. */
const messageOf = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause));

/** What the panel says about the last print: "Hex domes P29 ended 7 h ago (23:14)". */
const endedLine = (view: GateView): string | undefined => {
  const last = view.lastPrint;
  if (last === undefined) return undefined;
  if (last.endedAt === undefined) return `${last.name} started at ${clockOf(last.startedAt)}.`;
  const how = last.outcome === "failed" ? "failed" : last.outcome === "stopped" ? "stopped" : "ended";
  return `${last.name} ${how} ${agoOf(last.endedAt, view.now)} (${clockOf(last.endedAt)}).`;
};

export const PlatePanel = (props: { readonly relayBase: string; readonly reachable: boolean }): React.ReactElement | null => {
  const text = useTextColors();
  const palette = usePalette();
  const gate = useCatalog(
    props.relayBase,
    props.reachable ? printGateRoute : undefined,
    LIVE_REFRESH_MS,
  );
  const [busy, setBusy] = React.useState(false);
  const view = gate.value;
  // No gate state: say why (for example, a relay from before the gate), not nothing.
  if (view === undefined) {
    if (gate.error === undefined) return null;
    return (
      <View style={[styles.panel, { backgroundColor: withAlpha(palette.warn, 0.14), borderColor: palette.warn }]}>
        <View style={styles.headRow}>
          <SystemIcon name="exclamationmark.triangle.fill" size={22} color={palette.warn} weight="bold" />
          <Text style={[styles.title, { color: palette.warn }]}>PRINT GATE NOT AVAILABLE</Text>
        </View>
        <Text style={[styles.body, { color: text.label }]}>{gateProblemOf(gate.error)}</Text>
      </View>
    );
  }

  const failed = lastPrintFailed(view);
  const mark = (kind: PlateKind): void => {
    setBusy(true);
    markPlate(props.relayBase, kind)
      .then(() => showToast({ message: kind === "printer-ready" ? "Marked: the printer is ready." : "Marked: the plate is empty." }))
      .catch((cause: unknown) => Alert.alert("Not marked", messageOf(cause)))
      .finally(() => setBusy(false));
  };
  const withdraw = (id: number, name: string): void => {
    Alert.alert(
      `Withdraw the approval of ${name}?`,
      "No agent can start it until you approve it again.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Withdraw",
          style: "destructive",
          onPress: () => {
            withdrawApproval(props.relayBase, id)
              .catch((cause: unknown) => Alert.alert("Not withdrawn", messageOf(cause)));
          },
        },
      ],
    );
  };

  // A print runs: one small line, and the next file when one waits.
  if (view.plate.state === "in-use") {
    const printing = view.printing;
    return (
      <Text style={[styles.quiet, { color: text.secondaryLabel }]}>
        {printing === undefined ? "Plate in use: a print runs." : `Plate in use: ${printing.name}, layer ${printing.layer.toLocaleString()} of ${printing.totalLayers.toLocaleString()}.`}
        {view.waiting === undefined ? "" : ` Next: ${view.waiting.name} (approved ${clockOf(view.waiting.at)}).`}
      </Text>
    );
  }

  // The plate is empty.
  if (view.plate.state === "empty") {
    const ready = view.ready;
    if (ready === undefined) {
      return (
        <Text style={[styles.quiet, { color: text.secondaryLabel }]}>
          Plate is empty{view.plate.markedAt === undefined ? "" : ` (since ${clockOf(view.plate.markedAt)})`}. No file is approved for print.
        </Text>
      );
    }
    return (
      <View style={[styles.panel, { backgroundColor: withAlpha(palette.ok, 0.14), borderColor: palette.ok }]}>
        <View style={styles.headRow}>
          <SystemIcon name="checkmark.circle.fill" size={22} color={palette.ok} weight="bold" />
          <Text style={[styles.title, { color: palette.ok }]}>READY TO PRINT</Text>
        </View>
        <Text style={[styles.body, { color: text.label }]}>
          {ready.name}, approved {clockOf(ready.at)} by {ready.by}.
        </Text>
        <Text style={[styles.body, { color: text.secondaryLabel }]}>
          Plate empty since {clockOf(view.plate.markedAt ?? view.now)}. An agent can start it now.
        </Text>
        <Pressable onPress={() => withdraw(ready.id, ready.name)} accessibilityRole="button" style={styles.link}>
          <Text style={[styles.linkText, { color: palette.bad }]}>Withdraw the approval</Text>
        </Pressable>
      </View>
    );
  }

  // The plate is not empty (or never marked): the owner must act.
  const waiting = view.waiting;
  const tone = waiting !== undefined && !failed ? palette.warn : palette.bad;
  const title = waiting !== undefined
    ? "READY TO PRINT — WAITING FOR AN EMPTY PLATE"
    : failed
      ? "LAST PRINT DID NOT FINISH"
      : view.lastPrint === undefined
        ? "PLATE IS NOT MARKED EMPTY"
        : "PLATE IS NOT EMPTY";
  const kind: PlateKind = failed ? "printer-ready" : "plate-empty";
  const ended = endedLine(view);
  return (
    <View style={[styles.panel, styles.loud, { backgroundColor: withAlpha(tone, 0.16), borderColor: tone }]}>
      <View style={styles.headRow}>
        <SystemIcon name="exclamationmark.triangle.fill" size={24} color={tone} weight="bold" />
        <Text style={[styles.title, styles.titleLoud, { color: tone }]}>{title}</Text>
      </View>
      {waiting !== undefined ? (
        <Text style={[styles.body, styles.bodyLoud, { color: text.label }]}>
          Approved: {waiting.name} ({clockOf(waiting.at)}).
        </Text>
      ) : null}
      {ended !== undefined ? (
        <Text style={[styles.body, styles.bodyLoud, { color: text.label }]}>{ended}</Text>
      ) : null}
      {failed && view.lastPrint?.reason !== undefined ? (
        <Text style={[styles.body, styles.bodyLoud, { color: text.label }]}>Reason: {view.lastPrint.reason}.</Text>
      ) : null}
      <Text style={[styles.body, { color: text.secondaryLabel }]}>
        {failed
          ? "Clear the error on the printer display, and remove anything on the plate. Then tap below."
          : view.lastPrint === undefined
            ? "No print starts until you mark the plate empty."
            : "Remove the print. Then tap below. No print starts before you do."}
      </Text>
      <Pressable
        disabled={busy}
        onPress={() => mark(kind)}
        accessibilityRole="button"
        accessibilityLabel={failed ? "Printer is ready" : "Plate is empty"}
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: tone, shadowColor: tone },
          (pressed || busy) && styles.pressed,
        ]}
      >
        <SystemIcon name="checkmark" size={20} color="#ffffff" weight="bold" />
        <Text style={styles.buttonText}>{busy ? "Marking…" : failed ? "Printer is ready" : "Plate is empty"}</Text>
      </Pressable>
    </View>
  );
};

/**
 * The owner's Print tap. The tap is the approval. When the plate is not
 * marked, it asks first, and a yes marks the plate (or the printer ready).
 * Resolves true when the print started; false when the owner cancelled.
 */
export const askAndPrint = async (relayBase: string, path: string, name: string): Promise<boolean> => {
  const view = await fetchGate(relayBase);
  const ask = (title: string, message: string, yes: string): Promise<boolean> =>
    new Promise((resolve) =>
      Alert.alert(
        title,
        message,
        [
          { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
          { text: yes, onPress: () => resolve(true) },
        ],
        { cancelable: true, onDismiss: () => resolve(false) },
      ),
    );
  // A relay from before the gate would start the print with no gate: refuse it here.
  if (view === undefined) throw new Error(GATE_NOT_DEPLOYED);
  if (view.plate.state === "empty") {
    const go = await ask(
      `Print ${name}?`,
      "The vat must have enough resin. The print starts from the first layer.",
      "Print",
    );
    if (!go) return false;
  } else if (view.plate.state === "in-use") {
    throw new Error("A print is running. Wait until it ends.");
  } else {
    const failed = lastPrintFailed(view);
    const ended = endedLine(view);
    const go = failed
      ? await ask(
        "Is the printer ready?",
        `${ended ?? "The last print did not finish."}${view.lastPrint?.reason === undefined ? "" : ` Reason: ${view.lastPrint.reason}.`} Clear the error on the printer display and remove anything on the plate. Then ${name} starts from the first layer.`,
        "Ready, print",
      )
      : await ask(
        "Is the plate empty?",
        `${ended ?? "The plate is not marked empty."} Remove the print first. Then ${name} starts from the first layer.`,
        "Empty, print",
      );
    if (!go) return false;
    await markPlate(relayBase, failed ? "printer-ready" : "plate-empty");
  }
  await printAsOwner(relayBase, path);
  return true;
};

const styles = StyleSheet.create({
  quiet: { fontSize: 13, textAlign: "center", marginTop: 6, marginBottom: 10, paddingHorizontal: 8 },
  panel: { borderWidth: 2, borderRadius: 18, padding: 16, marginTop: 6, marginBottom: 14, gap: 6 },
  loud: { borderWidth: 3, paddingVertical: 20 },
  headRow: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 4 },
  title: { flex: 1, fontSize: 16, fontWeight: "800", letterSpacing: 0.3 },
  titleLoud: { fontSize: 20 },
  body: { fontSize: 14, lineHeight: 19 },
  bodyLoud: { fontSize: 16, fontWeight: "600", lineHeight: 21 },
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    minHeight: 64,
    borderRadius: 16,
    marginTop: 12,
    shadowOpacity: 0.45,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  buttonText: { color: "#ffffff", fontSize: 20, fontWeight: "800" },
  pressed: { opacity: 0.7 },
  link: { alignSelf: "flex-start", paddingVertical: 6 },
  linkText: { fontSize: 14, fontWeight: "600" },
});
