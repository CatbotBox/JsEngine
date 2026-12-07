import {App} from "../../src/engine/core";
import type {DebugWorld, Entity} from "../../src/engine/core";
import {ManualFrameScheduler} from "../../src/engine/testing/manualFrameScheduler";
import {MemoryPlatform} from "../../src/engine/testing/memoryPlatform";
import {RenderPasses} from "../../src/engine/rendering/renderPasses";
import type {RenderPassKind} from "../../src/engine/rendering/renderPasses";
import {GREEN_SHIFT, RED_SHIFT, resolveTextColorRgb, TextColor} from "../../src/engine/rendering";
import {DEFAULT_TEXT_FOREGROUND_RGB} from "../../src/engine/rendering/textColorPalette";
import {UiBox} from "../../src/engine/ui/node/uiBox";
import {UI_BORDER_STYLES} from "../../src/engine/ui/layout/flexStyle";
import {CellKind, copyCellFrame} from "../../src/backends/cells";
import type {CellFrame, CellPresenter, CellPresenterSize} from "../../src/backends/cells";
import {MemoryPixelPresenter, RGBA_BYTES_PER_PIXEL} from "../../src/backends/pixels";
import type {PixelFrame, PixelPresenterSize} from "../../src/backends/pixels";
import {nodePlatform} from "../../src/hosts/terminal";
import type {EditorEvent, EditorRequest, EditorResultOf, EditorUiNode, EditorMode} from "../../src/editor/editorProtocol";
import {isEditorEventMessage} from "../../src/editor/editorProtocolGuards";
import {EditorClient} from "../../src/editor/model/editorClient";
import {attachEditorWorldService} from "../../src/editor/world/editorWorldService";
import type {EditorWorldService} from "../../src/editor/world/editorWorldService";
import type {SceneViewPresenter} from "../../src/editor/world/editorViews";
import {startCellsDemo, startPixelsDemo, SWARM_PROJECT, WIDGETS_PROJECT} from "../support/demoProjects";
import type {DemoBackendHost, DemoProject} from "../support/demoProjects";
import {demoFrameHashFiles} from "../support/demoFrameHashLaunch";
import type {HashedDemo} from "../support/demoFrameHashLaunch";

type Backend = "pixels" | "cells";
type MessageListener = (event: {readonly data: unknown}) => void;

interface ProjectCase {
    readonly demo: HashedDemo;
    readonly project: DemoProject;
    readonly outlinedButton?: string;
}

interface ViewFrames<Frame> {
    readonly game: Frame;
    readonly ui: Frame;
}

interface RecordingPresenter<Frame> {
    latest(): Frame | undefined;
    forgetAllButLatest(): void;
}

interface BackendRun<Frame> {
    readonly name: Backend;
    readonly host: RecordingPresenter<Frame>;
    readonly ui: RecordingPresenter<Frame>;
    readonly uiPresenter: SceneViewPresenter;
    start(world: DebugWorld, project: DemoProject): Promise<unknown>;
    backend(project: DemoProject): DemoBackendHost;
    same(a: Frame, b: Frame): boolean;
    drawnArea(frame: Frame): number;
    outlined(frame: Frame, node: EditorUiNode, borderRgb: number): boolean;
}

interface EditorSession {
    readonly world: DebugWorld;
    readonly service: EditorWorldService;
    readonly client: EditorClient;
    readonly errors: string[];
    frames(count: number): Promise<void>;
}

const PIXEL_SIZE: PixelPresenterSize = {widthPx: 960, heightPx: 540};
const CELL_SIZE: CellPresenterSize = {columns: 120, rows: 34};
const FRAME_MS = 1000 / 60;
const SETTLE_FRAMES = 8;
const PLAY_FRAMES = 30;
const DELIVERY_DELAY_MS = 0;
const WORLD_PASSES: readonly RenderPassKind[] = ["sprites", "worldText", "meshes"];
const PASS_ON = true;
const PASS_OFF = false;
const LATEST_ONLY = 1;
const NO_COUNT = 0;
const MIDDLE_START = 0.25;
const MIDDLE_END = 0.75;
const OUTLINE_SHARE = 0.8;
const GREEN_OFFSET = 1;
const BLUE_OFFSET = 2;
const BOX_DRAWING_FIRST = 0x2500;
const BOX_DRAWING_LAST = 0x257f;
const SETTINGS_BUTTON = "settingsButton";
const EDIT_MODE: EditorMode = "edit";
const PLAY_MODE: EditorMode = "play";
const ERROR_LEVEL = "error";
const CONSOLE_EVENT = "console";

