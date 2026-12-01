import {join} from "path";
import {
    CHOICE_VALUE_HOOK,
    CONSOLE_ACTION_HOOK,
    CONSOLE_ENTRY_HOOK,
    CONSOLE_EXPANDER_HOOK,
    CONSOLE_STACK_HOOK,
    DATA_ASSET_HOOK,
    hookSelector,
    MODAL_INPUT_HOOK,
    PROJECT_ITEM_HOOK,
    RECENT_PROJECT_HOOK,
    SETTINGS_ACTION_HOOK,
    SETTINGS_RESOURCE_HOOK,
    START_ACTION_HOOK,
    START_MESSAGE_ACTION_HOOK,
} from "../project/editorUiHooks";
import type {SettingsAction} from "../project/editorUiHooks";
import {STARTER_SCENE_FILE} from "../project/projectTemplate";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import type {SmokeFlow, SmokeHost} from "./smokeFlows";
import {SmokeFailure} from "./smokeUi";
import type {SmokeUi} from "./smokeUi";
import {
    ARIA_EXPANDED,
    ARIA_SELECTED,
    CHOICE_POPUP,
    closeMenus,
    COMMANDS,
    DISABLED_ATTRIBUTE,
    dockPanel,
    dockTab,
    EDITOR_TITLE,
    ENABLED_NUMBER_FIELD,
    ENTER_CHORD,
    modal,
    openMenu,
    POPUP,
    popupCommand,
    popupSubmenu,
    PROJECT_BUDGET_MS,
    PROJECT_OPEN_TIMEOUT_MS,
    projectItem,
    READY_STATE,
    runFromMenu,
    SELECT_ALL_CHORD,
    showDockTab,
    STEP_UP_CHORD,
    TRUE_TEXT,
    waitForPageState,
} from "./editorSmokeSteps";
import {
    ANIMATED_SCENE_FILE,
    ANIMATED_SCENE_TEXT,
    ANIMATION_SHEET_FILE,
    ANIMATION_SHEET_TEXT,
    ASEPRITE_ANIMATION_FILE,
    ASEPRITE_CLIP,
    ASEPRITE_JSON_FILE,
    ASEPRITE_JSON_TEXT,
    ASEPRITE_SHEET_FILE,
    chooseAnimatorClip,
    INSPECTOR_SPRITE_STAGE,
    inspectorClipRow,
    previewAnimationFiles,
    SPRITE_ANIMATION_CLIPS,
    SPRITE_ANIMATION_FILE,
    spriteAnimationText,
    TEXT_ANIMATION_FILE,
    TEXT_ANIMATION_TEXT,
    waitForSettledReload,
} from "./animationSmokeSteps";

interface SmokeProject {
    readonly folder: string;
    readonly name: string;
}

const START_STATE = "start";
const OPEN_PROJECT_BUTTON = hookSelector(START_ACTION_HOOK, "open");
const CREATE_PROJECT_BUTTON = hookSelector(START_MESSAGE_ACTION_HOOK, "createProject");
const RECENT_PROJECTS = hookSelector(RECENT_PROJECT_HOOK);
const SMOKE_PROJECT_NAME = "Smoke Project";
const BROKEN_PREFAB_FILE = "Broken.prefab.json";
const BROKEN_PREFAB_TEXT = "{\"format\": \"jsengine-scene\", \"entities\": [";
const FAILED_LOAD_TEXT = "\"loadScene\" failed";
const STACK_FRAME = /^\s*at /m;
const CREATE_SUBMENU = "create";
const DATA_ASSET_SUBMENU = "createDataAsset";
const PATH_SEPARATORS = /[\\/]+/g;
const NORMALIZED_SEPARATOR = "/";
const CREATED_ASSETS: readonly {readonly command: string, readonly name: string, readonly path: string}[] = [
    {command: "assets.createFolder", name: "Smoke Folder", path: "Smoke Folder"},
    {command: "assets.createScene", name: "Smoke Scene", path: "Smoke Scene.scene.json"},
    {command: "assets.createPrefab", name: "Smoke Prefab", path: "Smoke Prefab.prefab.json"},
];
const CREATED_DATA_ASSET_NAME = "Smoke Data";
const CREATED_DATA_ASSET_PATH = "Smoke Data.asset.json";
const CREATED_SCRIPT_NAME = "SmokeSpin";
const SCRIPT_EXTENSION = ".ts";
const ADDABLE_RESOURCE_CANDIDATES: readonly string[] = ["PhysicsSettings", "NetworkSettings", "GamepadSettings"];
const RESOURCE_CHOICES = `${CHOICE_POPUP} ${hookSelector(CHOICE_VALUE_HOOK)}`;
const RESOURCE_CHOICE_VALUES_SCRIPT = `[...document.querySelectorAll(${JSON.stringify(RESOURCE_CHOICES)})].map(item => item.getAttribute(${JSON.stringify(CHOICE_VALUE_HOOK)}))`;

