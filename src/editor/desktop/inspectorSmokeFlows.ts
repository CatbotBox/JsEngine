import {
    ADD_COMPONENT_CHOICE_HOOK,
    ADD_COMPONENT_HOOK,
    COMMAND_HOOK,
    CURVE_EDITOR_HOOK,
    CURVE_KEY_POINT_AXIS_SEPARATOR,
    CURVE_KEY_POINTS_HOOK,
    CURVE_KEY_POINTS_SEPARATOR,
    CURVE_PRESET_HOOK,
    DOCK_PANEL_HOOK,
    ENTITY_SYSTEM_HOOK,
    FIELD_INPUT_HOOK,
    HISTORY_STATE_HOOK,
    HISTORY_STEP_HOOK,
    hookSelector,
    INSPECTOR_COMPONENT_HOOK,
    INSPECTOR_FIELD_HOOK,
    SYSTEM_INSPECTOR_HOOK,
} from "../project/editorUiHooks";
import type {CurveEditorKind} from "../project/editorUiHooks";
import type {SmokeFlow} from "./smokeFlows";
import type {SmokeElementPoint, SmokeUi} from "./smokeUi";
import {
    ARIA_PRESSED,
    ARIA_SELECTED,
    chooseOptionScript,
    closeMenus,
    COMMANDS,
    createFromTemplate,
    DISABLED_ATTRIBUTE,
    dockPanel,
    ENTITY_ROWS,
    ENTITY_TEMPLATES,
    FALSE_TEXT,
    inputValuesScript,
    menuCommandEnabled,
    popupCommand,
    runFromMenu,
    sameTexts,
    SELECT_ALL_CHORD,
    SELECTED_ENTITY_ROWS,
    showDockTab,
    SPRITE_TEMPLATE,
    TAB_CHORD,
    TRUE_TEXT,
    undoCreation,
} from "./editorSmokeSteps";
import type {TemplateCommand} from "./editorSmokeSteps";

const TRANSFORM_SYSTEM_NAME = "LocalToWorldSystem";
const EMPTY_ENTITY_NAME = "Entity";
const TWEEN_TYPE = "TweenPosition";
const TWEEN_CURVE_TYPE = "TweenPositionCurve";
const TWEEN_TO_X_TEXT = "6";
const TWEEN_DURATION_MS_TEXT = "1500";
const CURVE_EASE = "Curve";
const LINEAR_EASE = "Linear";
const NUMBER_FIELD_INPUT = hookSelector(FIELD_INPUT_HOOK, "number");
const ADD_COMPONENT_CHOICES = `${hookSelector(DOCK_PANEL_HOOK, "inspector")} ${hookSelector(ADD_COMPONENT_CHOICE_HOOK)}`;
const CURVE_TWEEN_TYPE = "TweenSpriteTint";
const CURVE_COMPANION_TYPE = "TweenSpriteTintCurve";
const CURVE_FIELD_KEY = "curve";
const CURVE_FIELD_EDITOR: CurveEditorKind = "field";
const CURVE_PRESET = "Ease In";
const LINEAR_CURVE_KEY_NUMBERS: readonly number[] = [0, 0, 1, 1, 1, 1, 1, 1];
const EASE_IN_CURVE_KEY_NUMBERS: readonly number[] = [0, 0, 0, 0, 1, 1, 2, 2];
const LINEAR_CURVE_KEY_COUNT = 2;
const LAST_CURVE_KEY_VALUE_INDEX = 5;
const LINEAR_CURVE_END_VALUE = 1;
const CURVE_KEY_DRAG_DOWN_FRACTION = 0.3;
const MAX_CURVE_DRAG_END_FRACTION = 0.95;

async function createFirstOfferedTemplate(ui: SmokeUi, rowsBefore: number): Promise<TemplateCommand | undefined> {
    for (const template of ENTITY_TEMPLATES) {
        if (await menuCommandEnabled(ui, "entity", template.command)) {
            await createFromTemplate(ui, template, rowsBefore);
            return template;
        }
        await closeMenus(ui);
    }
    return undefined;
}