const PROJECTS: readonly ProjectCase[] = [
    {demo: "swarm", project: SWARM_PROJECT, outlinedButton: SETTINGS_BUTTON},
    {demo: "widgets", project: WIDGETS_PROJECT},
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

const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));

class MessagePipe {
    private readonly listeners: MessageListener[] = [];

    public listen(listener: MessageListener): void {
        this.listeners.push(listener);
    }

    public deliver(message: unknown): void {
        const data = structuredClone(message);
        setTimeout(() => {
            for (const listener of this.listeners) listener({data});
        }, DELIVERY_DELAY_MS);
    }
}

class RecordingCellPresenter implements CellPresenter, RecordingPresenter<CellFrame> {
    private readonly frames: CellFrame[] = [];

    public constructor(private readonly presenterSize: CellPresenterSize) {
    }

    public size(): CellPresenterSize {
        return this.presenterSize;
    }

    public onResize(): () => void {
        return () => undefined;
    }

    public start(): void {
    }

    public stop(): void {
    }

    public present(frame: CellFrame): void {
        this.frames.push(copyCellFrame(frame));
    }

    public latest(): CellFrame | undefined {
        return this.frames[this.frames.length - 1];
    }

    public forgetAllButLatest(): void {
        this.frames.splice(0, this.frames.length - LATEST_ONLY);
    }
}

class RecordingPixelPresenter extends MemoryPixelPresenter implements RecordingPresenter<PixelFrame> {
    public latest(): PixelFrame | undefined {
        return this.lastFrame;
    }

    public forgetAllButLatest(): void {
        this.frames.splice(0, this.frames.length - LATEST_ONLY);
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
        backend: project => project.pixels,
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
        backend: project => project.cells,
        same: sameCells,
        drawnArea: frame => dominantShareRemoved(cellLooks(frame)),
        outlined: cellOutlined,
    };
}

async function openEditor<Frame>(run: BackendRun<Frame>, projectCase: ProjectCase): Promise<EditorSession> {
    const scheduler = new ManualFrameScheduler();
    const files = nodePlatform();
    const platform = new MemoryPlatform({fileSource: demoFrameHashFiles(projectCase.demo, files.files), inflate: files.inflate, frameScheduler: scheduler});
    const world = new App({platform}).createDebugWorld();
    const game = await run.start(world, projectCase.project) as {registry: Parameters<typeof attachEditorWorldService>[2]};
    const toWorld = new MessagePipe(), toPage = new MessagePipe();
    const errors: string[] = [];
    toPage.listen(event => {
        if (!isEditorEventMessage(event.data)) return;
        const editorEvent: EditorEvent = event.data.event;
        if (editorEvent.kind === CONSOLE_EVENT && editorEvent.level === ERROR_LEVEL) errors.push(editorEvent.text);
    });
    const service = attachEditorWorldService({
        postMessage: message => toPage.deliver(message),
        addEventListener: (_type, listener) => toWorld.listen(listener),
    }, world, game.registry, {gameplaySystems: [...run.backend(projectCase.project).systems, ...projectCase.project.sharedSystems]});
    const client = new EditorClient({
        postMessage: message => toWorld.deliver(message),
        addEventListener: (_type, listener) => toPage.listen(listener),
    });
    const frames = async (count: number): Promise<void> => {
        for (let frame = 0; frame < count; frame++) {
            platform.advance(FRAME_MS);
            scheduler.frame(platform.now());
            await sleep(DELIVERY_DELAY_MS);
        }
    };
    return {world, service, client, errors, frames};
}

function ask<R extends EditorRequest>(session: EditorSession, request: R): Promise<EditorResultOf<R>> {
    return session.client.request(request);
}

