import type {DebugWorld, Entity} from "../../src/engine/core";
import type {StartedGame} from "../../src/engine/project/startGameTypes";
import {RenderPasses} from "../../src/engine/rendering/renderPasses";
import type {RenderPassKind} from "../../src/engine/rendering/renderPasses";
import {GREEN_SHIFT, RED_SHIFT, resolveTextColorRgb, TextColor} from "../../src/engine/rendering";
import {DEFAULT_TEXT_FOREGROUND_RGB} from "../../src/engine/rendering/textColorPalette";
import {UiBox} from "../../src/engine/ui/node/uiBox";
import {UI_BORDER_STYLES} from "../../src/engine/ui/layout/flexStyle";
import {CellKind} from "../../src/backends/cells";
import type {CellFrame, CellPresenter, CellPresenterSize} from "../../src/backends/cells";
import {RGBA_BYTES_PER_PIXEL} from "../../src/backends/pixels";
import type {PixelFrame, PixelPresenterSize} from "../../src/backends/pixels";
import type {EditorMode, EditorUiNode} from "../../src/editor/editorProtocol";
import type {SceneViewPresenter} from "../../src/editor/world/editorViews";
import {startCellsDemo, startPixelsDemo, SWARM_PROJECT, TANKS_PROJECT, WIDGETS_PROJECT} from "../support/demoProjects";
import type {DemoProject} from "../support/demoProjects";
import type {HashedDemo} from "../support/demoFrameHashLaunch";
import {openEditorDemoWorld, RecordingCellPresenter, RecordingPixelPresenter} from "../support/editorDemoWorld";
import type {DemoBackend, EditorDemoWorld, RecordingPresenter} from "../support/editorDemoWorld";

interface ProjectCase {
    readonly demo: HashedDemo;
    readonly project: DemoProject;
    readonly outlinedNode?: string;
    readonly uiChangesInPlay?: boolean;
}

interface ViewFrames<Frame> {
    readonly game: Frame;
    readonly ui: Frame;
}

interface BackendRun<Frame> {
    readonly name: DemoBackend;
    readonly host: RecordingPresenter<Frame>;
    readonly ui: RecordingPresenter<Frame>;
    readonly uiPresenter: SceneViewPresenter;
    start(world: DebugWorld, project: DemoProject): Promise<StartedGame>;
    same(a: Frame, b: Frame): boolean;
    drawnArea(frame: Frame): number;
    outlined(frame: Frame, node: EditorUiNode, borderRgb: number): boolean;
}

const PIXEL_SIZE: PixelPresenterSize = {widthPx: 960, heightPx: 540};
const CELL_SIZE: CellPresenterSize = {columns: 120, rows: 34};
const SETTLE_FRAMES = 8;
const PLAY_FRAMES = 30;
const WORLD_PASSES: readonly RenderPassKind[] = ["sprites", "worldText", "meshes"];
const PASS_ON = true;
const PASS_OFF = false;
const ONE_FRAME = 1;
const NO_COUNT = 0;
const MIDDLE_START = 0.25;
const MIDDLE_END = 0.75;
const OUTLINE_SHARE = 0.8;
const GREEN_OFFSET = 1;
const BLUE_OFFSET = 2;
const BOX_DRAWING_FIRST = 0x2500;
const BOX_DRAWING_LAST = 0x257f;
const TITLE_PANEL = "titlePanel";
const EDIT_MODE: EditorMode = "edit";
const PLAY_MODE: EditorMode = "play";

const PROJECTS: readonly ProjectCase[] = [
    {demo: "swarm", project: SWARM_PROJECT, uiChangesInPlay: true},
    {demo: "widgets", project: WIDGETS_PROJECT},
    {demo: "tanks", project: TANKS_PROJECT, outlinedNode: TITLE_PANEL},
];

let failures = 0;

function log(message: string): void {
    process.stdout.write(message + "\n");
}

function expect(condition: boolean, label: string): void {
    if (condition) log(`ok   ${label}`);
    else {
        failures++;
        log(`FAIL ${label}`);
    }
}

function sameArrays(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
    if (a.length !== b.length) return false;
    for (let index = 0; index < a.length; index++) if (a[index] !== b[index]) return false;
    return true;
}

function dominantShareRemoved(values: Iterable<number | string>): number {
    const counts = new Map<number | string, number>();
    for (const value of values) counts.set(value, (counts.get(value) ?? NO_COUNT) + 1);
    let total = NO_COUNT, dominant = NO_COUNT;
    for (const count of counts.values()) {
        total += count;
        dominant = Math.max(dominant, count);
    }
    return total - dominant;
}

function pixelRgbAt(frame: PixelFrame, x: number, y: number): number {
    const index = (y * frame.widthPx + x) * RGBA_BYTES_PER_PIXEL;
    return (frame.rgba[index] << RED_SHIFT) | (frame.rgba[index + GREEN_OFFSET] << GREEN_SHIFT) | frame.rgba[index + BLUE_OFFSET];
}

