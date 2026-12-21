import type {World} from "../../src/engine/core";
import {HostGlyphSource} from "../../src/engine/rendering/text/hostGlyphSource";
import {PixelFontGlyphSource} from "../../src/engine/rendering/text/pixelFontGlyphSource";
import {BarGlyphCanvas} from "../../src/engine/testing/barGlyphCanvas";
import {UI_DRAW_CARET} from "../../src/engine/ui/node/uiDrawList";
import {EditorAppProject} from "../../src/editor/app/scripts/editorAppProject";
import {captureUiGpuFrame} from "../../src/backends/gpu/testing/uiGpuFrameCapture";
import type {UiGpuFrameCapture} from "../../src/backends/gpu/testing/uiGpuFrameCapture";
import {bootEditor} from "../../bench/editorAppFrames/editorBoot";
import {EDITOR_SCENARIOS} from "../../bench/editorAppFrames/editorScenarios";
import {
    CARET_STEPS,
    centreOfText,
    click,
    EDIT_MENU,
    EDITOR_UI_GRAPH,
    EDITOR_UI_PROJECT,
    EDITOR_UI_SIZE,
    hasCommand,
    openContextMenu,
    pressEscape,
    PROJECT_PANEL_SPOT,
    SETTLE_STEPS,
    showsGraphSettings,
    stepFor,
    WORKSPACE_STEPS,
} from "../../bench/editorAppFrames/editorUiSteps";

const TYPING_SCENARIO = "typing";
const ZOOM_IN_STEPS = 2;
const ZOOM_IN = 1;
const ZOOM_OUT = -1;

export interface EditorUiFixture {
    readonly name: string;
    readonly capture: UiGpuFrameCapture;
}

class FixtureTaker {
    public readonly fixtures: EditorUiFixture[] = [];

    public constructor(private readonly world: World, private readonly onTaken: (name: string) => void) {
    }

    public take(name: string): void {
        this.fixtures.push({name, capture: captureUiGpuFrame(this.world)});
        this.onTaken(name);
    }
}

async function takeWorkspace(world: World, taker: FixtureTaker): Promise<void> {
    const project = world.resources.getOrCreate(EditorAppProject);
    await stepFor(world, WORKSPACE_STEPS, () => project.workspace !== undefined && project.workspace.entities.length > 0);
    await stepFor(world, SETTLE_STEPS);
    taker.take(`${EDITOR_UI_PROJECT} workspace`);
    const edit = centreOfText(world, EDIT_MENU);
    if (edit === undefined) throw new Error(`the workspace's menu bar shows no ${EDIT_MENU} menu`);
    await click(world, edit);
    taker.take(`${EDITOR_UI_PROJECT} workspace with the ${EDIT_MENU} menu open over the Scene view`);
    await pressEscape(world);
}

async function takeGraph(world: World, taker: FixtureTaker): Promise<void> {
    const blueprints = world.resources.getOrCreate(EditorAppProject).blueprints;
    blueprints.open(EDITOR_UI_GRAPH);
    await stepFor(world, SETTLE_STEPS);
    blueprints.canvas()?.frameAll();
    await stepFor(world, SETTLE_STEPS);
    taker.take(`${EDITOR_UI_GRAPH} framed`);
    const typing = EDITOR_SCENARIOS.find(scenario => scenario.name === TYPING_SCENARIO)!;
    await stepFor(world, WORKSPACE_STEPS, () => showsGraphSettings(world));
    await typing.start(world);
    await stepFor(world, CARET_STEPS, () => hasCommand(world, UI_DRAW_CARET));
    taker.take(`${EDITOR_UI_GRAPH} typing`);
    await typing.stop(world);
    await stepFor(world, SETTLE_STEPS);
    const zoom = blueprints.canvas()!.zoom;
    zoom.step(ZOOM_IN_STEPS);
    await stepFor(world, SETTLE_STEPS);
    taker.take(`${EDITOR_UI_GRAPH} zoomed in`);
    while (zoom.canStep(ZOOM_OUT)) {
        zoom.step(ZOOM_OUT);
        await stepFor(world, SETTLE_STEPS);
    }
    for (;;) {
        taker.take(`${EDITOR_UI_GRAPH} at zoom ${zoom.level}`);
        if (!zoom.canStep(ZOOM_IN)) break;
        zoom.step(ZOOM_IN);
        await stepFor(world, SETTLE_STEPS);
    }
}

async function takeMenus(world: World, taker: FixtureTaker): Promise<void> {
    world.resources.getOrCreate(EditorAppProject).blueprints.canvas()?.frameAll();
    await stepFor(world, SETTLE_STEPS);
    await openContextMenu(world, PROJECT_PANEL_SPOT);
    taker.take(`${EDITOR_UI_GRAPH} with a context menu open`);
    world.resources.insert(new HostGlyphSource(new PixelFontGlyphSource(), new BarGlyphCanvas().create));
    await stepFor(world, SETTLE_STEPS);
    taker.take(`${EDITOR_UI_GRAPH} with a canvas font and the context menu`);
}

export async function captureEditorUiFixtures(onTaken: (name: string) => void): Promise<EditorUiFixture[]> {
    const {world} = await bootEditor(EDITOR_UI_SIZE, EDITOR_UI_PROJECT);
    const taker = new FixtureTaker(world, onTaken);
    await takeWorkspace(world, taker);
    await takeGraph(world, taker);
    await takeMenus(world, taker);
    return taker.fixtures;
}