export const entitySystemsFlow: SmokeFlow = {
    name: "entitySystems",
    async run({ui, note}) {
        const rowsBefore = await ui.visibleCount(ENTITY_ROWS);
        const template = await createFirstOfferedTemplate(ui, rowsBefore);
        if (template === undefined) {
            note("this game offers no entity template, so no entity's systems were listed");
            return;
        }
        const row = entitySystemRow(TRANSFORM_SYSTEM_NAME);
        await runFromMenu(ui, "window", COMMANDS.showEntitySystems);
        await ui.waitForVisible(row, `${TRANSFORM_SYSTEM_NAME} among the systems acting on the new ${template.name}`);
        await ui.click(row, `the ${TRANSFORM_SYSTEM_NAME} row of the Entity Systems panel`);
        await ui.waitForAttribute(row, ARIA_SELECTED, TRUE_TEXT, `the selected ${TRANSFORM_SYSTEM_NAME} row`);
        ui.expect((await ui.texts(SELECTED_ENTITY_ROWS)).includes(template.name), `selecting ${TRANSFORM_SYSTEM_NAME} cleared the selected ${template.name}`);
        await showDockTab(ui, "inspector");
        await ui.waitForVisible(inspectedSystem(TRANSFORM_SYSTEM_NAME), `the inspector showing ${TRANSFORM_SYSTEM_NAME}`);
        await ui.click(SELECTED_ENTITY_ROWS, `the selected ${template.name} in the hierarchy`);
        await ui.waitForNone(inspectedSystem(TRANSFORM_SYSTEM_NAME), `the inspector to return to ${template.name} when it is selected again`);
        await undoCreation(ui, rowsBefore);
    },
};

function entitySystemRow(name: string): string {
    return `${dockPanel("entitySystems")} ${hookSelector(ENTITY_SYSTEM_HOOK, name)}`;
}

function inspectedSystem(name: string): string {
    return `${dockPanel("inspector")} ${hookSelector(SYSTEM_INSPECTOR_HOOK, name)}`;
}

function inspectorComponent(typeName: string): string {
    return `${dockPanel("inspector")} ${hookSelector(INSPECTOR_COMPONENT_HOOK, typeName)}`;
}

function inspectorField(typeName: string, key: string): string {
    return `${inspectorComponent(typeName)} ${hookSelector(INSPECTOR_FIELD_HOOK, key)}`;
}

function addComponentChoice(typeName: string): string {
    return `${dockPanel("inspector")} ${hookSelector(ADD_COMPONENT_CHOICE_HOOK, typeName)}`;
}

async function enterNumber(ui: SmokeUi, input: string, text: string, description: string): Promise<void> {
    await ui.click(input, description);
    await ui.waitForFocus(input, description);
    await ui.press(SELECT_ALL_CHORD);
    await ui.type(text);
    await ui.press(TAB_CHORD);
    await ui.waitFor(`${description} to show ${text}`, async () => Number((await ui.read<string[]>(inputValuesScript(input)))[0]) === Number(text));
}

async function chooseOption(ui: SmokeUi, select: string, value: string): Promise<void> {
    ui.expect(await ui.read<boolean>(chooseOptionScript(select, value)), `no ${select} to choose ${value} in`);
}

async function searchAddComponent(ui: SmokeUi, typeName: string): Promise<void> {
    await ui.click(`${dockPanel("inspector")} ${hookSelector(ADD_COMPONENT_HOOK)}`, "the inspector's Add Component button");
    await ui.waitFor("Add Component to list components", async () => await ui.visibleCount(ADD_COMPONENT_CHOICES) > 0);
    await ui.type(typeName);
    await ui.waitForVisible(addComponentChoice(typeName), `${typeName} in Add Component`);
}

async function chooseAddComponent(ui: SmokeUi, typeName: string): Promise<void> {
    await ui.click(addComponentChoice(typeName), `${typeName} in Add Component`);
    await ui.waitForVisible(inspectorComponent(typeName), `the ${typeName} component in the inspector`);
}

async function createTweenTarget(ui: SmokeUi, rowsBefore: number): Promise<string> {
    if (await menuCommandEnabled(ui, "entity", SPRITE_TEMPLATE.command)) {
        await createFromTemplate(ui, SPRITE_TEMPLATE, rowsBefore);
        return SPRITE_TEMPLATE.name;
    }
    await ui.click(popupCommand(COMMANDS.createEmpty), "Create Empty");
    await ui.waitForCount(ENTITY_ROWS, rowsBefore + 1, "hierarchy entity rows");
    await ui.waitFor(`the new ${EMPTY_ENTITY_NAME} to be selected in the hierarchy`, async () => (await ui.texts(SELECTED_ENTITY_ROWS)).includes(EMPTY_ENTITY_NAME));
    return EMPTY_ENTITY_NAME;
}

