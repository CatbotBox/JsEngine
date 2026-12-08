import {join} from "path";
import type {DockPanelId} from "../project/dockPanelIds";
import type {SmokeFile, SmokeHost, SmokeWindowPage} from "./smokeFlows";
import type {SmokeUi} from "./smokeUi";
import {dockPanel, PROJECT_OPEN_TIMEOUT_MS, recordedStatusTexts, recordStatusTexts} from "./editorSmokeSteps";

const PROJECT_QUERY_SCRIPT = `new URLSearchParams(location.search).get("project")`;
const CODE_EXTENSIONS: readonly string[] = [".ts", ".tsx"];
const UNTOUCHED_CODE_SUFFIXES: readonly string[] = [".test.ts", ".d.ts"];
const UNTOUCHED_CODE_FOLDERS: readonly string[] = ["generated"];
const PREFERRED_CODE_FOLDER = "scripts/";
const RELOADED_STATUS_PREFIX = "Reloaded the game code";
const SWITCHED_STATUS_PREFIX = "Switched to ";
const KEPT_RUNNING_TEXT = "the previous game code keeps running";
const BUILD_FAILED_PREFIX = "The game code did not build";

export async function projectFolderOf(ui: SmokeUi, host: SmokeHost): Promise<string> {
    const project = await ui.read<string | null>(PROJECT_QUERY_SCRIPT);
    if (project === null || project.length === 0) return ui.fail("the editor page names no ?project= to find the project folder by");
    return host.projectFolder(project);
}

function isTouchableCode(file: SmokeFile): boolean {
    const path = file.path;
    return CODE_EXTENSIONS.some(extension => path.endsWith(extension))
        && !UNTOUCHED_CODE_SUFFIXES.some(suffix => path.endsWith(suffix))
        && !path.split("/").some(segment => UNTOUCHED_CODE_FOLDERS.includes(segment));
}

export async function touchProjectCode(ui: SmokeUi, host: SmokeHost): Promise<string> {
    const folder = await projectFolderOf(ui, host);
    const code = (await host.filesIn(folder)).filter(isTouchableCode);
    const file = code.find(each => each.path.startsWith(PREFERRED_CODE_FOLDER)) ?? code[0];
    if (file === undefined) return ui.fail(`${folder} holds no game code to touch for a hot reload`);
    const path = join(folder, file.path);
    await host.writeFile(path, await host.readTextFile(path));
    return file.path;
}

function failedStatus(text: string): boolean {
    return text.includes(KEPT_RUNNING_TEXT) || text.startsWith(BUILD_FAILED_PREFIX);
}

async function waitForStatus(ui: SmokeUi, description: string, prefix: string): Promise<string> {
    let seen: readonly string[] = [];
    let done: string | undefined;
    await ui.waitFor(description, async () => {
        seen = await recordedStatusTexts(ui);
        const failure = seen.find(failedStatus);
        if (failure !== undefined) ui.fail(`${description} failed: ${failure}`);
        done = seen.find(text => text.startsWith(prefix));
        return done !== undefined;
    }, PROJECT_OPEN_TIMEOUT_MS).catch(error => ui.fail(`${error instanceof Error ? error.message : String(error)}; the status went ${seen.join(" -> ")}`));
    return done!;
}

export async function hotReloadByTouchingCode(ui: SmokeUi, host: SmokeHost): Promise<string> {
    await recordStatusTexts(ui);
    const touched = await touchProjectCode(ui, host);
    const reloaded = await waitForStatus(ui, `a hot reload after ${touched} was rewritten`, RELOADED_STATUS_PREFIX);
    return `${touched} rewritten: ${reloaded}`;
}

export async function startRecordingStatus(ui: SmokeUi): Promise<void> {
    await recordStatusTexts(ui);
}

export async function waitForTargetSwitch(ui: SmokeUi, description: string): Promise<string> {
    return await waitForStatus(ui, description, SWITCHED_STATUS_PREFIX);
}

export async function floatingWindowShowing(ui: SmokeUi, host: SmokeHost, panel: DockPanelId): Promise<SmokeWindowPage> {
    let found: SmokeWindowPage | undefined;
    await ui.waitFor(`a floating window to show the ${panel} panel`, async () => {
        for (const window of host.floatingWindows()) {
            if (await ui.onPage(window).isVisible(dockPanel(panel))) {
                found = window;
                return true;
            }
        }
        return false;
    });
    return found!;
}