function setWorldPasses(world: DebugWorld, enabled: boolean): void {
    const passes = world.resources.get(RenderPasses);
    for (const kind of WORLD_PASSES) passes.setEnabled(kind, enabled);
}

async function framesWithoutWorld<Frame>(run: BackendRun<Frame>, session: EditorSession): Promise<ViewFrames<Frame> | undefined> {
    setWorldPasses(session.world, PASS_OFF);
    await session.frames(LATEST_ONLY);
    setWorldPasses(session.world, PASS_ON);
    const game = run.host.latest(), ui = run.ui.latest();
    run.host.forgetAllButLatest();
    run.ui.forgetAllButLatest();
    return game === undefined || ui === undefined ? undefined : {game, ui};
}

async function entityNamed(session: EditorSession, name: string): Promise<Entity | undefined> {
    return (await ask(session, {op: "listEntities"})).entities.find(entity => entity.name === name)?.entity;
}

async function uiNodeOf(session: EditorSession, entity: Entity): Promise<EditorUiNode | undefined> {
    return (await ask(session, {op: "getUiViewInfo", entities: [entity]})).nodes.find(node => node.entity === entity);
}

async function checkOutline<Frame>(run: BackendRun<Frame>, session: EditorSession, frames: ViewFrames<Frame>, name: string, label: string): Promise<void> {
    const entity = await entityNamed(session, name);
    const node = entity === undefined ? undefined : await uiNodeOf(session, entity);
    const box = entity === undefined ? undefined : session.world.entityManager.getComponent<UiBox>(entity, UiBox);
    expect(box !== undefined && box.border !== UI_BORDER_STYLES.none, `${label}: ${name} has its themed border`);
    if (node === undefined || box === undefined) return;
    const borderRgb = resolveTextColorRgb(box.borderColor as TextColor, DEFAULT_TEXT_FOREGROUND_RGB);
    expect(run.outlined(frames.ui, node, borderRgb), `${label}: the UI view draws the ${name} outline`);
    expect(run.outlined(frames.game, node, borderRgb), `${label}: the Game view draws the ${name} outline`);
}

async function checkParity<Frame>(run: BackendRun<Frame>, session: EditorSession, projectCase: ProjectCase, mode: EditorMode): Promise<number> {
    const label = `${projectCase.demo} on ${run.name}, ${mode} mode`;
    const frames = await framesWithoutWorld(run, session);
    expect(frames !== undefined, `${label}: both views presented a frame`);
    if (frames === undefined) return NO_COUNT;
    const area = run.drawnArea(frames.ui);
    expect(area > NO_COUNT, `${label}: the UI view draws UI (${area} drawn)`);
    expect(run.same(frames.game, frames.ui), `${label}: the UI view equals the Game view with its world passes off`);
    if (projectCase.outlinedButton !== undefined) await checkOutline(run, session, frames, projectCase.outlinedButton, label);
    return area;
}

async function checkProject<Frame>(run: BackendRun<Frame>, projectCase: ProjectCase): Promise<void> {
    log(`--- ${projectCase.demo} on ${run.name}`);
    const session = await openEditor(run, projectCase);
    try {
        session.service.showUiView(run.uiPresenter);
        await session.frames(SETTLE_FRAMES);
        const editArea = await checkParity(run, session, projectCase, EDIT_MODE);
        await ask(session, {op: "setMode", mode: PLAY_MODE});
        await session.frames(PLAY_FRAMES);
        const playArea = await checkParity(run, session, projectCase, PLAY_MODE);
        if (projectCase.outlinedButton !== undefined) expect(playArea > editArea, `${projectCase.demo} on ${run.name}: the UI view follows play (${editArea} -> ${playArea} drawn)`);
        await ask(session, {op: "setMode", mode: EDIT_MODE});
        await session.frames(SETTLE_FRAMES);
        await checkParity(run, session, projectCase, EDIT_MODE);
        expect(session.errors.length === 0, `${projectCase.demo} on ${run.name}: no errors logged${session.errors.length > 0 ? ": " + session.errors.join(" | ") : ""}`);
    } finally {
        session.client.close();
        session.service.detach();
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
