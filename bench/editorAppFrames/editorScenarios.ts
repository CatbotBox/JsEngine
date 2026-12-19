import type {World} from "../../src/engine/core";
import {Input, Key, NO_MODIFIERS, PointerButton} from "../../src/engine/input";
import type {InputEvent} from "../../src/engine/input";
import {KEYBOARD_FOCUS, UiFocus} from "../../src/engine/ui";
import {EditorAppProject} from "../../src/editor/app/scripts/editorAppProject";
import {EditorAppFieldForms} from "../../src/editor/app/scripts/fieldForms";
import {CATEGORY_KEY, GRAPH_SETTINGS_TYPE_NAME} from "../../src/editor/app/scripts/blueprintGraphSettingDetails";
import {NODE_HEADER_HEIGHT} from "../../src/editor/model/blueprints/blueprintLayout";
import type {BlueprintPoint} from "../../src/editor/model/blueprints";
import {HALF} from "../../src/engine/math";

const PAN_STEP_UNITS = 0.5;
const DRAG_STEP_UNITS = 0.25;
const FIRST_WIDGET = 0;
const SWING_PERIOD_FRAMES = 40;
const SWING_HALF_PERIOD_FRAMES = SWING_PERIOD_FRAMES / 2;
const TYPED_LETTERS = "abcdefghijklmnopqrstuvwxyz";

export interface EditorScenario {
    readonly name: string;
    start(world: World): Promise<void>;
    eventsOfFrame(world: World, frame: number): readonly InputEvent[];
    stop(world: World): Promise<void>;
}

function projectOf(world: World): EditorAppProject {
    return world.resources.getOrCreate(EditorAppProject);
}

function screenPointOfLocal(world: World, local: BlueprintPoint): BlueprintPoint {
    const placement = projectOf(world).blueprints.placement, box = placement.box!;
    return {x: box.left + local.x * placement.rootScale, y: box.top + local.y * placement.rootScale};
}

function canvasCentre(world: World): BlueprintPoint {
    const size = projectOf(world).blueprints.placement.size;
    return screenPointOfLocal(world, {x: size.width * HALF, y: size.height * HALF});
}

function firstShownNodeHeader(world: World): BlueprintPoint {
    const blueprints = projectOf(world).blueprints, canvas = blueprints.canvas()!;
    const headers = canvas.editor.layout!.nodes.map(({rect}) => screenPointOfLocal(world, canvas.view.toUi({x: rect.x + rect.width * HALF, y: rect.y + NODE_HEADER_HEIGHT * HALF})));
    return headers.find(header => blueprints.placement.contains(header.x, header.y))!;
}

function swingOf(frame: number): number {
    const phase = frame % SWING_PERIOD_FRAMES;
    return phase < SWING_HALF_PERIOD_FRAMES ? phase : SWING_PERIOD_FRAMES - phase;
}

function dragScenario(name: string, button: PointerButton, from: (world: World) => BlueprintPoint, stepUnits: number): EditorScenario {
    let start: BlueprintPoint = {x: 0, y: 0};
    let last = start;
    return {
        name,
        start: async world => {
            start = last = from(world);
            world.resources.getOrCreate(Input).enqueue({type: "pointerMove", ...start, ...NO_MODIFIERS});
            world.resources.getOrCreate(Input).enqueue({type: "pointerDown", button, ...start, ...NO_MODIFIERS});
        },
        eventsOfFrame: (_, frame) => {
            const travel = stepUnits * swingOf(frame);
            last = {x: start.x + travel, y: start.y + travel * HALF};
            return [{type: "pointerMove", ...last, ...NO_MODIFIERS}];
        },
        stop: async world => world.resources.getOrCreate(Input).enqueue({type: "pointerUp", button, ...last, ...NO_MODIFIERS}),
    };
}

const IDLE: EditorScenario = {name: "idle", start: async () => undefined, eventsOfFrame: () => [], stop: async () => undefined};

const TYPING: EditorScenario = {
    name: "typing",
    start: async world => {
        const forms = [...world.resources.getOrCreate(EditorAppFieldForms).forms];
        const field = forms.map(form => form.bindingOf(GRAPH_SETTINGS_TYPE_NAME, CATEGORY_KEY)).find(found => found !== undefined)!.drawer.widgets[FIRST_WIDGET];
        world.resources.getOrCreate(UiFocus).focus(field, KEYBOARD_FOCUS);
    },
    eventsOfFrame: (_, frame) => [{type: "text", text: TYPED_LETTERS[frame % TYPED_LETTERS.length]}],
    stop: async world => {
        const input = world.resources.getOrCreate(Input);
        input.enqueue({type: "keyDown", key: Key.Escape, repeat: false, ...NO_MODIFIERS});
        input.enqueue({type: "keyUp", key: Key.Escape, ...NO_MODIFIERS});
    },
};

const SCENE_IN_PLAY: EditorScenario = {
    name: "scene in play",
    start: async world => await projectOf(world).play.togglePlay(),
    eventsOfFrame: () => [],
    stop: async world => await projectOf(world).play.togglePlay(),
};

export const EDITOR_SCENARIOS: readonly EditorScenario[] = [
    IDLE,
    dragScenario("pan", PointerButton.Right, canvasCentre, PAN_STEP_UNITS),
    TYPING,
    dragScenario("node drag", PointerButton.Left, firstShownNodeHeader, DRAG_STEP_UNITS),
    SCENE_IN_PLAY,
];