function samePath(a: string, b: string): boolean {
    const normalized = (path: string): string => path.replace(PATH_SEPARATORS, NORMALIZED_SEPARATOR).toLowerCase();
    return normalized(a) === normalized(b);
}

async function answerTextPrompt(ui: SmokeUi, text: string): Promise<void> {
    const input = `${modal("text")} ${hookSelector(MODAL_INPUT_HOOK)}`;
    await ui.waitForVisible(modal("text"), "the name prompt");
    await ui.waitForFocus(input, "the name prompt's field");
    await ui.press(SELECT_ALL_CHORD);
    await ui.type(text);
    await ui.press(ENTER_CHORD);
    await ui.waitForNone(modal("text"), "the name prompt");
}

function settingsResource(typeName: string): string {
    return `${dockPanel("settings")} ${hookSelector(SETTINGS_RESOURCE_HOOK, typeName)}`;
}

function settingsAction(action: SettingsAction): string {
    return `${dockPanel("settings")} ${hookSelector(SETTINGS_ACTION_HOOK, action)}`;
}

async function addSettingsResource(ui: SmokeUi, candidates: readonly string[]): Promise<string> {
    await ui.click(settingsAction("add"), "the Settings panel's Add Resource button");
    await ui.waitForVisible(CHOICE_POPUP, "the resource chooser");
    await ui.waitFor("the resource chooser to list resources", async () => await ui.visibleCount(RESOURCE_CHOICES) > 0);
    const offered = await ui.read<string[]>(RESOURCE_CHOICE_VALUES_SCRIPT);
    const typeName = candidates.find(candidate => offered.includes(candidate));
    if (typeName === undefined) throw new SmokeFailure(`the resource chooser offers none of ${candidates.join(", ")}; it offers ${offered.join(", ")}`);
    await ui.click(`${CHOICE_POPUP} ${hookSelector(CHOICE_VALUE_HOOK, typeName)}`, `${typeName} in the resource chooser`);
    await ui.waitForVisible(settingsResource(typeName), `the added ${typeName} resource`);
    return typeName;
}

async function savedSceneResourceNames(host: SmokeHost, path: string): Promise<readonly string[]> {
    try {
        const document = JSON.parse(await host.readTextFile(path)) as {readonly resources?: object};
        return Object.keys(document.resources ?? {});
    } catch {
        return [];
    }
}

