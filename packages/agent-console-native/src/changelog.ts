/**
 * The app's changelog: what the owner can now see or do, newest first. It
 * is kept here for good, in the repo; the phone keeps only the last version
 * the owner closed (ChangelogScreen.tsx).
 *
 * Add an entry with each change the owner can see. Give it the next
 * `version`, the date, and the commits it covers. Write each line as one
 * short sentence about what the owner sees or does.
 *
 * @internal
 */

export interface ChangelogEntry {
  /** Grows by one with each entry. The phone shows entries above the last version the owner closed. */
  readonly version: number;
  /** The day, as YYYY-MM-DD. */
  readonly date: string;
  readonly title: string;
  /** The commits on feat/elegoo-printer-plugin (or the branch named) that the entry covers. */
  readonly commits: ReadonlyArray<string>;
  readonly lines: ReadonlyArray<string>;
}

export const CHANGELOG: ReadonlyArray<ChangelogEntry> = [
  {
    version: 21,
    date: "2026-12-10",
    title: "No print starts without you",
    commits: [
      "saturn-uploader f5805f2 (feat/print-gate): the print gate",
      "feat/print-gate-app: the plate panel and the owner's Print tap",
    ],
    lines: [
      "The relay starts no print until you approve the file and mark the plate empty. Agents can see both states, and cannot set them.",
      "When a print ends, a large red panel at the top of the printer page says the plate is not empty and how long ago the print ended. Remove the print, then tap Plate is empty.",
      "After a failed or stopped print, the panel gives the reason. Clear the error on the printer display, then tap Printer is ready.",
      "When you approved a file and the plate is not marked, the panel says Ready to print — waiting for an empty plate.",
      "Your Print tap is the approval. If the plate is not marked, the app asks Is the plate empty? first.",
      "Approve for print, in a file's sheet, lets an agent start that file once the plate is empty.",
      "When a print ends, your phone gets a notification that the plate is not empty.",
      "Until the relay has the print gate, the panel says so, and Print starts nothing. The first Print tap after the relay update connects this phone as the owner.",
    ],
  },
  {
    // Was a second version 19; the changelog test needs each version once.
    version: 20,
    date: "2026-11-28",
    title: "DoubleAgent shows no printer Live Activity",
    commits: ["feat/elegoo-printer-plugin: printer Live Activity off by default"],
    lines: [
      "The Resin app shows the printer Live Activity. Every DoubleAgent build, preview included, now leaves it off, so the print appears once on the Lock Screen.",
    ],
  },
  {
    version: 19,
    date: "2026-11-28",
    title: "Calibration runs with test ids",
    commits: ["saturn-uploader 465da23", "feat/elegoo-printer-plugin: calibration test ids and a record option"],
    lines: [
      "A calibration run is a test: T01, T02, and so on. Each piece prints its test id and zone, such as T01 Z3.",
      "New calibration gives each of the 8 zones its own exposure. Zone 1 is the highest; each next zone must be lower. The form starts with the T01 spacing.",
      "The suffix is now a note on the run. It is not printed.",
      "New calibration can record a file that is already sliced: pick it from the library or give its path. The run is ready at once.",
    ],
  },
  {
    version: 18,
    date: "2026-11-28",
    title: "The dev build shows no printer Live Activity",
    commits: ["feat/elegoo-printer-plugin: PRINTER_LIVE_ACTIVITY build flag"],
    lines: [
      "The Resin app now shows the printer Live Activity. The DoubleAgent dev build no longer shows it, so the print appears once on the Lock Screen.",
      "The preview build of DoubleAgent still shows it.",
    ],
  },
  {
    version: 17,
    date: "2026-11-26",
    title: "Paint how a model is supported",
    commits: ["saturn-uploader 7447459", "rundb.py mark kinds", "feat/elegoo-printer-plugin: paint kinds"],
    lines: [
      "The paint brush has two new kinds: Sacrificial (orange) and Detail (green).",
      "Paint Sacrificial where support scars are allowed, such as a peg and the bottom it sits on.",
      "Paint Detail where no scar is allowed.",
      "Paint on the model, then save. The next plan of that part uses your paint.",
    ],
  },
  {
    version: 16,
    date: "2026-11-23",
    title: "Paint failures with a brush",
    commits: ["saturn-uploader 7e131f7", "rundb.py mark area", "feat/elegoo-printer-plugin: the area brush and the plan bar"],
    lines: [
      "Paint now covers an area: everything on the surface within the brush of your finger's path, with no gaps on a fast drag.",
      "Pick the brush size: S 0.5 (the default), M 1.0, or L 2.0 mm. A ring under your finger shows it.",
      "A stroke paints only the surface it is drawn on: not the far side of a thin part, and not a nearby part. Each stroke keeps its own area.",
      "Before you save, the page shows each stroke's area, worked out as it will be saved.",
      "The painted area shows as a see-through patch in the kind's colour. Undo stroke removes the last stroke.",
      "A saved mark is one region: its area in mm², its centre, and the position IDs of its 0.25 mm cells.",
      "Marks on this run shows each mark's area.",
      "On the plan page the top bar has a solid edge: its title stays clear over the dark 3D view.",
    ],
  },
  {
    version: 15,
    date: "2026-11-23",
    title: "Plan review: marks from this run only, and a Z range",
    commits: ["feat/elegoo-printer-plugin: marks scope and Z range"],
    lines: [
      "The 3D and the cut show only this run's notes, requirements, and marks.",
      "The Marks row sets This run, All runs, or Off. Off hides every mark and ring.",
      "Z is now a range with two thumbs, in mm and layers. The 3D shows only what is between them.",
      "The cut image is the layer at the top thumb.",
      "Whole plan resets X, Y, and Z.",
    ],
  },
  {
    version: 14,
    date: "2026-11-22",
    title: "Cut boxes, transparency, and painted failures in plan review",
    commits: ["saturn-uploader 688a931", "rundb.py mark"],
    lines: [
      "Two range sliders set an X and a Y range. The 3D and the cut show only that box, and the view comes close to it.",
      "Two sliders side by side set how see-through the model and the supports are.",
      "Select a support, or choose the model, then Paint: one finger paints the failure, two fingers turn the view.",
      "Pick the kind (break, separation, fusing, or other), add a few words if you like, and save. The painted points keep their position IDs.",
      "Saved marks show again in 3D in their kind's colour, in the list under the plan, and in the head's notes.",
    ],
  },
  {
    version: 13,
    date: "2026-11-21",
    title: "Plan review opens its 3D at once",
    commits: ["feat/elegoo-printer-plugin: the plan mesh fix"],
    lines: [
      "The plan review no longer says the model or the supports file does not exist the first time you open a plan.",
      "The 3D shows as soon as the files are on the phone.",
    ],
  },
  {
    version: 12,
    date: "2026-11-20",
    title: "Library files open",
    commits: ["feat/elegoo-printer-plugin: library rows open"],
    lines: [
      "Every file in the Library opens: its 3D model and details.",
    ],
  },
  {
    version: 11,
    date: "2026-11-20",
    title: "Pick supports behind others and from inside the head",
    commits: ["saturn-uploader 4f132b3"],
    lines: [
      "A tap in 3D now goes through the whole plan. You can pick a support behind another support, and from inside the head.",
      "The head never blocks a tap.",
      "When the tap passes several supports, the list shows them nearest first, with their depth.",
      "Tap a row to see that support whole in blue.",
    ],
  },
  {
    version: 10,
    date: "2026-11-20",
    title: "Select any support in plan review",
    commits: ["saturn-uploader 17e1f38"],
    lines: [
      "Tap any part of a support (tip, cone, neck, stem, leg, brace, column, or base) to select it, in 3D or on the cut.",
      "The support card shows the tree, its position ID, the part you tapped, and that part's position ID.",
      "When more than one support is under your finger, a short list asks which one.",
      "In 3D the whole selected support shows in blue, through the model.",
      "A note or a requirement is saved with the position ID of the part you tapped.",
    ],
  },
  {
    version: 9,
    date: "2026-11-20",
    title: "Typing in the plan review",
    commits: ["feat/elegoo-printer-plugin: the keyboard fix"],
    lines: [
      "The plan review and the printer pages scroll the text you type above the keyboard.",
      "Drag the page down to close the keyboard.",
    ],
  },
  {
    version: 8,
    date: "2026-11-20",
    title: "Plan review on the phone",
    commits: ["feat/elegoo-printer-plugin: the run page fix"],
    lines: [
      "A run's page on the phone now shows \"Review the plan\" and the requirements the run meets.",
    ],
  },
  {
    version: 7,
    date: "2026-11-20",
    title: "Plan review",
    commits: ["saturn-uploader d5d380d"],
    lines: [
      "A run's page and the task page open the plan review: \"Review the plan\".",
      "You see the model and the plan's supports in 3D, with every triangle.",
      "The slider cuts the plan at any height: the model grey, the supports orange.",
      "Tap a support on the cut or in 3D to see its position ID, tree, tip, neck, stem, and load.",
      "Under it you can add a note or a requirement for that support. It is saved with the position ID and the run.",
      "Requirements and notes that name a position show as red rings on the cut and as marks in 3D.",
      "The 3D supports, the marks, and taps in 3D need the next app build. The cut works now.",
    ],
  },
  {
    version: 6,
    date: "2026-11-20",
    title: "Requirement checks for each head",
    commits: ["saturn-uploader 1bd2e33"],
    lines: [
      "Each requirement shows its newest check for head A and for head B, with what the check measured.",
      "A requirement's status follows its checks: failed when a head fails it, met when every head meets it.",
      "The task page lists every check ever made, newest first.",
      "A run's page shows the requirements that run met or failed, for each head.",
    ],
  },
  {
    version: 5,
    date: "2026-11-20",
    title: "Projects and tasks",
    commits: ["saturn-uploader f2b7880", "rundb.py project and task"],
    lines: [
      "Prints are now organized as projects and tasks. Beast is a project, and the Head is its current task.",
      "The Resin card shows the current task, how many of its requirements are met, and its run in progress or last print.",
      "Below it you see Beast's other tasks: Torso, Legs and feet, Arms and hands, and Bases.",
      "A task's page shows its requirements, prints, notes, runs, and library files.",
    ],
  },
  {
    version: 4,
    date: "2026-11-20",
    title: "The Beast head's history",
    commits: ["saturn-uploader 03dd60b", "rundb.py note and req"],
    lines: [
      "The Resin card has a Beast head page.",
      "At the top you see the requirements for the next print, each with its status and the run that shows it.",
      "Below them you see prints P1 to P8 with their outcomes and your notes, then the runs since the last print.",
      "A run's page shows which requirements it meets or fails.",
    ],
  },
  {
    version: 3,
    date: "2026-11-20",
    title: "Engine & Jobs, and the printer's state",
    commits: ["032ea5bec", "b44429213"],
    lines: [
      "Engine & Jobs shows the runs in progress on the MacBook, with their stage and time left.",
      "Below them you see the runs that ended last, with their burn and gate results, then the support jobs.",
      "The print card starts with the printer's state in words and colour.",
      "The printer pages use the standard iOS bar. The large title moves into the bar when you scroll.",
      "A list that is still loading shows \"…\", and a failed read shows \"!\" and the reason.",
    ],
  },
  {
    version: 2,
    date: "2026-11-20",
    title: "Live planner runs",
    commits: ["7ca29e3e5", "a3e8b704a"],
    lines: [
      "Runs starts with \"Running now\": each run in progress, its stage, and the minutes left.",
      "The Runs row on the printer page shows the run in progress, such as \"Run 640 · anti-alias · 4 min left\".",
      "Runs and Library open at once, also with hundreds of runs.",
      "Card titles are now headers above the cards.",
    ],
  },
  {
    version: 1,
    date: "2026-11-20",
    title: "A new printer page",
    commits: ["c1571c9d4", "1b64d4401", "be32e5df2", "6b266158c"],
    lines: [
      "The printer page shows the current print: the live layer, the progress, the time left, and the settings.",
      "Tap the print to open the print page: the stage, the controls, the 3D model, and how the file was made.",
      "The Printer card opens Details & health, Local files, Camera, Network, and Settings.",
      "The Resin card opens Runs, Library, Print history, and Engine & Jobs.",
      "Runs shows each run's checks, its settings against its parent, and its renders.",
      "Library shows print files by what they are. Print history shows every print with its outcome and notes.",
      "When the MacBook does not answer, the pages say \"MacBook unreachable\".",
    ],
  },
];

/** The entries newer than `lastSeen`, newest first. */
export const unseenEntries = (entries: ReadonlyArray<ChangelogEntry>, lastSeen: number | undefined): ReadonlyArray<ChangelogEntry> =>
  entries.filter((entry) => lastSeen === undefined || entry.version > lastSeen);

/** The newest version in the changelog. */
export const latestVersion = (entries: ReadonlyArray<ChangelogEntry>): number => entries.reduce((max, entry) => Math.max(max, entry.version), 0);
