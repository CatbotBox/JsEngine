import {
    hookSelector,
    INPUT_MAP_ACTION_HOOK,
    INPUT_MAP_ADD_HOOK,
    INPUT_MAP_BINDING_HOOK,
    INPUT_MAP_CREATE_HOOK,
    INPUT_MAP_PATH_HOOK,
    PROJECT_SETTINGS_ACTION_HOOK,
    PROJECT_SETTINGS_TAB_HOOK,
} from "../project/editorUiHooks";
import type {InputMapAddKind, ProjectSettingsAction} from "../project/editorUiHooks";
import {PROJECT_API_PREFIX, PROJECT_QUERY_PARAMETER, projectApiUrl, projectFileRoute} from "../project/projectServerApi";
import {DEFAULT_GAMEPAD_AXIS_THRESHOLD} from "../../engine/input/inputMap";
import type {SmokeFlow} from "./smokeFlows";
import type {SmokeUi} from "./smokeUi";
import {chooseOptionScript, COMMANDS, DISABLED_ATTRIBUTE, runFromMenu} from "./editorSmokeSteps";
import {PROJECT_SETTINGS} from "./viewportSmokeSteps";

const INPUT_MAP_TAB = "inputMap";
const FIRST_INPUT_ACTION = 0;
const BOUND_PAD_BUTTON = "South";
const BOUND_PAD_STICK = {axis: "LeftX", direction: "Positive", text: "Pad LeftX+"} as const;
const GENERATED_FOLDER_PREFIX = "generated/";
const INPUT_MAP_BUDGET_MS = 300_000;
const GENERATE_TIMEOUT_MS = 90_000;
const GAMEPAD_SYSTEMS_SPREAD = "...GAMEPAD_SYSTEMS,";

function projectApiScript(body: string): string {
    return `(async () => {
        const project = new URLSearchParams(location.search).get(${JSON.stringify(PROJECT_QUERY_PARAMETER)}) ?? "";
        const opened = await fetch(${JSON.stringify(projectApiUrl("open"))}, {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({path: project})});
        if (!opened.ok) throw new Error("the project server did not open " + project + ": " + opened.status);
        const projectBase = ${JSON.stringify(PROJECT_API_PREFIX)} + encodeURIComponent((await opened.json()).id) + "/";
        const request = async (route, init = {}) => {
            const response = await fetch(projectBase + route, {cache: "no-store", ...init});
            if (!response.ok) throw new Error(route + " answered " + response.status + ": " + await response.text());
            return response;
        };
        ${body}
    })()`;
}

function projectFileRouteText(path: string): string {
    return JSON.stringify(`file/${projectFileRoute(path)}`);
}

function readProjectFileBytesScript(path: string): string {
    return projectApiScript(`return [...new Uint8Array(await (await request(${projectFileRouteText(path)})).arrayBuffer())];`);
}

function readProjectFileTextScript(path: string): string {
    return projectApiScript(`return await (await request(${projectFileRouteText(path)})).text();`);
}

function writeProjectFileBytesScript(path: string, bytes: readonly number[]): string {
    return projectApiScript(`await request(${projectFileRouteText(path)}, {method: "PUT", headers: {"Content-Type": "application/octet-stream"}, body: new Uint8Array(${JSON.stringify(bytes)})}); return true;`);
}

function generatedTextsScript(): string {
    return projectApiScript(`
        const entries = await (await request("files")).json();
        const paths = entries.filter(entry => entry.kind === "file" && entry.path.startsWith(${JSON.stringify(GENERATED_FOLDER_PREFIX)})).map(entry => entry.path).sort();
        const texts = {};
        for (const path of paths) texts[path] = (await (await request("file/" + path.split("/").map(encodeURIComponent).join("/"))).text()).replace(/\\r\\n/g, "\\n");
        return texts;
    `);
}

function sameTextsByPath(a: Readonly<Record<string, string>>, b: Readonly<Record<string, string>>): boolean {
    const paths = Object.keys(a);
    return paths.length === Object.keys(b).length && paths.every(path => a[path] === b[path]);
}

function inputMapActionPart(selector: string): string {
    return `${PROJECT_SETTINGS} ${hookSelector(INPUT_MAP_ACTION_HOOK, FIRST_INPUT_ACTION)} ${selector}`;
}

async function addBindingThrough(ui: SmokeUi, kind: InputMapAddKind, value: string, chip: string): Promise<void> {
    const select = inputMapActionPart(hookSelector(INPUT_MAP_ADD_HOOK, kind));
    await ui.waitForVisible(select, `the first action's ${kind} select`);
    ui.expect(await ui.read<boolean>(chooseOptionScript(select, value)), `the ${kind} select has no ${value} option`);
    await ui.waitForVisible(inputMapActionPart(hookSelector(INPUT_MAP_BINDING_HOOK, chip)), `the ${chip} binding on the first action`);
}

