import {EditorAppGameView} from "../../src/editor/app/scripts/components";
import {EditorAppProject} from "../../src/editor/app/scripts/editorAppProject";
import {EditorAppGameInputSystem} from "../../src/editor/app/scripts/gameInput";
import {FakeProjectWorldSession} from "../../src/editor/model/fakeProjectWorldSession";
import type {ProjectWorker} from "../../src/editor/model/projectWorker";
import {ProjectWorldWorker} from "../../src/editor/model/projectWorldWorker";
import type {ProjectFileSystem} from "../../src/editor/project/projectFileSystem";
import {createSystems, World} from "../../src/engine/core";
import type {Entity} from "../../src/engine/core";
import {Input, Key, NO_MODIFIERS, PointerButton} from "../../src/engine/input";
import type {InputEvent, Modifiers} from "../../src/engine/input";
import {Camera, ScreenSize} from "../../src/engine/rendering";
import {MemoryFileSource, MemoryPlatform, MemoryUiHost} from "../../src/engine/testing";
import {FREE_RUNNING} from "../../src/engine/tasks";
import {Parent} from "../../src/engine/translation";
import {
    UI_INPUT_SYSTEMS, UiClipboard, UiDrawListSystem, UiFocusable, UiFocusScope, UiHost, UiInteractable, UiLayout, UiScale, UiSize, UiTextField,
    UiText, UiTextFieldState, UiWorldView,
} from "../../src/engine/ui";
import type {UiScreenRect, UiTextInputState} from "../../src/engine/ui";
import {PageConnection} from "../../src/hosts/web/worldWorkerPlatform";
import type {WorldWorkerScope} from "../../src/hosts/web/worldWorkerPlatform";
import type {WorldToPageMessage} from "../../src/hosts/web/worldWorkerProtocol";

type MessageListener = (event: {readonly data: unknown}) => void;

interface HostCase {
    readonly label: string;
    readonly nativeClipboardEvents: boolean;
    readonly rootScale: number;
}

interface Nesting {
    readonly outer: World;
    readonly inner: World;
    readonly host: MemoryUiHost;
    readonly projectWorld: ProjectWorldWorker;
    readonly field: Entity;
}

const WORKER_URL = "/__project/p1/worker.js";
const VIEW_COLUMNS = 40;
const VIEW_ROWS = 12;
const VIEW_LEFT = 4;
const VIEW_TOP = 2;
const OUTER_SCREEN_WIDTH = 100;
const OUTER_SCREEN_HEIGHT = 40;
const FIELD_LEFT = 1;
const FIELD_TOP = 2;
const FIELD_WIDTH = 20;
const FIELD_TEXT = "ab";
const PRESSED_FIELD_COLUMN = FIELD_LEFT + 1;
const COMPOSED = "かな";
const COMPOSED_CARET = 2;
const PASTED = "-pasted";
const OTHER_TEXT = "other";
const OTHER_COLUMN = VIEW_LEFT + VIEW_COLUMNS + 1;
const NO_TEXT = "";
const CTRL: Modifiers = {...NO_MODIFIERS, ctrl: true};
const COMPOSITION_END: InputEvent = {type: "composition", text: NO_TEXT, caret: 0};
const HOST_CASES: readonly HostCase[] = [
    {label: "web and window host (native clipboard events, root scale 2)", nativeClipboardEvents: true, rootScale: 2},
    {label: "terminal host (clipboard keys, OSC 52 writes)", nativeClipboardEvents: false, rootScale: 1},
];

let failures = 0;
function expect(condition: boolean, label: string): void {
    if (!condition) failures++;
    process.stdout.write(`${condition ? "ok  " : "FAIL"} ${label}\n`);
}

function noProjectFiles(): ProjectFileSystem {
    const unsupported = () => Promise.reject(new Error("no project files in this test"));
    return {
        rootLabel: "project",
        list: async () => [],
        read: unsupported,
        readText: unsupported,
        write: unsupported,
        remove: unsupported,
        rename: unsupported,
        makeDirectory: unsupported,
        onChange: () => () => undefined,
    };
}

function inProcessWorker(): {readonly worker: ProjectWorker, readonly scope: WorldWorkerScope} {
    const pageListeners: MessageListener[] = [];
    const worldListeners: MessageListener[] = [];
    const deliver = (listeners: readonly MessageListener[], data: unknown) => {
        for (const listener of [...listeners]) listener({data});
    };
    const worker = {
        postMessage: (message: unknown) => deliver(worldListeners, message),
        addEventListener: (type: "message" | "error", listener: MessageListener) => {
            if (type === "message") pageListeners.push(listener);
        },
        terminate: () => undefined,
    } as ProjectWorker;
    const scope: WorldWorkerScope = {
        postMessage: (message: WorldToPageMessage) => deliver(pageListeners, message),
        addEventListener: (_type, listener) => {
            worldListeners.push(listener);
        },
    };
    return {worker, scope};
}

