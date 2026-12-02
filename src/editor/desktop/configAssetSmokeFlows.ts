import {join} from "path";
import {
    CONSOLE_ENTRY_HOOK,
    DATA_ASSET_FIELDS_HOOK,
    DATA_ASSET_HOOK,
    hookSelector,
    MODAL_INPUT_HOOK,
    SCHEMA_ACTION_HOOK,
    SCHEMA_KEY_HOOK,
} from "../project/editorUiHooks";
import type {SchemaAction} from "../project/editorUiHooks";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import type {SmokeFlow, SmokeHost} from "./smokeFlows";
import type {SmokeUi} from "./smokeUi";
import {
    answerTextPrompt,
    ARIA_SELECTED,
    COMMANDS,
    dockPanel,
    dockTab,
    ENABLED_NUMBER_FIELD,
    ENTER_CHORD,
    modal,
    PROJECT_BUDGET_MS,
    PROJECT_OPEN_TIMEOUT_MS,
    runFromMenu,
    SELECT_ALL_CHORD,
    showDockTab,
    TRUE_TEXT,
} from "./editorSmokeSteps";

export interface SmokeProject {
    readonly folder: string;
    readonly name: string;
}

const CREATE_SUBMENU = "create";
const CONFIG_ASSET_TYPE = "SmokeConfig";
const CONFIG_ASSET_PATH = "assets/smokeConfig.asset.json";
const CONFIG_ASSET_KEY = "speed";
const CONFIG_PATH_PROMPT_TITLE = `New ${CONFIG_ASSET_TYPE} config asset`;
const GENERATED_CONFIG_FILE = "generated/config.ts";
const GENERATED_CONFIG_DECLARATIONS: readonly string[] = [`export class ${CONFIG_ASSET_TYPE} extends Resource {`, `public ${CONFIG_ASSET_KEY}: number = 0;`];
const ARIA_LABEL = "aria-label";
const CONFIG_RULES_FILE = "smokeRules.ts";
const CONFIG_RULES_SCRIPT = `import type {${CONFIG_ASSET_TYPE}} from "./generated/config";\n\nexport function smokeSpeed(config: ${CONFIG_ASSET_TYPE}): number {\n    return config.${CONFIG_ASSET_KEY};\n}\n`;
const REMOVED_KEY_DIAGNOSTIC = `${CONFIG_RULES_FILE}:4:19 Property '${CONFIG_ASSET_KEY}' does not exist on type '${CONFIG_ASSET_TYPE}'.`;
const TYPE_ERRORS_STATUS_PREFIX = "The game code has type errors";
const STATUS_SELECTOR = "output.toolbar-status";
const STATUS_TEXT_SCRIPT = `document.querySelector(${JSON.stringify(STATUS_SELECTOR)})?.textContent ?? ""`;
const STATUS_PROBE_PROPERTY = "__smokeStatusTexts";
const RECORD_STATUS_SCRIPT = `(() => {
    const status = document.querySelector(${JSON.stringify(STATUS_SELECTOR)});
    const text = Object.getOwnPropertyDescriptor(Node.prototype, "textContent");
    window.${STATUS_PROBE_PROPERTY} = [];
    Object.defineProperty(status, "textContent", {
        configurable: true,
        get() { return text.get.call(this); },
        set(value) { window.${STATUS_PROBE_PROPERTY}.push(String(value)); text.set.call(this, value); },
    });
    return true;
})()`;
const RECORDED_STATUS_SCRIPT = `(window.${STATUS_PROBE_PROPERTY} ?? [])`;
const CONSOLE_ERRORS = `${dockPanel("console")} ${hookSelector(CONSOLE_ENTRY_HOOK, "error")}`;

async function answerChainedTextPrompt(ui: SmokeUi, text: string, nextTitle: string): Promise<void> {
    const input = `${modal("text")} ${hookSelector(MODAL_INPUT_HOOK)}`;
    await ui.waitForVisible(modal("text"), "the first prompt");
    await ui.waitForFocus(input, "the first prompt's field");
    await ui.press(SELECT_ALL_CHORD);
    await ui.type(text);
    await ui.press(ENTER_CHORD);
    await ui.waitForAttribute(modal("text"), ARIA_LABEL, nextTitle, "the next prompt");
}

async function answerSchemaKeyPrompt(ui: SmokeUi, key: string): Promise<void> {
    const input = `${modal("schemaKey")} ${hookSelector(MODAL_INPUT_HOOK)}`;
    await ui.waitForVisible(modal("schemaKey"), "the schema key dialog");
    await ui.waitForFocus(input, "the schema key dialog's name field");
    await ui.type(key);
    await ui.press(ENTER_CHORD);
    await ui.waitForNone(modal("schemaKey"), "the schema key dialog");
}

function schemaAction(action: SchemaAction, keyPath: string): string {
    return `${dockPanel("assets")} ${hookSelector(SCHEMA_ACTION_HOOK, action)}${hookSelector(SCHEMA_KEY_HOOK, keyPath)}`;
}

async function fileHolds(host: SmokeHost, path: string, texts: readonly string[]): Promise<boolean> {
    try {
        const text = await host.readTextFile(path);
        return texts.every(each => text.includes(each));
    } catch {
        return false;
    }
}