function savedPadBindingsProblem(text: string): string | undefined {
    const action = (JSON.parse(text) as {fields?: {actions?: {gamepadButtons?: unknown, gamepadAxes?: unknown}[]}}).fields?.actions?.[FIRST_INPUT_ACTION];
    const buttons = action?.gamepadButtons;
    const axes = action?.gamepadAxes;
    if (!Array.isArray(buttons) || !buttons.includes(BOUND_PAD_BUTTON)) return `the first action's gamepadButtons are ${JSON.stringify(buttons)}, without ${BOUND_PAD_BUTTON}`;
    const boundAxis = Array.isArray(axes) && axes.some(axis => JSON.stringify(axis) === JSON.stringify({axis: BOUND_PAD_STICK.axis, direction: BOUND_PAD_STICK.direction, threshold: DEFAULT_GAMEPAD_AXIS_THRESHOLD}));
    return boundAxis ? undefined : `the first action's gamepadAxes are ${JSON.stringify(axes)}, without ${BOUND_PAD_STICK.text}`;
}

export const inputMapGamepadFlow: SmokeFlow = {
    name: "inputMapGamepad",
    budgetMs: INPUT_MAP_BUDGET_MS,
    async run({ui, note}) {
        const save = `${PROJECT_SETTINGS} ${hookSelector(PROJECT_SETTINGS_ACTION_HOOK, "save" satisfies ProjectSettingsAction)}`;
        const close = `${PROJECT_SETTINGS} ${hookSelector(PROJECT_SETTINGS_ACTION_HOOK, "close" satisfies ProjectSettingsAction)}`;
        const pathLabel = `${PROJECT_SETTINGS} ${hookSelector(INPUT_MAP_PATH_HOOK)}`;
        await runFromMenu(ui, "file", COMMANDS.projectSettings);
        await ui.waitForVisible(PROJECT_SETTINGS, "the Project Settings window");
        await ui.click(`${PROJECT_SETTINGS} ${hookSelector(PROJECT_SETTINGS_TAB_HOOK, INPUT_MAP_TAB)}`, "the Input Map tab");
        const createButton = `${PROJECT_SETTINGS} ${hookSelector(INPUT_MAP_CREATE_HOOK)}`;
        await ui.waitFor("the Input Map tab to show the input map's path or its Create button", async () => await ui.isVisible(pathLabel) || await ui.isVisible(createButton));
        if (await ui.isVisible(createButton)) {
            note(`the project has no input map; the Input Map tab offers to create ${await ui.attribute(createButton, INPUT_MAP_CREATE_HOOK)}`);
            await ui.click(close, "the Project Settings Close button");
            await ui.waitForNone(PROJECT_SETTINGS, "the Project Settings window");
            return;
        }
        await ui.waitForVisible(`${PROJECT_SETTINGS} ${hookSelector(INPUT_MAP_ACTION_HOOK, FIRST_INPUT_ACTION)}`, "the first input action");
        const path = await ui.attribute(pathLabel, INPUT_MAP_PATH_HOOK) ?? ui.fail("the Input Map tab names no input map file");
        const original = await ui.read<number[]>(readProjectFileBytesScript(path));
        const generatedBefore = await ui.read<Record<string, string>>(generatedTextsScript());
        try {
            await addBindingThrough(ui, "padButton", BOUND_PAD_BUTTON, `Pad ${BOUND_PAD_BUTTON}`);
            await addBindingThrough(ui, "padStick", BOUND_PAD_STICK.text, BOUND_PAD_STICK.text);
            await ui.waitForAttribute(save, DISABLED_ATTRIBUTE, null, "the Save button");
            await ui.click(save, "the Project Settings Save button");
            await ui.waitFor("the input map to be saved", async () => await ui.attribute(save, DISABLED_ATTRIBUTE) !== null);
            const problem = savedPadBindingsProblem(await ui.read<string>(readProjectFileTextScript(path)));
            if (problem !== undefined) ui.fail(`${path} read back through the project server: ${problem}`);
            if (Object.values(generatedBefore).some(text => text.includes(GAMEPAD_SYSTEMS_SPREAD))) {
                note(`generated/ already brought the gamepad systems before pad bindings were saved to ${path}`);
            } else {
                const generatedChanged = await ui.waitFor("generated/ to pick up the pad bindings", async () => !sameTextsByPath(await ui.read<Record<string, string>>(generatedTextsScript()), generatedBefore), GENERATE_TIMEOUT_MS).then(() => true, () => false);
                note(generatedChanged ? `saving pad bindings to ${path} regenerated generated/` : `generated/ did not change within ${GENERATE_TIMEOUT_MS} ms of saving pad bindings to ${path}`);
            }
        } finally {
            await ui.read<boolean>(writeProjectFileBytesScript(path, original));
        }
        await ui.waitFor(`${path} to hold its original bytes again`, async () => JSON.stringify(await ui.read<number[]>(readProjectFileBytesScript(path))) === JSON.stringify(original));
        await ui.waitFor("generated/ to match the original input map again", async () => sameTextsByPath(await ui.read<Record<string, string>>(generatedTextsScript()), generatedBefore), GENERATE_TIMEOUT_MS);
        await ui.waitForNone(inputMapActionPart(hookSelector(INPUT_MAP_BINDING_HOOK, BOUND_PAD_STICK.text)), "the restored input map's first action without the pad stick binding");
        await ui.click(close, "the Project Settings Close button");
        await ui.waitForNone(PROJECT_SETTINGS, "the Project Settings window");
    },
};