function* pixelRgbs(frame: PixelFrame): Iterable<number> {
    for (let y = 0; y < frame.heightPx; y++) for (let x = 0; x < frame.widthPx; x++) yield pixelRgbAt(frame, x, y);
}

function cellLookAt(frame: CellFrame, index: number): string {
    const kind = frame.kind[index];
    switch (kind) {
        case CellKind.Text:
            return `${kind}:${frame.glyph[index]}:${frame.foreground[index]}:${frame.background[index]}`;
        case CellKind.Rgb:
            return `${kind}:${frame.rgb[index]}`;
        case CellKind.RgbSplit:
            return `${kind}:${frame.rgbTop[index]}:${frame.rgb[index]}`;
        default:
            return `${kind}`;
    }
}

function* cellLooks(frame: CellFrame): Iterable<string> {
    for (let index = 0; index < frame.kind.length; index++) yield cellLookAt(frame, index);
}

function sameCells(a: CellFrame, b: CellFrame): boolean {
    if (a.width !== b.width || a.height !== b.height) return false;
    for (let index = 0; index < a.kind.length; index++) if (cellLookAt(a, index) !== cellLookAt(b, index)) return false;
    return true;
}

function middleColumns(left: number, right: number): [number, number] {
    const width = right - left;
    return [Math.ceil(left + width * MIDDLE_START), Math.floor(left + width * MIDDLE_END)];
}

function pixelOutlined(frame: PixelFrame, node: EditorUiNode, borderRgb: number): boolean {
    const unitWidthPx = frame.pixelsPerScreenUnitX, unitHeightPx = frame.pixelsPerScreenUnitY;
    const top = Math.round(node.rect.y * unitHeightPx), rowBottom = Math.round((node.rect.y + node.rootScale) * unitHeightPx);
    const [from, to] = middleColumns(Math.round(node.rect.x * unitWidthPx), Math.round((node.rect.x + node.rect.width) * unitWidthPx));
    for (let y = Math.max(0, top); y < Math.min(frame.heightPx, rowBottom); y++) {
        let bordered = NO_COUNT;
        for (let x = from; x < to; x++) if (pixelRgbAt(frame, x, y) === borderRgb) bordered++;
        if (to > from && bordered >= (to - from) * OUTLINE_SHARE) return true;
    }
    return false;
}

function cellOutlined(frame: CellFrame, node: EditorUiNode): boolean {
    const row = Math.round(node.rect.y);
    const [from, to] = middleColumns(Math.round(node.rect.x), Math.round(node.rect.x + node.rect.width));
    if (row < 0 || row >= frame.height || to <= from) return false;
    let bordered = NO_COUNT;
    for (let column = from; column < to; column++) {
        const index = row * frame.width + column, glyph = frame.glyph[index];
        if (frame.kind[index] === CellKind.Text && glyph >= BOX_DRAWING_FIRST && glyph <= BOX_DRAWING_LAST) bordered++;
    }
    return bordered >= (to - from) * OUTLINE_SHARE;
}

function pixelRun(): BackendRun<PixelFrame> {
    const host = new RecordingPixelPresenter(PIXEL_SIZE);
    const ui = new RecordingPixelPresenter(PIXEL_SIZE);
    return {
        name: "pixels",
        host,
        ui,
        uiPresenter: {kind: "pixels", presenter: ui, presentedFrames: () => ui.frames.length},
        start: (world, project) => startPixelsDemo(world, host, project),
        same: (a, b) => a.widthPx === b.widthPx && a.heightPx === b.heightPx && a.pixelsPerScreenUnitX === b.pixelsPerScreenUnitX && sameArrays(a.rgba, b.rgba),
        drawnArea: frame => dominantShareRemoved(pixelRgbs(frame)),
        outlined: pixelOutlined,
    };
}

function cellRun(): BackendRun<CellFrame> {
    const host = new RecordingCellPresenter(CELL_SIZE);
    const ui = new RecordingCellPresenter(CELL_SIZE);
    let uiFrames = NO_COUNT;
    const counted: CellPresenter = {
        size: () => ui.size(),
        onResize: () => ui.onResize(),
        start: () => ui.start(),
        stop: () => ui.stop(),
        present: frame => {
            uiFrames++;
            ui.present(frame);
        },
    };
    return {
        name: "cells",
        host,
        ui,
        uiPresenter: {kind: "cells", presenter: counted, presentedFrames: () => uiFrames},
        start: (world, project) => startCellsDemo(world, host, project),
        same: sameCells,
        drawnArea: frame => dominantShareRemoved(cellLooks(frame)),
        outlined: cellOutlined,
    };
}

