/**
 * Real native push/pop navigation — `@react-navigation/native-stack` wraps
 * the actual `UINavigationController`, giving the exact same slide
 * transition (and swipe-back gesture) iOS itself uses, not a hand-rolled
 * approximation. Mounted once app-wide dependencies (client/rootDir) are
 * resolved — see App.tsx's own bootstrap flow for everything before that.
 *
 * @internal
 */
import { keepNav, keptNavNow } from "./navigation/useKeptNav";
import { describeTrail, mark, markStable, setTrailRelay, STABLE_MS, unfinishedPrevious } from "./diagnostics/launchTrail";
import { showToast } from "./AppToast";
import { DarkTheme, DefaultTheme, NavigationContainer, useNavigationContainerRef } from "@react-navigation/native";
import { createNativeStackNavigator, type NativeStackNavigationOptions } from "@react-navigation/native-stack";
import * as React from "react";
import { AppState, Linking, useColorScheme } from "react-native";
import { setActivityAccent, setExtensionServerConfig, setPrinterRelay, subscribeActivityPushTokens, takePendingOpenSession } from "../modules/live-activity";
import { useAppContext } from "./AppContext";
import { PerfMonitor, setPerfScreen } from "./perfMonitor";
import { AGENT } from "./agentConstants";
import { normalizeServerAddress, serverAddressOf } from "./opencode/serverAddress";
import { Agent } from "./opencode/schema/agent";
import { SessionID } from "./opencode/schema/session-id";
import { sendMessage } from "./outbox/useOutbox";
import { useCustomBackground, useScreenBackground, useTheme } from "./theme";
import { loadNotifications, payloadOfResponse, replyFromResponse } from "./push";
import { getSetupDate } from "./sessionReads";
import { getBackendAddress } from "./settings";
import { watchForLayerPacks } from "./printer/layerPack";
import { loadRelayToken } from "./printer/relayToken";
import { relayBaseOf } from "./printer/sdcp";
import { useServers } from "./servers";
import { homeHeaderOptions } from "./homeHeader";
import { HomeScreen } from "./HomeScreen";
import { SessionChatScreen } from "./SessionChatScreen";
import { SettingsScreen } from "./SettingsScreen";
import { HeaderTitlePill } from "./HeaderTitlePill";
import { AppearanceScreen } from "./AppearanceScreen";
import { AgentButtonSettingsScreen } from "./AgentButtonSettingsScreen";
import { SessionSettingsScreen } from "./SessionSettingsScreen";
import { ExtensionsScreen } from "./ExtensionsScreen";
import { PluginDetailScreen } from "./PluginDetailScreen";
import { PluginsScreen } from "./PluginsScreen";
import { FontImportScreen } from "./FontImportScreen";
import { ThemeColorGroupScreen } from "./ThemeColorGroupScreen";
import { ThemeEditorScreen } from "./ThemeEditorScreen";
import { ThemeImportSourceScreen } from "./ThemeImportSourceScreen";
import { ThemeImportValuesScreen } from "./ThemeImportValuesScreen";
import { ThemeTokenRuleScreen } from "./ThemeTokenRuleScreen";
import { ThemeTokensScreen } from "./ThemeTokensScreen";
import { FilesScreen } from "./files/FilesScreen";
import { ArchivedScreen } from "./ArchivedScreen";
import { ProjectPageScreen } from "./ProjectPageScreen";
import { ProjectsScreen } from "./ProjectsScreen";
import { CollectionScreen, type CollectionView } from "./CollectionScreen";
import { ExtensionViewScreen } from "./ExtensionViewScreen";
import { PluginPageScreen } from "./PluginPageScreen";
import { FileViewerScreen } from "./FileViewerScreen";
import { ServerScreen } from "./ServerScreen";
import { ServerUpsScreen } from "./ServerUpsScreen";
import { CameraRecordingsScreen } from "./CameraRecordingsScreen";
import { ChangelogScreen, ChangelogSheet } from "./ChangelogScreen";
import { CamerasScreen } from "./CamerasScreen";
import { GooViewerScreen } from "./printer/GooViewerScreen";
import { PlanScreen } from "./printer/PlanScreen";
import { TaskScreen } from "./printer/TaskScreen";
import { HistoryScreen } from "./printer/HistoryScreen";
import { LibraryScreen } from "./printer/LibraryScreen";
import { PrinterCameraScreen } from "./printer/PrinterCameraScreen";
import { PrinterFilesScreen, PrinterHealthScreen, PrinterSettingsScreen } from "./printer/PrinterPages";
import { PrintScreen } from "./printer/PrintScreen";
import { RunScreen, RunsScreen } from "./printer/RunsScreen";
import { PrinterNetworkScreen } from "./printer/PrinterNetworkScreen";
import { SupportJobScreen, SupportJobsScreen } from "./printer/SupportJobsScreen";
import { CalibrationScreen } from "./printer/CalibrationScreen";
import { CalibrationNewScreen } from "./printer/CalibrationNewScreen";
import { CalibrationRunScreen } from "./printer/CalibrationRunScreen";
import { PrinterScreen } from "./PrinterScreen";
import { serverById } from "./servers";
import { ProcessOutputScreen } from "./ProcessOutputScreen";
import { RepoScreen } from "./RepoScreen";
import { SessionListScreen } from "./SessionListScreen";
import { authedFetch } from "./auth/serverTokens";