function screenSized(world: World, width: number, height: number): void {
    const entityManager = world.entityManager;
    const screenSize = entityManager.getComponent<ScreenSize>(entityManager.createEntity("camera", [new Camera()]), ScreenSize)!;
    screenSize.x = width;
    screenSize.y = height;
}

function innerWorldWithField(page: PageConnection): {readonly inner: World, readonly field: Entity} {
    const inner = new World({platform: new MemoryPlatform()});
    inner.getOrCreateSystem(UiDrawListSystem);
    createSystems(inner, UI_INPUT_SYSTEMS);
    inner.resources.insert(page.uiHost());
    page.connectInput(inner.resources.getOrCreate(Input));
    screenSized(inner, VIEW_COLUMNS, VIEW_ROWS);
    const entityManager = inner.entityManager;
    const root = entityManager.createEntity("root", [Object.assign(new UiLayout(), {align: "start", paddingLeft: FIELD_LEFT, paddingTop: FIELD_TOP})]);
    const field = entityManager.createEntity("field", [
        new Parent(root),
        Object.assign(new UiTextField(), {text: FIELD_TEXT, selectOnFocus: false}),
        Object.assign(new UiSize(), {widthMode: "fixed", width: FIELD_WIDTH}),
    ]);
    return {inner, field};
}

function outerWorldWithGameView(session: FakeProjectWorldSession, hostCase: HostCase, host: MemoryUiHost): World {
    const outer = new World({platform: new MemoryPlatform()});
    createSystems(outer, [...UI_INPUT_SYSTEMS, EditorAppGameInputSystem]);
    outer.resources.insert(new UiHost(host));
    screenSized(outer, OUTER_SCREEN_WIDTH, OUTER_SCREEN_HEIGHT);
    outer.resources.getOrCreate(EditorAppProject).session = session;
    const entityManager = outer.entityManager;
    const root = entityManager.createEntity("root", [
        Object.assign(new UiScale(), {scale: hostCase.rootScale}),
        Object.assign(new UiLayout(), {direction: "row", align: "start", paddingLeft: VIEW_LEFT, paddingTop: VIEW_TOP}),
    ]);
    entityManager.createEntity("gameView", [
        new Parent(root),
        Object.assign(new UiSize(), {widthMode: "fixed", width: VIEW_COLUMNS, heightMode: "fixed", height: VIEW_ROWS}),
        Object.assign(new UiWorldView(), {source: session.frames}),
        Object.assign(new UiInteractable(), {click: false, wheel: true}),
        new UiFocusable(),
        new UiFocusScope(),
        new EditorAppGameView(),
    ]);
    entityManager.createEntity("other", [new Parent(root), Object.assign(new UiText(), {text: OTHER_TEXT}), new UiInteractable(), new UiFocusable()]);
    return outer;
}

async function nest(hostCase: HostCase): Promise<Nesting> {
    const {worker, scope} = inProcessWorker();
    const session = new FakeProjectWorldSession("cells");
    session.frames.show(VIEW_COLUMNS, VIEW_ROWS);
    const opening = PageConnection.open(scope, new MemoryFileSource());
    const starting = ProjectWorldWorker.start({
        workerUrl: WORKER_URL,
        runMode: FREE_RUNNING,
        files: noProjectFiles(),
        fetch: () => Promise.reject(new Error("no fetches in this test")),
        frames: session.frames,
        spawnWorker: () => worker,
        createCanvas: () => {
            throw new Error("no canvas on the cells backend");
        },
        onFrame: (_world, frame) => frame.release(),
        onFailed: (_world, text) => expect(false, `the nested world failed: ${text}`),
    });
    const page = await opening;
    const {inner, field} = innerWorldWithField(page);
    page.reportReady();
    const projectWorld = await starting;
    session.textInput = projectWorld.textInput;
    session.sendInput = events => projectWorld.sendInput(events);
    const host = new MemoryUiHost({nativeClipboardEvents: hostCase.nativeClipboardEvents});
    const outer = outerWorldWithGameView(session, hostCase, host);
    return {outer, inner, host, projectWorld, field};
}

function frame(nesting: Nesting, ...events: InputEvent[]): void {
    const input = nesting.outer.resources.getOrCreate(Input);
    for (const event of events) input.enqueue(event);
    nesting.outer.step();
    nesting.inner.step();
    nesting.outer.step();
}