function setWorldPasses(world: DebugWorld, enabled: boolean): void {
    const passes = world.resources.get(RenderPasses);
    for (const kind of WORLD_PASSES) passes.setEnabled(kind, enabled);
}

async function framesWithoutWorld<Frame>(run: BackendRun<Frame>, editor: EditorDemoWorld): Promise<ViewFrames<Frame> | undefined> {
    setWorldPasses(editor.world, PASS_OFF);
    await editor.frames(ONE_FRAME);
    setWorldPasses(editor.world, PASS_ON);
    const game = run.host.latest(), ui = run.ui.latest();
    run.host.forgetAllButLatest();
    run.ui.forgetAllButLatest();
    return game === undefined || ui === undefined ? undefined : {game, ui};
}

async function entityNamed(editor: EditorDemoWorld, name: string): Promise<Entity | undefined> {
    return (await editor.ask({op: "listEntities"})).entities.find(entity => entity.name === name)?.entity;
}

async function uiNodeOf(editor: EditorDemoWorld, entity: Entity): Promise<EditorUiNode | undefined> {
    return (await editor.ask({op: "getUiViewInfo", entities: [entity]})).nodes.find(node => node.entity === entity);
}

async function checkOutline<Frame>(run: BackendRun<Frame>, editor: EditorDemoWorld, frames: ViewFrames<Frame>, name: string, label: string): Promise<void> {
    const entity = await entityNamed(editor, name);
    const node = entity === undefined ? undefined : await uiNodeOf(editor, entity);
    const box = entity === undefined ? undefined : editor.world.entityManager.getComponent<UiBox>(entity, UiBox);
    expect(box !== undefined && box.border !== UI_BORDER_STYLES.none, `${label}: ${name} has its border`);
    expect(node !== undefined, `${label}: ${name} is laid out in the UI view`);
    if (node === undefined || box === undefined) return;
    const borderRgb = resolveTextColorRgb(box.borderColor as TextColor, DEFAULT_TEXT_FOREGROUND_RGB);
    expect(run.outlined(frames.ui, node, borderRgb), `${label}: the UI view draws the ${name} outline`);
    expect(run.outlined(frames.game, node, borderRgb), `${label}: the Game view draws the ${name} outline`);
}

async function checkParity<Frame>(run: BackendRun<Frame>, editor: EditorDemoWorld, projectCase: ProjectCase, mode: EditorMode): Promise<Frame | undefined> {
    const label = `${projectCase.demo} on ${run.name}, ${mode} mode`;
    const frames = await framesWithoutWorld(run, editor);
    expect(frames !== undefined, `${label}: both views presented a frame`);
    if (frames === undefined) return undefined;
    const area = run.drawnArea(frames.ui);
    expect(area > NO_COUNT, `${label}: the UI view draws UI (${area} drawn)`);
    expect(run.same(frames.game, frames.ui), `${label}: the UI view equals the Game view with its world passes off`);
    if (projectCase.outlinedNode !== undefined) await checkOutline(run, editor, frames, projectCase.outlinedNode, label);
    return frames.ui;
}

async function checkProject<Frame>(run: BackendRun<Frame>, projectCase: ProjectCase): Promise<void> {
    log(`--- ${projectCase.demo} on ${run.name}`);
    const editor = await openEditorDemoWorld(projectCase.demo, projectCase.project, run.name, world => run.start(world, projectCase.project));
    try {
        editor.service.showUiView(run.uiPresenter);
        await editor.frames(SETTLE_FRAMES);
        const editFrame = await checkParity(run, editor, projectCase, EDIT_MODE);
        await editor.ask({op: "setMode", mode: PLAY_MODE});
        await editor.frames(PLAY_FRAMES);
        const playFrame = await checkParity(run, editor, projectCase, PLAY_MODE);
        if (projectCase.uiChangesInPlay === true) {
            expect(editFrame !== undefined && playFrame !== undefined && !run.same(editFrame, playFrame), `${projectCase.demo} on ${run.name}: the UI view follows play`);
        }
        await editor.ask({op: "setMode", mode: EDIT_MODE});
        await editor.frames(SETTLE_FRAMES);
        await checkParity(run, editor, projectCase, EDIT_MODE);
        expect(editor.errors.length === 0, `${projectCase.demo} on ${run.name}: no errors logged${editor.errors.length > 0 ? ": " + editor.errors.join(" | ") : ""}`);
    } finally {
        editor.close();
    }
}

async function main(): Promise<void> {
    for (const projectCase of PROJECTS) {
        await checkProject(pixelRun(), projectCase);
        await checkProject(cellRun(), projectCase);
    }
    if (failures > 0) {
        console.error(`${failures} UI view parity failures`);
        process.exit(1);
    }
    log("UI view parity OK");
    process.exit(0);
}

void main();