export type RootStackParamList = {
  Home: undefined;
  Chat: { sessionID: string };
  SessionSettings: { sessionID: string };
  Settings: undefined;
  Extensions: undefined;
  Appearance: undefined;
  Changelog: undefined;
  AgentButtonSettings: undefined;
  FontImport: undefined;
  // Create a VS Code colour theme, or edit one created here. No id means a new
  // theme, prefilled from whatever is currently applied. `viewFile` (a store-
  // relative theme file) opens an installed extension theme read-only —
  // "View Properties" — with `viewLabel` as its name.
  ThemeEditor: { themeId?: string; viewFile?: string; viewLabel?: string };
  // One colour group of the theme being edited. `groupId: "search"` with a
  // `focusKey` shows a single key reached from search.
  ThemeColorGroup: { groupId: string; focusKey?: string };
  ThemeTokens: undefined;
  ThemeTokenRule: { index: number };
  ThemeImportSource: undefined;
  // `file` is a store-relative theme file, or `created:<id>` for one of ours.
  ThemeImportValues: { file: string; label: string };
  // A repo (git checkout) or workspace (non-git session folder). `isRepo`
  // selects the menu variant; `dir` is the primary directory shown in the
  // header info.
  Repo: { name: string; dir: string; isRepo: boolean };
  // The full session list for a repo's worktree (`worktree` = null → the whole
  // repo). `title` is the nav-bar title.
  SessionList: { repo: string; worktree: string | null; title: string };
  // The file explorer rooted at `dir` (an absolute path); `repo` labels the
  // context. Pushed again per folder when drilling in.
  // `root` is Files as opened from a repo: it shows the repo's primary
  // worktree and carries the worktree picker; a folder drilled into is fixed.
  /** A repo's files (where in them is Files' own: files/FileNav.ts). `dir`
   * is the folder Files was opened for, while the primary worktree is not
   * known; `open`, a file to open in a new tab (from a chat). */
  Files: { repo: string; dir: string; open?: { path: string; name: string; kind: "file" | "directory" } };
  // A minimal read-only view of the file at `path`; `name` is the nav-bar title.
  // `line` (1-based) scrolls to it, as an extension opening a file asks.
  FileViewer: { path: string; name: string; line?: number };
  // A tree view an extension contributes (npm's scripts), for the workspace
  // `dir`; `view` is its id, `title` its name.
  ExtensionView: { repo: string; dir: string; view: string; title: string };
  // A plugin's page organized into sections (NPM's), and a plugin's collection page (its
  // Scripts) in one of its views: home, a filter, or an index of all.
  PluginPage: { repo: string; dir: string; page: string; title: string; params?: Readonly<Record<string, string>> };
  Collection: { repo: string; dir: string; page: string; title: string; view: CollectionView };
  // Live output of a process on the backend's process runner.
  ProcessOutput: { id: string; title: string; commandLine: string };
  // Archived sessions (tasks to come), all of them or one repo's.
  Archived: { repo?: string };
  // The owner's projects and their pages (agent-console-protocol Projects).
  Projects: undefined;
  // One project page, rendered by the server with the page SDK injected.
  ProjectPage: { project: string; slug: string; title: string };
  // The plugin manager, and one installed plugin (`name` is the nav title).
  Plugins: undefined;
  PluginDetail: { id: string; name: string };
  // A server's page: the services/plugins bound to it, listed as menu items.
  Server: { serverId: string };
  // A server's UPS page, rendered from that server's UPS dashboard API. The
  // server's address is threaded in (no hardcoded host) so it's multi-server.
  ServerUps: { serverName: string; serverAddress: string };
  ServerCameras: { serverName: string; serverAddress: string };
  ServerCameraRecordings: { serverName: string; serverAddress: string; cameraId: string };
  // A server's resin printer page: live status and the layer on the LCD, direct
  // on the LAN or through the relay on that server.
  ServerPrinter: { serverName: string; serverAddress: string };
  // The printer page's own pages: real pages, back to the printer page.
  // The print page: the stage, the controls, the file, and how the file was made (printer/PrintScreen.tsx).
  ServerPrint: { serverName: string; serverAddress: string };
  ServerPrinterCamera: { serverName: string; serverAddress: string };
  // The Resin catalog: runs, the library, and the print history (printer/RunsScreen.tsx, LibraryScreen.tsx, HistoryScreen.tsx).
  ServerResinRuns: { serverName: string; serverAddress: string };
  ServerResinRun: { serverName: string; serverAddress: string; runId: string };
  ServerResinLibrary: { serverName: string; serverAddress: string };
  ServerResinHistory: { serverName: string; serverAddress: string };
  // One task of a project, such as the Beast's head (printer/TaskScreen.tsx); `title` is its name for the bar.
  // A run's support plan for review: 3D, cuts, support details, and feedback (printer/PlanScreen.tsx).
  ServerResinPlan: { serverName: string; serverAddress: string; runId: string };
  ServerResinTask: { serverName: string; serverAddress: string; taskId: string; title: string };
  ServerPrinterFiles: { serverName: string; serverAddress: string };
  ServerPrinterHealth: { serverName: string; serverAddress: string };
  ServerPrinterNetwork: { serverName: string; serverAddress: string };
  ServerPrinterSettings: { serverName: string; serverAddress: string };
  // Resin calibration: the runs, resins, and mixes; the new-run walk-through; one run with its file, setup steps, and results (printer/Calibration*.tsx).
  ServerResinCalibration: { serverName: string; serverAddress: string };
  ServerResinCalibrationNew: { serverName: string; serverAddress: string };
  ServerResinCalibrationRun: { serverName: string; serverAddress: string; runId: string };
  // Support jobs: the relay-owned job list and one job's live progress + review (SupportJobsScreen).
  ServerSupportJobs: { serverName: string; serverAddress: string };
  ServerSupportJob: { serverName: string; serverAddress: string; jobId: string };
  // The printer plugin's `.goo` viewer: the current print (taskId) or a file (path), on the relay at relayBase.
  GooViewer: { relayBase: string; name: string; taskId?: string; path?: string };
};