async function tweenPreviewFlowSteps(ui: SmokeUi, note: (text: string) => void): Promise<void> {
    const position = `${inspectorField("LocalPosition", "xyz")} ${NUMBER_FIELD_INPUT}`;
    const tweenTo = `${inspectorField(TWEEN_TYPE, "to")} ${NUMBER_FIELD_INPUT}`;
    const duration = `${inspectorField(TWEEN_TYPE, "durationMs")} ${NUMBER_FIELD_INPUT}`;
    const ease = `${inspectorField(TWEEN_TYPE, "ease")} select`;
    const preview = `${dockPanel("inspector")} ${hookSelector(COMMAND_HOOK, COMMANDS.previewTweens)}`;
    const positionTexts = async (): Promise<string[]> => await ui.read<string[]>(inputValuesScript(position));
    const easeText = async (): Promise<string | null> => await ui.read<string | null>(`document.querySelector(${JSON.stringify(ease)})?.value ?? null`);

    await searchAddComponent(ui, TWEEN_TYPE);
    await ui.waitFor(`Add Component to list only ${TWEEN_TYPE} for its name`, async () => await ui.visibleCount(ADD_COMPONENT_CHOICES) === 1);
    ui.expect(await ui.visibleCount(addComponentChoice(TWEEN_CURVE_TYPE)) === 0, `Add Component offers ${TWEEN_CURVE_TYPE}, which the tween's ease manages`);
    await chooseAddComponent(ui, TWEEN_TYPE);
    await enterNumber(ui, tweenTo, TWEEN_TO_X_TEXT, `${TWEEN_TYPE}.to x`);
    await enterNumber(ui, duration, TWEEN_DURATION_MS_TEXT, `${TWEEN_TYPE}.durationMs`);
    await ui.waitForVisible(position, "the entity's position in the inspector");
    const start = await positionTexts();

    await ui.waitForAttribute(preview, DISABLED_ATTRIBUTE, null, "the inspector's Preview button");
    await ui.click(preview, "the inspector's Preview button");
    await ui.waitForAttribute(preview, ARIA_PRESSED, TRUE_TEXT, "the Preview button while the tween plays");
    let moved: string[] = start;
    await ui.waitFor("the entity's position to move during the preview", async () => !sameTexts(moved = await positionTexts(), start));
    await ui.waitForAttribute(preview, ARIA_PRESSED, FALSE_TEXT, "the Preview button once the preview ended by itself");
    let restored: string[] = [];
    await ui.waitFor(`the position to return to ${start.join(", ")} after the preview`, async () => sameTexts(restored = await positionTexts(), start))
        .catch(error => ui.fail(`${error instanceof Error ? error.message : String(error)}; it shows ${restored.join(", ")}`));
    note(`the position moved from ${start.join(", ")} through ${moved.join(", ")} and came back`);

    await chooseOption(ui, ease, CURVE_EASE);
    await ui.waitForVisible(inspectorComponent(TWEEN_CURVE_TYPE), `${TWEEN_CURVE_TYPE} once the ease is ${CURVE_EASE}`);
    await chooseOption(ui, ease, LINEAR_EASE);
    await ui.waitForNone(inspectorComponent(TWEEN_CURVE_TYPE), `${TWEEN_CURVE_TYPE} once the ease is ${LINEAR_EASE}`);
    await runFromMenu(ui, "edit", COMMANDS.undo);
    await ui.waitForVisible(inspectorComponent(TWEEN_CURVE_TYPE), `${TWEEN_CURVE_TYPE} back after one Undo`);
    await ui.waitFor(`the ease to show ${CURVE_EASE} after one Undo`, async () => await easeText() === CURVE_EASE);
}

async function onNewTweenTarget(ui: SmokeUi, note: (text: string) => void, steps: () => Promise<void>): Promise<void> {
    await runFromMenu(ui, "window", COMMANDS.showInspector);
    await ui.waitForVisible(dockPanel("inspector"), "the inspector");
    await runFromMenu(ui, "edit", COMMANDS.undoHistory);
    const current = `${dockPanel("history")} ${hookSelector(HISTORY_STATE_HOOK, "current")}`;
    await ui.waitForVisible(current, "the current history step");
    const startDepth = Number(await ui.attribute(current, HISTORY_STEP_HOOK));
    const rowsBefore = await ui.visibleCount(ENTITY_ROWS);
    const created = await createTweenTarget(ui, rowsBefore);
    note(`tweened a new ${created}`);
    try {
        await steps();
    } finally {
        await ui.click(`${dockPanel("history")} ${hookSelector(HISTORY_STEP_HOOK, startDepth)}`, "the history step before the flow");
        await ui.waitForCount(ENTITY_ROWS, rowsBefore, "hierarchy entity rows after jumping back");
    }
}

