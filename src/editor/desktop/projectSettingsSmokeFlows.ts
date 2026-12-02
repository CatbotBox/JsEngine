import {
    BUILD_ACTION_HOOK,
    BUILD_TARGET_HOOK,
    BUILD_TARGET_STATE_HOOK,
    DOCK_PANEL_HOOK,
    hookSelector,
    NETWORK_CONNECTED_HOOK,
    NETWORK_SESSION_HOOK,
    NETWORK_SETTING_HOOK,
    PROJECT_SETTINGS_ACTION_HOOK,
    PROJECT_SETTINGS_TAB_HOOK,
} from "../project/editorUiHooks";
import type {ProjectSettingsAction} from "../project/editorUiHooks";
import {clientViewId, FIRST_CLIENT} from "../project/dockPanelIds";
import type {SmokeFlow, SmokeHost} from "./smokeFlows";
import type {SmokeUi} from "./smokeUi";
import {
    ARIA_SELECTED,
    BACKSPACE_CHORD,
    COMMANDS,
    DISABLED_ATTRIBUTE,
    dockPanel,
    dockTab,
    EDITOR_TITLE,
    inputValuesScript,
    modal,
    runFromMenu,
    sameTexts,
    setPlaying,
    TRUE_TEXT,
} from "./editorSmokeSteps";
import {PROJECT_SETTINGS, waitForViewportDrawing} from "./viewportSmokeSteps";

const PREFERRED_BUILD_TARGET = "terminal";
const BUILD_BUDGET_MS = 180_000;
const BUILD_TIMEOUT_MS = 150_000;
const NETWORK_TAB = "network";
const CLIENT_COUNT_INPUT = `${PROJECT_SETTINGS} ${hookSelector(NETWORK_SETTING_HOOK, "clientCount")}`;
const NETWORK_SETTINGS_TAB = `${PROJECT_SETTINGS} ${hookSelector(PROJECT_SETTINGS_TAB_HOOK, NETWORK_TAB)}`;
const DIRTY_TAB_MARKER = "*";
const CLIENT_COUNT_CLEARING_PRESSES = 3;
const MULTIPLAYER_PROJECT_NAME = "Swarm";
const MULTIPLAYER_CLIENTS = 2;
const NO_MULTIPLAYER_CLIENTS = 0;
const CONNECTED_CLIENT_LINES = `${hookSelector(DOCK_PANEL_HOOK, "network")} ${hookSelector(NETWORK_SESSION_HOOK, "client")}[${NETWORK_CONNECTED_HOOK}="true"]`;
const SERVER_SESSION_LINE = `${hookSelector(DOCK_PANEL_HOOK, "network")} ${hookSelector(NETWORK_SESSION_HOOK, "server")}`;
const MULTIPLAYER_CONNECT_TIMEOUT_MS = 60_000;
const MULTIPLAYER_BUDGET_MS = 300_000;

async function setPlayClients(ui: SmokeUi, count: number): Promise<void> {
    const save = `${PROJECT_SETTINGS} ${hookSelector(PROJECT_SETTINGS_ACTION_HOOK, "save" satisfies ProjectSettingsAction)}`;
    const close = `${PROJECT_SETTINGS} ${hookSelector(PROJECT_SETTINGS_ACTION_HOOK, "close" satisfies ProjectSettingsAction)}`;
    await runFromMenu(ui, "file", COMMANDS.projectSettings);
    await ui.waitForVisible(PROJECT_SETTINGS, "the Project Settings window");
    await ui.click(NETWORK_SETTINGS_TAB, "the Network tab");
    await ui.waitForVisible(CLIENT_COUNT_INPUT, "the Clients field on the Network tab");
    await ui.click(CLIENT_COUNT_INPUT, "the Clients field");
    for (let press = 0; press < CLIENT_COUNT_CLEARING_PRESSES; press++) await ui.press(BACKSPACE_CHORD);
    await ui.type(String(count));
    await ui.waitFor(`the Clients field to read ${count}`, async () => sameTexts(await ui.read<string[]>(inputValuesScript(CLIENT_COUNT_INPUT)), [String(count)]));
    const networkTabDirty = async (): Promise<boolean> => (await ui.text(NETWORK_SETTINGS_TAB) ?? "").endsWith(DIRTY_TAB_MARKER);
    if (await networkTabDirty()) {
        await ui.waitForAttribute(save, DISABLED_ATTRIBUTE, null, "the Save button");
        await ui.click(save, "the Project Settings Save button");
        await ui.waitFor("the network play settings to be saved", async () => !await networkTabDirty());
    }
    await ui.click(close, "the Project Settings Close button");
    await ui.waitForNone(PROJECT_SETTINGS, "the Project Settings window").catch(async error => {
        const tabs = await ui.texts(`${PROJECT_SETTINGS} ${hookSelector(PROJECT_SETTINGS_TAB_HOOK)}`);
        const fields = await ui.read<string[]>(inputValuesScript(`${PROJECT_SETTINGS} ${hookSelector(NETWORK_SETTING_HOOK)}`));
        const prompts = await ui.texts(modal("choice"));
        ui.fail(`${error instanceof Error ? error.message : String(error)}; tabs ${JSON.stringify(tabs)}, network fields ${JSON.stringify(fields)}, prompts ${JSON.stringify(prompts)}`);
    });
}