function press(x: number, y: number): InputEvent[] {
    return [{type: "pointerDown", button: PointerButton.Left, x, y, ...NO_MODIFIERS}, {type: "pointerUp", button: PointerButton.Left, x, y, ...NO_MODIFIERS}];
}

function ctrlKey(pressed: Key): InputEvent[] {
    return [{type: "keyDown", key: pressed, repeat: false, ...CTRL}, {type: "keyUp", key: pressed, ...CTRL}];
}

function fieldText(nesting: Nesting): string {
    return nesting.inner.entityManager.getComponent<UiTextField>(nesting.field, UiTextField)!.text;
}

function preeditOf(nesting: Nesting): string {
    return nesting.inner.entityManager.getComponent<UiTextFieldState>(nesting.field, UiTextFieldState)!.preedit;
}

function lastOf<T>(items: readonly T[]): T | undefined {
    return items[items.length - 1];
}

function viewRect(nested: UiScreenRect, scale: number): UiScreenRect {
    return {x: (VIEW_LEFT + nested.x) * scale, y: (VIEW_TOP + nested.y) * scale, width: nested.width * scale, height: nested.height * scale};
}

function sameState(state: UiTextInputState | null | undefined, rect: UiScreenRect): boolean {
    return state?.caretRect !== undefined && JSON.stringify(state.caretRect) === JSON.stringify(rect);
}

async function verify(hostCase: HostCase): Promise<void> {
    const nesting = await nest(hostCase);
    const {host, projectWorld} = nesting;
    const scale = hostCase.rootScale;
    const label = hostCase.label;
    frame(nesting);
    frame(nesting, ...press((VIEW_LEFT + PRESSED_FIELD_COLUMN) * scale, (VIEW_TOP + FIELD_TOP) * scale));
    const nestedCaret = projectWorld.textInput.caretRect;
    expect(nestedCaret !== null, `${label}: a click through the Game view focuses the nested field, which reports its caret`);
    if (nestedCaret === null) return;
    expect(sameState(lastOf(host.textInputStates), viewRect(nestedCaret, scale)), `${label}: the host's IME anchor is the nested caret mapped through the view's corner and scale`);

    frame(nesting, {type: "composition", text: COMPOSED, caret: COMPOSED_CARET});
    expect(preeditOf(nesting) === COMPOSED, `${label}: a composition reaches the nested field as its preedit`);
    frame(nesting, COMPOSITION_END, {type: "text", text: COMPOSED});
    expect(fieldText(nesting).includes(COMPOSED) && preeditOf(nesting) === NO_TEXT, `${label}: the committed composition is typed into the nested field`);

    if (hostCase.nativeClipboardEvents) {
        frame(nesting, {type: "paste", text: PASTED});
    } else {
        nesting.outer.resources.getOrCreate(UiClipboard).text = PASTED;
        frame(nesting, ...ctrlKey(Key.V));
    }
    expect(fieldText(nesting).includes(`${COMPOSED}${PASTED}`), `${label}: a paste lands at the nested caret (got "${fieldText(nesting)}")`);

    frame(nesting, ...ctrlKey(Key.A));
    const allText = fieldText(nesting);
    expect(projectWorld.textInput.copyText === allText, `${label}: the nested selection is reported as copy text`);
    if (hostCase.nativeClipboardEvents) {
        expect(lastOf(host.copyTexts) === allText, `${label}: the host's copy text is the nested selection, ready for a native copy`);
        frame(nesting, {type: "clipboard", command: "cut"});
    } else {
        frame(nesting, ...ctrlKey(Key.C));
        expect(lastOf(host.writtenTexts) === allText, `${label}: Ctrl+C writes the nested selection to the host clipboard`);
        frame(nesting, ...ctrlKey(Key.X));
        expect(host.writtenTexts.length === 2 && lastOf(host.writtenTexts) === allText, `${label}: Ctrl+X writes it again`);
    }
    expect(fieldText(nesting) === NO_TEXT, `${label}: a cut removes the selection from the nested field`);

    frame(nesting, ...press(OTHER_COLUMN * scale, VIEW_TOP * scale));
    expect(lastOf(host.textInputStates) === null, `${label}: focus leaving the Game view hides the host's IME anchor`);
    expect(!hostCase.nativeClipboardEvents || lastOf(host.copyTexts) === NO_TEXT, `${label}: and clears the copy text`);
    nesting.projectWorld.dispose();
}

async function main(): Promise<void> {
    try {
        for (const hostCase of HOST_CASES) await verify(hostCase);
    } catch (error) {
        expect(false, `nested text input: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
    }
    if (failures > 0) {
        console.error(`${failures} nested text input failures`);
        process.exit(1);
    }
    process.stdout.write("nested text input OK\n");
    process.exit(0);
}

void main();