export function projectFlows(): SmokeFlow[] {
    let project: SmokeProject | undefined;
    const created = (): SmokeProject => {
        if (project === undefined) throw new Error("no smoke project was created");
        return project;
    };
    const closeProject = async (ui: SmokeUi): Promise<void> => {
        await runFromMenu(ui, "file", COMMANDS.closeProject);
        await waitForPageState(ui, START_STATE, PROJECT_OPEN_TIMEOUT_MS);
    };
    const waitForProject = async (ui: SmokeUi, name: string): Promise<void> => {
        await waitForPageState(ui, READY_STATE, PROJECT_OPEN_TIMEOUT_MS);
        await ui.waitFor(`the editor title to name ${name}`, async () => (await ui.text(EDITOR_TITLE) ?? "").includes(name));
    };
    const newProject: SmokeFlow = {
        name: "newProject",
        budgetMs: PROJECT_BUDGET_MS,
        async run({ui, host}) {
            const folder = await host.createTempFolder();
            await closeProject(ui);
            host.answerFolderPick(folder);
            await ui.click(OPEN_PROJECT_BUTTON, "the start screen's Open project button");
            await ui.click(CREATE_PROJECT_BUTTON, "Create project here");
            await answerTextPrompt(ui, SMOKE_PROJECT_NAME);
            await waitForProject(ui, SMOKE_PROJECT_NAME);
            ui.expect(await host.fileExists(join(folder, PROJECT_MANIFEST_FILE)), `${PROJECT_MANIFEST_FILE} was not written to ${folder}`);
            project = {folder, name: SMOKE_PROJECT_NAME};
        },
    };
    const createMenu: SmokeFlow = {
        name: "createMenu",
        requires: [newProject.name],
        budgetMs: PROJECT_BUDGET_MS,
        async run({ui, host, note}) {
            const {folder} = created();
            await showDockTab(ui, "project");
            for (const asset of CREATED_ASSETS) {
                await runFromMenu(ui, "assets", asset.command, [CREATE_SUBMENU]);
                await answerTextPrompt(ui, asset.name);
                await ui.waitForVisible(projectItem(asset.path), `${asset.path} in the Project panel`);
                ui.expect(await host.fileExists(join(folder, asset.path)), `${asset.path} was not written to disk`);
            }
            await openMenu(ui, "assets");
            await ui.click(popupSubmenu(CREATE_SUBMENU), "the create submenu");
            const dataAssetSubmenu = popupSubmenu(DATA_ASSET_SUBMENU);
            await ui.waitForVisible(dataAssetSubmenu, "the data asset submenu");
            if (await ui.attribute(dataAssetSubmenu, DISABLED_ATTRIBUTE) !== null) {
                note("the new project's code registers no resource type, so Create > Data Asset was not offered");
                await closeMenus(ui);
            } else {
                await ui.click(dataAssetSubmenu, "the data asset submenu");
                await ui.click(popupCommand(COMMANDS.createDataAsset), "the first data asset type");
                await ui.waitForNone(POPUP, "the popup menu");
                await answerTextPrompt(ui, CREATED_DATA_ASSET_NAME);
                const opened = `${dockPanel("assets")} ${hookSelector(DATA_ASSET_HOOK, CREATED_DATA_ASSET_PATH)}`;
                await ui.waitForAttribute(dockTab("assets"), ARIA_SELECTED, TRUE_TEXT, "the data assets tab showing the new asset");
                await ui.waitForAttribute(opened, ARIA_SELECTED, TRUE_TEXT, `${CREATED_DATA_ASSET_PATH} in the Data Assets panel`);
                ui.expect(await host.fileExists(join(folder, CREATED_DATA_ASSET_PATH)), `${CREATED_DATA_ASSET_PATH} was not written to disk`);
                await showDockTab(ui, "project");
                await ui.waitForVisible(projectItem(CREATED_DATA_ASSET_PATH), `${CREATED_DATA_ASSET_PATH} in the Project panel`);
            }
            const scripts = `${dockPanel("project")} ${hookSelector(PROJECT_ITEM_HOOK)}[${PROJECT_ITEM_HOOK}$="${SCRIPT_EXTENSION}"]`;
            const scriptsBefore = await ui.visibleCount(scripts);
            await runFromMenu(ui, "assets", COMMANDS.createScript, [CREATE_SUBMENU]);
            await answerTextPrompt(ui, CREATED_SCRIPT_NAME);
            await ui.waitForCount(scripts, scriptsBefore + 1, "scripts in the Project panel");
        },
    };
    const consoleStacks: SmokeFlow = {
        name: "consoleStacks",
        requires: [newProject.name],
        async run({ui, host}) {
            const {folder} = created();
            const errors = `${dockPanel("console")} ${hookSelector(CONSOLE_ENTRY_HOOK, "error")}`;
            const expander = `${errors} ${hookSelector(CONSOLE_EXPANDER_HOOK)}`;
            const stack = `${errors} ${hookSelector(CONSOLE_STACK_HOOK)}`;
            await showDockTab(ui, "console");
            await ui.click(`${dockPanel("console")} ${hookSelector(CONSOLE_ACTION_HOOK, "clear")}`, "the console's Clear button");
            await ui.waitForCount(errors, 0, "console errors after Clear");
            await host.writeFile(join(folder, BROKEN_PREFAB_FILE), BROKEN_PREFAB_TEXT);
            await showDockTab(ui, "project");
            await ui.waitForVisible(projectItem(BROKEN_PREFAB_FILE), `${BROKEN_PREFAB_FILE} in the Project panel`);
            await ui.rightClick(projectItem(BROKEN_PREFAB_FILE), BROKEN_PREFAB_FILE);
            await ui.click(popupCommand(COMMANDS.openAsset), "Open in the file's context menu");
            await showDockTab(ui, "console");
            await ui.waitForCount(errors, 1, "console errors from opening the broken prefab");
            ui.expect(((await ui.text(errors)) ?? "").includes(FAILED_LOAD_TEXT), `the console error does not report the failed load: ${(await ui.text(errors)) ?? ""}`);
            await ui.waitForVisible(expander, "the error's stack expander");
            await ui.waitForNone(stack, "an expanded stack trace");
            await ui.click(expander, "the error's stack expander");
            await ui.waitForAttribute(expander, ARIA_EXPANDED, TRUE_TEXT, "the stack expander");
            await ui.waitFor("the stack trace to show frames", async () => STACK_FRAME.test((await ui.text(stack)) ?? ""));
            await ui.click(expander, "the error's stack expander");
            await ui.waitForNone(stack, "the collapsed stack trace");
        },
    };
    const animationAssets: SmokeFlow = {
        name: "animationAssets",
        requires: [newProject.name],
        budgetMs: PROJECT_BUDGET_MS,
        async run({ui, host}) {
            const {folder} = created();
            const entries = `${dockPanel("console")} ${hookSelector(CONSOLE_ENTRY_HOOK)}`;
            await showDockTab(ui, "console");
            await ui.click(`${dockPanel("console")} ${hookSelector(CONSOLE_ACTION_HOOK, "clear")}`, "the console's Clear button");
            await ui.waitForCount(entries, 0, "console entries after Clear");
            await host.writeFile(join(folder, ANIMATION_SHEET_FILE), ANIMATION_SHEET_TEXT);
            await host.writeFile(join(folder, SPRITE_ANIMATION_FILE), spriteAnimationText(SPRITE_ANIMATION_CLIPS));
            await host.writeFile(join(folder, TEXT_ANIMATION_FILE), TEXT_ANIMATION_TEXT);
            await host.writeFile(join(folder, ANIMATED_SCENE_FILE), ANIMATED_SCENE_TEXT);
            await waitForSettledReload(ui, entries);
            await showDockTab(ui, "project");
            for (const file of [SPRITE_ANIMATION_FILE, TEXT_ANIMATION_FILE, ANIMATED_SCENE_FILE]) await ui.waitForVisible(projectItem(file), `${file} in the Project panel`);
            await previewAnimationFiles(ui);
            await chooseAnimatorClip(ui, host, folder);
        },
    };
    const asepriteImport: SmokeFlow = {
        name: "asepriteImport",
        requires: [newProject.name],
        budgetMs: PROJECT_BUDGET_MS,
        async run({ui, host}) {
            const {folder} = created();
            await host.writeFile(join(folder, ASEPRITE_SHEET_FILE), ANIMATION_SHEET_TEXT);
            await host.writeFile(join(folder, ASEPRITE_JSON_FILE), ASEPRITE_JSON_TEXT);
            await showDockTab(ui, "project");
            await ui.waitForVisible(projectItem(ASEPRITE_JSON_FILE), `${ASEPRITE_JSON_FILE} in the Project panel`);
            await ui.rightClick(projectItem(ASEPRITE_JSON_FILE), ASEPRITE_JSON_FILE);
            await ui.click(popupCommand(COMMANDS.importAseprite), "Import Aseprite Animation in the JSON's context menu");
            await ui.waitForNone(POPUP, "the popup menu");
            await ui.waitForAttribute(projectItem(ASEPRITE_ANIMATION_FILE), ARIA_SELECTED, TRUE_TEXT, `the imported ${ASEPRITE_ANIMATION_FILE} in the Project panel`);
            ui.expect(await host.fileExists(join(folder, ASEPRITE_ANIMATION_FILE)), `${ASEPRITE_ANIMATION_FILE} was not written to ${folder}`);
            await ui.waitForVisible(INSPECTOR_SPRITE_STAGE, "the imported animation's preview in the inspector");
            await ui.waitForVisible(inspectorClipRow(ASEPRITE_CLIP), `the imported ${ASEPRITE_CLIP} clip row`);
        },
    };
    const settingsResources: SmokeFlow = {
        name: "settingsResources",
        requires: [newProject.name],
        budgetMs: PROJECT_BUDGET_MS,
        async run({ui, host}) {
            const {folder, name} = created();
            await showDockTab(ui, "settings");
            const kept = await addSettingsResource(ui, ADDABLE_RESOURCE_CANDIDATES);
            const removed = await addSettingsResource(ui, ADDABLE_RESOURCE_CANDIDATES.filter(candidate => candidate !== kept));
            const field = `${settingsResource(kept)} ${ENABLED_NUMBER_FIELD}`;
            const valueScript = `document.querySelector(${JSON.stringify(field)})?.value ?? null`;
            const fieldValue = (): Promise<string | null> => ui.read<string | null>(valueScript);
            const added = await fieldValue();
            await ui.click(field, `the first number field of ${kept}`);
            await ui.waitForFocus(field, `the first number field of ${kept}`);
            await ui.press(STEP_UP_CHORD);
            await ui.waitFor(`the ${kept} field to step up`, async () => await fieldValue() !== added);
            const stepped = await fieldValue();
            await runFromMenu(ui, "edit", COMMANDS.undo);
            await ui.waitFor(`Undo to restore the ${kept} field`, async () => await fieldValue() === added);
            await runFromMenu(ui, "edit", COMMANDS.redo);
            await ui.waitFor(`Redo to step the ${kept} field again`, async () => await fieldValue() === stepped);
            await ui.click(`${settingsResource(removed)} ${hookSelector(SETTINGS_ACTION_HOOK, "remove" satisfies SettingsAction)}`, `the Remove button of ${removed}`);
            await ui.waitForNone(settingsResource(removed), `the removed ${removed} resource`);
            await runFromMenu(ui, "file", COMMANDS.save);
            const scenePath = join(folder, STARTER_SCENE_FILE);
            await ui.waitFor(`${STARTER_SCENE_FILE} to save ${kept} without ${removed}`, async () => {
                const saved = await savedSceneResourceNames(host, scenePath);
                return saved.includes(kept) && !saved.includes(removed);
            });
            await closeProject(ui);
            await ui.waitForVisible(RECENT_PROJECTS, "the recent projects list");
            await ui.click(RECENT_PROJECTS, "the most recent project");
            await waitForProject(ui, name);
            await showDockTab(ui, "settings");
            await ui.waitFor(`the reopened ${kept} field to show the saved value ${String(stepped)}`, async () => await fieldValue() === stepped);
            ui.expect(await ui.visibleCount(settingsResource(removed)) === 0, `${removed} is back after reopening the project`);
        },
    };
    const openProject: SmokeFlow = {
        name: "openProject",
        requires: [newProject.name],
        budgetMs: PROJECT_BUDGET_MS,
        async run({ui, host}) {
            const {folder, name} = created();
            await closeProject(ui);
            await ui.waitForVisible(RECENT_PROJECTS, "the recent projects list");
            const recent = await ui.attribute(RECENT_PROJECTS, RECENT_PROJECT_HOOK);
            ui.expect(recent !== null && samePath(recent, folder), `the most recent project is ${String(recent)}, not ${folder}`);
            await ui.click(RECENT_PROJECTS, "the most recent project");
            await waitForProject(ui, name);
            await closeProject(ui);
            host.answerFolderPick(folder);
            await ui.click(OPEN_PROJECT_BUTTON, "the start screen's Open project button");
            await waitForProject(ui, name);
        },
    };
    return [newProject, createMenu, consoleStacks, animationAssets, asepriteImport, settingsResources, openProject];
}