async function multiplayerPlaySteps(ui: SmokeUi, host: SmokeHost, note: (text: string) => void): Promise<void> {
    await setPlaying(ui, true);
    for (let client = FIRST_CLIENT; client < FIRST_CLIENT + MULTIPLAYER_CLIENTS; client++) {
        const view = clientViewId(client);
        await ui.waitForVisible(dockPanel(view), `the Client ${client} panel`, MULTIPLAYER_CONNECT_TIMEOUT_MS);
        await waitForViewportDrawing(ui, host, view, false, `the Client ${client} panel draws its client's game`, MULTIPLAYER_CONNECT_TIMEOUT_MS);
    }
    await runFromMenu(ui, "window", COMMANDS.showNetwork);
    await ui.waitForAttribute(dockTab("network"), ARIA_SELECTED, TRUE_TEXT, "the Network tab");
    await ui.waitForCount(CONNECTED_CLIENT_LINES, MULTIPLAYER_CLIENTS, "connected clients in the Network panel", MULTIPLAYER_CONNECT_TIMEOUT_MS);
    note(await ui.text(SERVER_SESSION_LINE) ?? "the Network panel shows no server line");
    await setPlaying(ui, false);
    await ui.waitForNone(dockPanel(clientViewId(FIRST_CLIENT)), "the client panels after Stop");
    await ui.waitForCount(CONNECTED_CLIENT_LINES, NO_MULTIPLAYER_CLIENTS, "client lines in the Network panel after Stop");
}

export const multiplayerPlayFlow: SmokeFlow = {
    name: "multiplayerPlay",
    budgetMs: MULTIPLAYER_BUDGET_MS,
    async run({ui, host, note}) {
        if (!((await ui.text(EDITOR_TITLE)) ?? "").includes(MULTIPLAYER_PROJECT_NAME)) {
            note(`only the ${MULTIPLAYER_PROJECT_NAME} project is checked for multiplayer Play`);
            return;
        }
        await setPlayClients(ui, MULTIPLAYER_CLIENTS);
        try {
            await multiplayerPlaySteps(ui, host, note);
        } finally {
            await setPlaying(ui, false);
            await setPlayClients(ui, NO_MULTIPLAYER_CLIENTS);
        }
    },
};

export const buildWindowFlow: SmokeFlow = {
    name: "buildWindow",
    budgetMs: BUILD_BUDGET_MS,
    async run({ui}) {
        const build = modal("build");
        const rows = `${build} ${hookSelector(BUILD_TARGET_HOOK)}`;
        await runFromMenu(ui, "file", COMMANDS.build);
        await ui.waitForVisible(build, "the Build window");
        await ui.waitFor("the Build window to list targets", async () => await ui.visibleCount(rows) > 0);
        const targets = await ui.read<string[]>(`[...document.querySelectorAll(${JSON.stringify(rows)})].map(row => row.getAttribute(${JSON.stringify(BUILD_TARGET_HOOK)}))`);
        const target = targets.includes(PREFERRED_BUILD_TARGET) ? PREFERRED_BUILD_TARGET : targets[0];
        const row = `${build} ${hookSelector(BUILD_TARGET_HOOK, target)}`;
        await ui.click(`${row} ${hookSelector(BUILD_ACTION_HOOK, "build")}`, `Build for ${target}`);
        let state: string | null = null;
        await ui.waitFor(`the ${target} build to finish`, async () => {
            state = await ui.attribute(row, BUILD_TARGET_STATE_HOOK);
            return state === "ok" || state === "failing";
        }, BUILD_TIMEOUT_MS);
        if (state !== "ok") ui.fail(`the ${target} build failed: ${(await ui.text(row)) ?? ""}`);
        await ui.click(`${build} ${hookSelector(BUILD_ACTION_HOOK, "close")}`, "the Build window's Close button");
        await ui.waitForNone(build, "the Build window");
    },
};