export function configAssetFlows(created: () => SmokeProject, projectFlowName: string): SmokeFlow[] {
    const configAssets: SmokeFlow = {
        name: "configAssets",
        requires: [projectFlowName],
        budgetMs: PROJECT_BUDGET_MS,
        async run({ui, host}) {
            const {folder} = created();
            await showDockTab(ui, "project");
            await runFromMenu(ui, "assets", COMMANDS.createConfigAsset, [CREATE_SUBMENU]);
            await answerChainedTextPrompt(ui, CONFIG_ASSET_TYPE, CONFIG_PATH_PROMPT_TITLE);
            await answerTextPrompt(ui, CONFIG_ASSET_PATH);
            await ui.waitForAttribute(dockTab("assets"), ARIA_SELECTED, TRUE_TEXT, "the data assets tab showing the new config asset");
            await ui.waitForAttribute(`${dockPanel("assets")} ${hookSelector(DATA_ASSET_HOOK, CONFIG_ASSET_PATH)}`, ARIA_SELECTED, TRUE_TEXT, `${CONFIG_ASSET_PATH} in the Data Assets panel`);
            const binding = JSON.stringify({type: CONFIG_ASSET_TYPE, path: CONFIG_ASSET_PATH});
            const manifest = JSON.parse(await host.readTextFile(join(folder, PROJECT_MANIFEST_FILE))) as {readonly resources?: readonly object[]};
            ui.expect((manifest.resources ?? []).some(each => JSON.stringify(each) === binding), `${PROJECT_MANIFEST_FILE} does not bind ${binding}`);
            await ui.click(schemaAction("addKey", "schema"), "the schema's Add Key button");
            await answerSchemaKeyPrompt(ui, CONFIG_ASSET_KEY);
            await ui.waitForVisible(`${dockPanel("assets")} ${hookSelector(SCHEMA_KEY_HOOK, `schema.${CONFIG_ASSET_KEY}`)}`, `the ${CONFIG_ASSET_KEY} row in the Schema section`);
            const asset = JSON.parse(await host.readTextFile(join(folder, CONFIG_ASSET_PATH))) as {readonly schema?: object, readonly fields?: object};
            ui.expect(JSON.stringify([asset.schema, asset.fields]) === JSON.stringify([{[CONFIG_ASSET_KEY]: "number"}, {[CONFIG_ASSET_KEY]: 0}]), `${CONFIG_ASSET_PATH} holds ${JSON.stringify(asset)}`);
            await ui.waitFor(`${GENERATED_CONFIG_FILE} to declare ${CONFIG_ASSET_TYPE}.${CONFIG_ASSET_KEY}`, () => fileHolds(host, join(folder, GENERATED_CONFIG_FILE), GENERATED_CONFIG_DECLARATIONS), PROJECT_OPEN_TIMEOUT_MS);
            const valueField = `${dockPanel("assets")} ${hookSelector(DATA_ASSET_FIELDS_HOOK, CONFIG_ASSET_PATH)} ${ENABLED_NUMBER_FIELD}`;
            await ui.waitForVisible(valueField, `the ${CONFIG_ASSET_TYPE}.${CONFIG_ASSET_KEY} value field once the rebuilt game registers ${CONFIG_ASSET_TYPE}`, PROJECT_OPEN_TIMEOUT_MS);
        },
    };
    const configKeyDiagnostics: SmokeFlow = {
        name: "configKeyDiagnostics",
        requires: [configAssets.name],
        budgetMs: PROJECT_BUDGET_MS,
        async run({ui, host}) {
            const {folder} = created();
            const statusText = (): Promise<string> => ui.read<string>(STATUS_TEXT_SCRIPT);
            await host.writeFile(join(folder, CONFIG_RULES_FILE), CONFIG_RULES_SCRIPT);
            await showDockTab(ui, "assets");
            await ui.click(`${dockPanel("assets")} ${hookSelector(DATA_ASSET_HOOK, CONFIG_ASSET_PATH)}`, `${CONFIG_ASSET_PATH} in the Data Assets panel`);
            await ui.read<boolean>(RECORD_STATUS_SCRIPT);
            await ui.click(schemaAction("removeKey", `schema.${CONFIG_ASSET_KEY}`), `the Remove button of schema.${CONFIG_ASSET_KEY}`);
            await ui.waitForNone(schemaAction("removeKey", `schema.${CONFIG_ASSET_KEY}`), `the removed ${CONFIG_ASSET_KEY} row`);
            const noticed = async (): Promise<boolean> => (await ui.read<string[]>(RECORDED_STATUS_SCRIPT)).some(text => text.startsWith(TYPE_ERRORS_STATUS_PREFIX) && text.includes(REMOVED_KEY_DIAGNOSTIC));
            await ui.waitFor(`the type errors notice naming ${REMOVED_KEY_DIAGNOSTIC}`, noticed, PROJECT_OPEN_TIMEOUT_MS);
            await showDockTab(ui, "console");
            await ui.waitFor(`a console error ${REMOVED_KEY_DIAGNOSTIC}`, async () => (await ui.texts(CONSOLE_ERRORS)).some(text => text.includes(REMOVED_KEY_DIAGNOSTIC)), PROJECT_OPEN_TIMEOUT_MS);
            await runFromMenu(ui, "edit", COMMANDS.undo);
            await ui.waitFor("the type errors notice to clear after Undo restores the key", async () => !(await statusText()).startsWith(TYPE_ERRORS_STATUS_PREFIX), PROJECT_OPEN_TIMEOUT_MS);
        },
    };
    return [configAssets, configKeyDiagnostics];
}