const Stack = createNativeStackNavigator<RootStackParamList>();

/**
 * The app's page header, the one every page uses: no bar behind it (the
 * content scrolls under it, with a soft edge), no shadow, and its title in
 * the glass pill (HeaderTitlePill), which each page sets as `headerTitle`.
 */
const pageHeader: NativeStackNavigationOptions = {
  headerShown: true,
  headerTransparent: true,
  headerStyle: { backgroundColor: "transparent" },
  headerShadowVisible: false,
  headerBackButtonDisplayMode: "minimal",
  scrollEdgeEffects: { top: "soft", bottom: "soft" },
};

/**
 * The native iOS bar with a large title that collapses into the bar as the
 * page scrolls (the printer home and its new pages). Only system options:
 * iOS gives the bar its own look. The page's root is its scroll view, with
 * automatic insets, so UIKit places the content under the bar.
 */
const largeTitleHeader: NativeStackNavigationOptions = {
  headerShown: true,
  headerLargeTitle: true,
};

/** react-navigation's `Theme` type requires plain string colors (it can't
 * accept `PlatformColor`, unlike a real RN `ViewStyle`), so this can't just
 * reuse colors.ts — these are Apple's own documented systemGroupedBackground/
 * secondarySystemGroupedBackground hex values, matched by mode. Needed so
 * the navigator's own background (visible during the swipe-back gesture,
 * separately from each screen's own `contentStyle`) doesn't show through as
 * a mismatched "second background" under our content. */
