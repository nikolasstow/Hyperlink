/**
 * Form pieces for the calibration pages: a labelled text field, a choice
 * row, and a run's stage as a chip. Plain controls: the polish comes later
 * in the native app.
 *
 * @internal
 */
import * as React from "react";
import { Pressable, StyleSheet, Text, TextInput, View, type KeyboardTypeOptions } from "react-native";
import { useTextColors, withAlpha } from "../theme";
import type { CalibrationRun } from "./calibrationApi";
import { type Tone, usePalette } from "./ui";

/** A label above a text field. `note` sits under it. */
export const Input = (props: {
  readonly label: string;
  readonly value: string;
  readonly onChange: (next: string) => void;
  readonly placeholder?: string;
  readonly note?: string;
  readonly keyboard?: KeyboardTypeOptions;
  readonly long?: boolean;
  readonly autoCapitalize?: "none" | "sentences" | "words" | "characters";
}): React.ReactElement => {
  const text = useTextColors();
  const palette = usePalette();
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: text.secondaryLabel }]}>{props.label}</Text>
      <TextInput
        value={props.value}
        onChangeText={props.onChange}
        placeholder={props.placeholder}
        placeholderTextColor={text.tertiaryLabel}
        keyboardType={props.keyboard}
        autoCapitalize={props.autoCapitalize ?? "sentences"}
        autoCorrect={false}
        multiline={props.long === true}
        style={[styles.input, props.long === true ? styles.inputLong : null, { color: text.label, borderColor: withAlpha(palette.accent, 0.4) }]}
      />
      {props.note !== undefined ? <Text style={[styles.note, { color: text.tertiaryLabel }]}>{props.note}</Text> : null}
    </View>
  );
};

/** A row of choices; one or none is chosen. A tap on the chosen one clears it when `clearable`. */
export const Choices = <A extends string>(props: {
  readonly label?: string;
  readonly options: ReadonlyArray<{ readonly value: A; readonly label: string; readonly tone?: Tone }>;
  readonly value: A | undefined;
  readonly onChange: (next: A | undefined) => void;
  readonly clearable?: boolean;
}): React.ReactElement => {
  const text = useTextColors();
  const palette = usePalette();
  return (
    <View style={styles.field}>
      {props.label !== undefined ? <Text style={[styles.label, { color: text.secondaryLabel }]}>{props.label}</Text> : null}
      <View style={styles.choices}>
        {props.options.map((option) => {
          const chosen = option.value === props.value;
          const color = option.tone === undefined || option.tone === "plain" || option.tone === "uv" ? palette.accent : palette[option.tone];
          return (
            <Pressable
              key={option.value}
              onPress={() => props.onChange(chosen && props.clearable === true ? undefined : option.value)}
              accessibilityRole="button"
              accessibilityState={{ selected: chosen }}
              style={[styles.choice, { backgroundColor: chosen ? withAlpha(color, 0.22) : "rgba(127,127,127,0.12)", borderColor: chosen ? color : "transparent" }]}
            >
              <Text style={[styles.choiceText, { color: chosen ? text.label : text.secondaryLabel }]}>{option.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
};

/** How a run's stage reads, and its tone. */
export const stageOf = (run: CalibrationRun): { readonly label: string; readonly tone: Tone } => {
  switch (run.stage) {
    case "generating":
      return { label: run.step === null ? "Generating the file…" : `Generating · ${run.step}`, tone: "uv" };
    case "ready":
      return { label: run.uploadJob === null ? "File ready" : "File ready · sent to the printer", tone: "ok" };
    case "failed":
      return { label: run.error ?? "Failed", tone: "bad" };
  }
};

/** "Z1 2.40 s → Z8 1.35 s": a run's range. */
export const rangeOf = (run: CalibrationRun): string => {
  const first = run.zones[0];
  const last = run.zones[run.zones.length - 1];
  return first === undefined || last === undefined ? "" : `Z${first.zone} ${first.exposureSeconds.toFixed(2)} s → Z${last.zone} ${last.exposureSeconds.toFixed(2)} s`;
};

const styles = StyleSheet.create({
  field: { marginBottom: 12 },
  label: { fontSize: 13, marginBottom: 6 },
  input: { fontSize: 16, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth },
  inputLong: { minHeight: 80, textAlignVertical: "top" },
  note: { fontSize: 12, marginTop: 5 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1 },
  choiceText: { fontSize: 14, fontWeight: "600" },
});