export const tweenPreviewFlow: SmokeFlow = {
    name: "tweenPreview",
    async run({ui, note}) {
        await onNewTweenTarget(ui, note, () => tweenPreviewFlowSteps(ui, note));
    },
};

function curveKeyPointsOf(text: string | null): SmokeElementPoint[] {
    if (text === null || text.length === 0) return [];
    return text.split(CURVE_KEY_POINTS_SEPARATOR).map(pair => {
        const [x, y] = pair.split(CURVE_KEY_POINT_AXIS_SEPARATOR).map(Number);
        return {x, y};
    });
}

function sameNumbers(a: readonly number[], b: readonly number[]): boolean {
    return a.length === b.length && a.every((value, index) => value === b[index]);
}

async function curveEditorFlowSteps(ui: SmokeUi, note: (text: string) => void): Promise<void> {
    const ease = `${inspectorField(CURVE_TWEEN_TYPE, "ease")} select`;
    const curveField = inspectorField(CURVE_COMPANION_TYPE, CURVE_FIELD_KEY);
    const graph = `${curveField} ${hookSelector(CURVE_EDITOR_HOOK, CURVE_FIELD_EDITOR)} canvas`;
    const keyInputs = `${curveField} ${NUMBER_FIELD_INPUT}`;
    const keyNumbers = async (): Promise<number[]> => (await ui.read<string[]>(inputValuesScript(keyInputs))).map(Number);

    await searchAddComponent(ui, CURVE_TWEEN_TYPE);
    await chooseAddComponent(ui, CURVE_TWEEN_TYPE);
    await chooseOption(ui, ease, CURVE_EASE);
    await ui.waitForVisible(inspectorComponent(CURVE_COMPANION_TYPE), `${CURVE_COMPANION_TYPE} once the ease is ${CURVE_EASE}`);
    await ui.waitFor(`${CURVE_COMPANION_TYPE}.${CURVE_FIELD_KEY} to hold the linear default keys`, async () => sameNumbers(await keyNumbers(), LINEAR_CURVE_KEY_NUMBERS));
    await ui.waitForVisible(graph, "the curve editor's graph");
    await ui.hover(graph, "the curve editor's graph");
    let points: SmokeElementPoint[] = [];
    await ui.waitFor("the curve editor to draw both keys", async () => (points = curveKeyPointsOf(await ui.attribute(graph, CURVE_KEY_POINTS_HOOK))).length === LINEAR_CURVE_KEY_COUNT);
    const last = points[points.length - 1];
    await ui.drag(graph, graph, "dragging the last curve key down", {x: last.x, y: Math.min(last.y + CURVE_KEY_DRAG_DOWN_FRACTION, MAX_CURVE_DRAG_END_FRACTION)}, last);
    let dragged: number[] = [];
    await ui.waitFor("the dragged key's value to drop below 1", async () => (dragged = await keyNumbers())[LAST_CURVE_KEY_VALUE_INDEX] < LINEAR_CURVE_END_VALUE);
    note(`dragged the last curve key down to ${dragged[LAST_CURVE_KEY_VALUE_INDEX]}`);

    await ui.click(`${curveField} ${hookSelector(CURVE_PRESET_HOOK, CURVE_PRESET)}`, `the ${CURVE_PRESET} curve preset`);
    await ui.waitFor(`the keys to become the ${CURVE_PRESET} preset`, async () => sameNumbers(await keyNumbers(), EASE_IN_CURVE_KEY_NUMBERS));
    await runFromMenu(ui, "edit", COMMANDS.undo);
    let restored: number[] = [];
    await ui.waitFor("one Undo to bring back the dragged keys", async () => sameNumbers(restored = await keyNumbers(), dragged))
        .catch(error => ui.fail(`${error instanceof Error ? error.message : String(error)}; the keys are ${restored.join(", ")}, the drag left ${dragged.join(", ")}`));
    note(`the ${CURVE_PRESET} preset replaced the keys and one Undo took it back`);
}

export const curveEditorFlow: SmokeFlow = {
    name: "curveEditor",
    async run({ui, note}) {
        await onNewTweenTarget(ui, note, () => curveEditorFlowSteps(ui, note));
    },
};