const LIGHT_THEME = { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: "#F2F2F7", card: "#FFFFFF" } };
const DARK_THEME = { ...DarkTheme, colors: { ...DarkTheme.colors, background: "#000000", card: "#1C1C1E" } };

export const RootNavigator = (): React.ReactElement => {
  const scheme = useColorScheme();
  // The screens' background, from the theme (Appearance → Background) or the
  // system's: painted here, behind every screen, so a change shows at once.
  const background = useScreenBackground();
  const plainBackground = useScreenBackground("plain");
  const { theme, colors } = useTheme();
  const customBackground = useCustomBackground(theme, scheme === "dark" ? "dark" : "light");
  const baseTheme = scheme === "dark" ? DARK_THEME : LIGHT_THEME;
  const navigationTheme =
    customBackground === undefined ? baseTheme : { ...baseTheme, colors: { ...baseTheme.colors, background: customBackground } };
  const navigationRef = useNavigationContainerRef<RootStackParamList>();
  const { address, server } = useAppContext();
  // The pages open when the app was last used (read back before the app
  // shows): it opens on them again, after being closed.
  const [initialState] = React.useState(() => {
    const pages = keptNavNow() ?? [];
    return pages.length === 0 ? undefined : { routes: pages.map((page) => (page.params === undefined ? { name: page.name } : { name: page.name, params: page.params })) };
  });

  // The launch trail: what this launch opens, how the app state goes, and when it has run long enough to count.
  React.useEffect(() => {
    mark(`navigator mounted, opening ${initialState === undefined ? "Home" : initialState.routes.map((route) => route.name).join(" > ")}`);
    const subscription = AppState.addEventListener("change", (state) => mark(`app state: ${state}`));
    const stable = setTimeout(markStable, STABLE_MS);
    void unfinishedPrevious().then((last) => {
      if (last === undefined) return;
      const stopped = last.steps[last.steps.length - 1]?.step ?? "nothing";
      mark(`the last launch (${last.id}) did not last ${STABLE_MS / 1000} s; its trail:\n${describeTrail(last)}`);
      showToast({ message: `The last launch stopped after: ${stopped.split("\n")[0]}` });
    });
    return () => {
      subscription.remove();
      clearTimeout(stable);
    };
  }, [initialState]);

  // Establish the unread "setup date" on first launch, so pre-existing sessions
  // are treated as already-read rather than flooding Unread.
  React.useEffect(() => {
    void getSetupDate();
  }, []);

  // Publish the opencode base to the app group so the extensions (Live
  // Activity Stop button, Intents reply handler) can reach it while the app is
  // suspended. The extensions build `/session/{id}/…` against this, so it's the
  // normalized opencode base — the same URL the client talks to.
  React.useEffect(() => {
    setExtensionServerConfig(normalizeServerAddress(address));
  }, [address]);

  // The printer's relay drives the print Live Activity; the native side sends
  // it the push tokens. Every server shows the printer page for now (phase 1),
  // so the first server's relay is the printer's.
  const printerServer = useServers()[0];
  React.useEffect(() => {
    if (printerServer === undefined) return;
    setPrinterRelay(relayBaseOf(printerServer.address));
    // The relay's access token, if the owner set one (Settings on the printer page).
    loadRelayToken(relayBaseOf(printerServer.address)).catch((cause: unknown) => console.error("[printer] reading the relay token failed", cause));
    setTrailRelay(relayBaseOf(printerServer.address));
    return watchForLayerPacks(relayBaseOf(printerServer.address));
  }, [printerServer]);

  // The printer Live Activity follows the theme's primary colour.
  React.useEffect(() => {
    setActivityAccent(colors.primary);
  }, [colors.primary]);

  // The Open-a-Session App Intent stashes a session id in the app group and
  // launches the app; pick it up on mount and on each return to the foreground,
  // and open that chat.
  React.useEffect(() => {
    const openPending = (): void => {
      const sessionID = takePendingOpenSession();
      if (sessionID !== undefined) navigationRef.navigate("Chat", { sessionID });
    };
    openPending();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") openPending();
    });
    return () => subscription.remove();
  }, [navigationRef]);

  // Forward each Live Activity's ActivityKit push token to the backend, which
  // then updates/ends the activity via raw APNs while the app is suspended.
  React.useEffect(() => {
    let unsubscribe = (): void => {};
    void getBackendAddress(server).then((backend) => {
      unsubscribe = subscribeActivityPushTokens((sessionID, token) => {
        void authedFetch(`${backend}/push/activity`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ sessionID, token }),
        }).catch(() => undefined);
      });
    });
    return () => unsubscribe();
  }, [server]);

  // Tapping a notification opens the session it is about. Handled here rather
  // than in a screen because the tap usually arrives with no screen mounted —
  // the app was closed, which is the case the notification exists for.
  React.useEffect(() => {
    // Loaded with require, not import(): a dynamic import in React Native
    // fetches an async chunk through the dev server and fails with
    // "Expected HMRClient.setup() call at startup".
    const notifications = loadNotifications();
    if (notifications === undefined) return;

    let cancelled = false;
    const open = (response: unknown): void => {
      // A dictated/typed reply goes straight to the session as a prompt — no
      // need to open the app. A plain tap falls through to opening the chat.
      const reply = replyFromResponse(response);
      if (reply !== undefined) {
        // Through the outbox: sent when the server can take it, in order.
        sendMessage({
          server: serverAddressOf(address),
          sessionID: SessionID.make(reply.sessionID),
          text: reply.text,
          files: [],
          agent: Agent.ID.make(AGENT),
        }).catch((error: unknown) => console.error("[notifications] queueing the reply failed", error));
        return;
      }
      const payload = payloadOfResponse(response);
      // A notification carrying a URL (e.g. an EAS build page) opens it rather
      // than a session — this is how the build-complete push links out.
      if (payload?.url !== undefined) {
        void Linking.openURL(payload.url).catch(() => undefined);
        return;
      }
      if (payload?.sessionID === undefined) return;
      navigationRef.navigate("Chat", { sessionID: payload.sessionID });
    };

    // A cold launch from a tap delivers its response before any listener can
    // attach — the app was closed, which is the case notifications exist for —
    // so the last response is replayed explicitly.
    void notifications
      .getLastNotificationResponseAsync()
      .then((last) => {
        if (last !== null && last !== undefined && !cancelled) open(last);
      })
      .catch(() => undefined);

    const subscription = notifications.addNotificationResponseReceivedListener(open);
    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, [navigationRef, address]);

  return (
    <NavigationContainer
      ref={navigationRef}
      theme={navigationTheme}
      initialState={initialState}
      onStateChange={(state) => {
        if (state !== undefined) void keepNav(state.routes);
        // DIAG(app-perf): remove with perfMonitor.
        setPerfScreen(navigationRef.getCurrentRoute()?.name ?? "?");
      }}
    >
      <PerfMonitor />
      <ChangelogSheet />
      <Stack.Navigator screenOptions={{ headerShown: false, contentStyle: { backgroundColor: background } }}>
        {/* `scrollEdgeEffects` is not set here: each screen sets it in its own options
         * (Chat, ServerResinPlan) or on its ScrollViewMarker (Projects, Archived).
         * The effect needs a shown header, because it draws where scrolling content
         * meets the bar. It draws into the scroll view's safe-area inset, so the
         * scroll view also needs `contentInsetAdjustmentBehavior` (see HomeScreen's note). */}
        {/* An empty, fully transparent real UINavigationBar — no title, no
         * back button, nothing drawn. It exists only so iOS 26's scroll
         * edge effect has a bar edge to anchor against: that effect renders
         * where scrolling content meets a bar, and with `headerShown: false`
         * there is no bar, which fits every no-op result so far (the props
         * demonstrably reach native and ScrollViewMarker resolves the scroll
         * view without assertion). headerStyle's explicit transparent
         * background matters — headerTransparent alone let the theme's
         * `card` color paint it opaque white. */}
        <Stack.Screen
          name="Home"
          component={HomeScreen}
          // Header comes from the shared config so the launch skeleton and Home
          // render the exact same native header — see homeHeader.ts.
          options={({ navigation }) =>
            homeHeaderOptions({
              onSettings: () => navigation.navigate("Settings"),
              onSearch: () => {},
              onArchived: () => navigation.navigate("Archived", {}),
              onProjects: () => navigation.navigate("Projects"),
            })
          }
        />
        {/* Same treatment as Home — a real but invisible header, so iOS
         * 26's scroll edge effect has a bar to anchor to. Back is the
         * system's own (free swipe-back), "more" is a native item, and the
         * title/connection dot is set from the screen itself via
         * setOptions, since both are screen state. */}
        <Stack.Screen
          name="Chat"
          component={SessionChatScreen}
          options={{
            headerShown: true,
            headerTransparent: true,
            headerStyle: { backgroundColor: "transparent" },
            headerShadowVisible: false,
            headerBackButtonDisplayMode: "minimal",
            headerTitle: "",
            // No headerBlurEffect: the nav bar's own material is uniform
            // with a hard bottom edge, which would paint over the feathered
            // VariableBlur this screen renders itself.
            scrollEdgeEffects: { top: "soft", bottom: "soft" },
          }}
        />
        {/* Settings-family pages use the native large-title header that
         * collapses on scroll (not the custom glass header). */}
        <Stack.Screen name="Settings" component={SettingsScreen} options={{ headerShown: true, headerLargeTitle: true, title: "Settings" }} />
        <Stack.Screen name="Extensions" component={ExtensionsScreen} options={{ headerShown: true, headerLargeTitle: true, title: "Extensions" }} />
        <Stack.Screen name="SessionSettings" component={SessionSettingsScreen} options={{ ...pageHeader, headerTitle: () => <HeaderTitlePill title="Session Settings" /> }} />
        <Stack.Screen name="Plugins" component={PluginsScreen} options={{ ...pageHeader, headerTitle: () => <HeaderTitlePill title="Plugins" /> }} />
        <Stack.Screen name="PluginDetail" component={PluginDetailScreen} options={({ route }) => ({ ...pageHeader, headerTitle: () => <HeaderTitlePill title={route.params.name} /> })} />
        <Stack.Screen
          name="Server"
          component={ServerScreen}
          options={({ route }) => ({ ...pageHeader, headerTitle: () => <HeaderTitlePill title={serverById(route.params.serverId)?.name ?? "Server"} /> })}
        />
        <Stack.Screen name="ServerUps" component={ServerUpsScreen} options={{ ...pageHeader, headerTitle: () => <HeaderTitlePill title="UPS" /> }} />
        <Stack.Screen name="ServerCameras" component={CamerasScreen} options={{ ...pageHeader, headerTitle: () => <HeaderTitlePill title="Cameras" /> }} />
        <Stack.Screen name="ServerCameraRecordings" component={CameraRecordingsScreen} options={{ ...pageHeader, headerTitle: () => <HeaderTitlePill title="Recordings" /> }} />
        <Stack.Screen name="ServerPrinter" component={PrinterScreen} options={{ ...largeTitleHeader, title: "Printer" }} />
        <Stack.Screen name="ServerPrint" component={PrintScreen} options={{ ...largeTitleHeader, title: "Print" }} />
        <Stack.Screen name="ServerPrinterCamera" component={PrinterCameraScreen} options={{ ...largeTitleHeader, title: "Camera" }} />
        <Stack.Screen name="ServerResinRuns" component={RunsScreen} options={{ ...largeTitleHeader, title: "Runs" }} />
        <Stack.Screen name="ServerResinRun" component={RunScreen} options={({ route }) => ({ ...largeTitleHeader, title: `Run ${route.params.runId}` })} />
        <Stack.Screen name="ServerResinLibrary" component={LibraryScreen} options={{ ...largeTitleHeader, title: "Library" }} />
        <Stack.Screen name="ServerResinHistory" component={HistoryScreen} options={{ ...largeTitleHeader, title: "Print History" }} />
        {/* The plan's 3D view is dark: under iOS 26's soft edge the bar's title on it was hard to read.
         * The system's hard edge puts the bar's own material and a dividing line behind the title. */}
        <Stack.Screen name="ServerResinPlan" component={PlanScreen} options={({ route }) => ({ ...largeTitleHeader, scrollEdgeEffects: { top: "hard" }, title: `Plan ${route.params.runId}` })} />
        <Stack.Screen name="ServerResinTask" component={TaskScreen} options={({ route }) => ({ ...largeTitleHeader, title: route.params.title })} />
        <Stack.Screen name="ServerPrinterFiles" component={PrinterFilesScreen} options={{ ...pageHeader, headerTitle: () => <HeaderTitlePill title="Local Files" /> }} />
        <Stack.Screen name="ServerPrinterHealth" component={PrinterHealthScreen} options={{ ...pageHeader, headerTitle: () => <HeaderTitlePill title="Details & Health" /> }} />
        <Stack.Screen name="ServerPrinterNetwork" component={PrinterNetworkScreen} options={{ ...pageHeader, headerTitle: () => <HeaderTitlePill title="Network" /> }} />
        <Stack.Screen name="ServerPrinterSettings" component={PrinterSettingsScreen} options={{ ...pageHeader, headerTitle: () => <HeaderTitlePill title="Settings" /> }} />
        <Stack.Screen name="ServerResinCalibration" component={CalibrationScreen} options={{ ...largeTitleHeader, title: "Calibration" }} />
        <Stack.Screen name="ServerResinCalibrationNew" component={CalibrationNewScreen} options={{ ...pageHeader, headerTitle: () => <HeaderTitlePill title="New Calibration" /> }} />
        <Stack.Screen name="ServerResinCalibrationRun" component={CalibrationRunScreen} options={{ ...pageHeader, headerTitle: () => <HeaderTitlePill title="Calibration Run" /> }} />
        <Stack.Screen name="ServerSupportJobs" component={SupportJobsScreen} options={{ ...largeTitleHeader, title: "Engine & Jobs" }} />
        <Stack.Screen name="ServerSupportJob" component={SupportJobScreen} options={{ ...pageHeader, headerTitle: () => <HeaderTitlePill title="Support Job" /> }} />
        <Stack.Screen
          name="GooViewer"
          component={GooViewerScreen}
          options={({ route }) => ({ ...pageHeader, headerTitle: () => <HeaderTitlePill title={route.params.name.replace(/\.goo$/i, "")} /> })}
        />
        <Stack.Screen name="Changelog" component={ChangelogScreen} options={{ headerShown: true, headerLargeTitle: true, title: "Changelog" }} />
        <Stack.Screen name="Appearance" component={AppearanceScreen} options={{ headerShown: true, headerLargeTitle: true, title: "Appearance" }} />
        <Stack.Screen name="AgentButtonSettings" component={AgentButtonSettingsScreen} options={{ headerShown: true, headerLargeTitle: true, title: "Dubz" }} />
        {/* The theme editor and the screens it pushes. Each draws the native
         * header; the draft they share lives in themeDraft.ts, not in params. */}
        <Stack.Screen name="ThemeEditor" component={ThemeEditorScreen} options={{ headerShown: true, title: "New Theme" }} />
        <Stack.Screen name="ThemeColorGroup" component={ThemeColorGroupScreen} options={{ headerShown: true, title: "Colors" }} />
        <Stack.Screen name="ThemeTokens" component={ThemeTokensScreen} options={{ headerShown: true, title: "Token Colors" }} />
        <Stack.Screen name="ThemeTokenRule" component={ThemeTokenRuleScreen} options={{ headerShown: true, title: "Rule" }} />
        <Stack.Screen name="ThemeImportSource" component={ThemeImportSourceScreen} options={{ headerShown: true, title: "Import From" }} />
        <Stack.Screen name="ThemeImportValues" component={ThemeImportValuesScreen} options={{ headerShown: true, title: "Choose Values" }} />
        <Stack.Screen
          name="FontImport"
          component={FontImportScreen}
          options={{
            // No native header bar — the screen renders its own top row so
            // there's a single header, not a native bar over the styled content.
            headerShown: false,
            presentation: "formSheet",
            // Half height, expandable to full; iOS grabber to dismiss.
            sheetAllowedDetents: [0.5, 1.0],
            sheetInitialDetentIndex: 0,
            sheetGrabberVisible: true,
          }}
        />
        {/* Repo/workspace screen draws its own fully custom collapsing glass
         * header, so the native bar is hidden. */}
        <Stack.Screen
          name="Repo"
          component={RepoScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="SessionList"
          component={SessionListScreen}
          options={({ route }) => ({
            headerShown: true,
            headerTransparent: true,
            headerStyle: { backgroundColor: "transparent" },
            headerShadowVisible: false,
            headerBackButtonDisplayMode: "minimal",
            headerTitle: () => <HeaderTitlePill title={route.params.title} />,
            scrollEdgeEffects: { top: "soft", bottom: "soft" },
          })}
        />
        <Stack.Screen
          name="Files"
          component={FilesScreen}
          // Files draws its own top (back to the repo, the title), so it moves in
          // step with its tab overview; its edge swipes are its own back and
          // forward (FilesScreen).
          options={{ headerShown: false, contentStyle: { backgroundColor: plainBackground }, gestureEnabled: false }}
        />
        <Stack.Screen
          name="FileViewer"
          component={FileViewerScreen}
          options={({ route }) => ({
            headerShown: true,
            headerTransparent: true,
            headerStyle: { backgroundColor: "transparent" },
            headerShadowVisible: false,
            headerBackButtonDisplayMode: "minimal",
            headerTitle: () => <HeaderTitlePill title={route.params.name} />,
            scrollEdgeEffects: { top: "soft", bottom: "soft" },
          })}
        />
        <Stack.Screen
          name="ExtensionView"
          component={ExtensionViewScreen}
          options={{ ...pageHeader, contentStyle: { backgroundColor: plainBackground } }}
        />
        <Stack.Screen
          name="Archived"
          component={ArchivedScreen}
          options={{
            ...pageHeader,
            headerTitle: () => <HeaderTitlePill title="Archived" />,
          }}
        />
        <Stack.Screen
          name="Projects"
          component={ProjectsScreen}
          options={{
            ...pageHeader,
            headerTitle: () => <HeaderTitlePill title="Projects" />,
          }}
        />
        <Stack.Screen
          name="ProjectPage"
          component={ProjectPageScreen}
          options={({ route }) => ({ ...pageHeader, headerTitle: () => <HeaderTitlePill title={route.params.title} /> })}
        />
        <Stack.Screen
          name="PluginPage"
          component={PluginPageScreen}
          options={pageHeader}
        />
        <Stack.Screen
          name="Collection"
          component={CollectionScreen}
          options={pageHeader}
        />
        <Stack.Screen
          name="ProcessOutput"
          component={ProcessOutputScreen}
          options={{ ...pageHeader, contentStyle: { backgroundColor: plainBackground } }}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
};
