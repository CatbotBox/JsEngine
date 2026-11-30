import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import type {ProjectEntry, ProjectFileSystem} from "../project/projectFileSystem";
import {
    ANIMATION_CLIP_HOOK,
    ANIMATION_FRAME_HOOK,
    ANIMATION_PLAYBACK_HOOK,
    ANIMATION_PREVIEW_HOOK,
} from "../project/editorUiHooks";
import {ANIMATION_PREVIEW_CLASS_NAME, ANIMATION_PLAYBACK_CLASS_NAME, FLIP_X_MARK_TEXT, SELECTED_CLIP_CLASS} from "./animationPreview";
import type {EditorClient} from "./editorClient";
import type {EditorEventSource, EditorSession} from "./editorSession";
import {EditorWorkspace} from "./editorWorkspace";
import {ProjectFilePreview} from "./projectPreview";

const PROJECT_NAME = "Animation preview fixture";
const NO_START_SCENE = null;
const FACTS_CLASS_NAME = "project-preview-facts";
const ERROR_CLASS_NAME = "project-preview-error";
const MAX_SETTLE_TURNS = 20;
const RGBA_BYTES = 4;
const SHEET_PATH = "art/strip.pattern.json";
const SPRITE_ANIMATION_PATH = "anim/hero.spriteanim.json";
const TEXT_ANIMATION_PATH = "anim/blink.textanim.json";
const OTHER_PATH = "notes.txt";
const RED = [255, 0, 0, 255];
const GREEN = [0, 255, 0, 255];
const BLUE = [0, 0, 255, 255];
const WALK_FRAME_MS = 100;
const HIT_FIRST_FRAME_MS = 50;
const HIT_LAST_FRAME_MS = 150;
const BLINK_FRAME_MS = 100;
const ONE_MS = 1;

const SHEET_TEXT = JSON.stringify({
    format: "jsengine-sprite-pattern",
    version: 1,
    rows: ["rgb"],
    palette: [{char: "r", rgb: "#ff0000"}, {char: "g", rgb: "#00ff00"}, {char: "b", rgb: "#0000ff"}],
});

function spriteAnimationText(sheet: string): string {
    return JSON.stringify({
        format: "jsengine-sprite-animation",
        version: 1,
        source: {sheet, frameWidth: 1, frameHeight: 1},
        clips: [
            {name: "walk", frames: [0, 1, 2], frameMs: WALK_FRAME_MS, loop: "Loop"},
            {name: "hit", frames: [2, 0], frameDurationsMs: [HIT_FIRST_FRAME_MS, HIT_LAST_FRAME_MS], loop: "Once", flipX: true},
        ],
    });
}

const REGIONS_ANIMATION_TEXT = JSON.stringify({
    format: "jsengine-sprite-animation",
    version: 1,
    source: {sheet: SHEET_PATH, regions: [{x: 2, y: 0, width: 1, height: 1}, {x: 0, y: 0, width: 2, height: 1}]},
    clips: [{name: "pulse", frames: [0, 1], frameMs: WALK_FRAME_MS, loop: "Loop"}],
});

const TEXT_ANIMATION_TEXT = JSON.stringify({
    format: "jsengine-text-animation",
    version: 1,
    frames: [["ab", "cd"], ["ef", "gh"]],
    clips: [{name: "blink", frames: [0, 1], frameMs: BLINK_FRAME_MS, loop: "PingPong"}],
});

type Listener = () => void;

interface FakeElement {
    readonly tagName: string;
    className: string;
    textContent: string | null;
    title: string;
    width: number;
    height: number;
    paints: number;
    painted: Uint8ClampedArray | undefined;
    isConnected: boolean;
    readonly attributes: Map<string, string>;
    readonly listeners: Map<string, Listener[]>;
    readonly children: FakeElement[];
}

interface FakeAnimationFrames {
    readonly pending: ((stampMs: number) => void)[];
    requested: number;
    nowMs: number;
}

function fakeDocument(frames: FakeAnimationFrames | undefined): Document {
    const stored = new Map<string, string>();
    const localStorage = {getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => void stored.set(key, value)};
    const requestAnimationFrame = (callback: (stampMs: number) => void): number => {
        if (frames === undefined) throw new Error("no animation frames in this fake");
        frames.pending.push(callback);
        return ++frames.requested;
    };
    const document = {
        defaultView: frames === undefined ? {localStorage} : {localStorage, requestAnimationFrame},
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        createElement: (tagName: string): FakeElement => {
            const element: FakeElement & Record<string, unknown> = {
                tagName,
                className: "",
                textContent: null,
                title: "",
                width: 0,
                height: 0,
                paints: 0,
                painted: undefined,
                isConnected: true,
                attributes: new Map(),
                listeners: new Map(),
                children: [],
                ownerDocument: document as unknown as Document,
                classList: {
                    toggle: (name: string, on: boolean) => {
                        const names = element.className.split(" ").filter(part => part.length > 0 && part !== name);
                        if (on) names.push(name);
                        element.className = names.join(" ");
                        return on;
                    },
                },
                setAttribute: (name: string, value: string) => void element.attributes.set(name, value),
                getAttribute: (name: string) => element.attributes.get(name) ?? null,
                addEventListener: (type: string, listener: Listener) => void element.listeners.set(type, [...element.listeners.get(type) ?? [], listener]),
                append: (...children: FakeElement[]) => void element.children.push(...children),
                replaceChildren: (...children: FakeElement[]) => void element.children.splice(0, element.children.length, ...children),
                removeChild: (child: FakeElement) => {
                    element.children.splice(element.children.indexOf(child), 1);
                    return child;
                },
                insertBefore: (child: FakeElement, reference: FakeElement | null) => {
                    const at = element.children.indexOf(child);
                    if (at >= 0) element.children.splice(at, 1);
                    const before = reference === null ? -1 : element.children.indexOf(reference);
                    element.children.splice(before < 0 ? element.children.length : before, 0, child);
                    return child;
                },
                getContext: () => ({
                    createImageData: (width: number, height: number) => ({data: new Uint8ClampedArray(width * height * RGBA_BYTES)}),
                    putImageData: (pixels: {data: Uint8ClampedArray}) => {
                        element.paints++;
                        element.painted = pixels.data.slice();
                    },
                }),
            };
            Object.defineProperty(element, "childNodes", {
                get: () => ({
                    item: (index: number) => element.children[index] ?? null,
                    [Symbol.iterator]: () => element.children[Symbol.iterator](),
                }),
            });
            return element;
        },
    };
    return document as unknown as Document;
}

const workspaces: EditorWorkspace[] = [];

afterEach(() => {
    for (const workspace of workspaces.splice(0)) workspace.stop();
});

function textBytes(text: string): Uint8Array {
    return new TextEncoder().encode(text);
}

function previewOf(contents: ReadonlyMap<string, string>, frames: FakeAnimationFrames | undefined): {preview: ProjectFilePreview, element: FakeElement} {
    const read = async (path: string): Promise<Uint8Array> => {
        const text = contents.get(path);
        if (text === undefined) throw new Error(`missing ${path}`);
        return textBytes(text);
    };
    const files = {read, readText: async (path: string) => new TextDecoder().decode(await read(path))} as unknown as ProjectFileSystem;
    const events: EditorEventSource = {onEvent: () => () => undefined};
    const client = {request: () => new Promise(() => undefined), close: () => undefined} as unknown as EditorClient;
    const session: EditorSession = {client, events, files, project: {name: PROJECT_NAME, startScene: NO_START_SCENE}};
    const document = fakeDocument(frames);
    const workspace = new EditorWorkspace(session, document);
    workspaces.push(workspace);
    const preview = new ProjectFilePreview(document, workspace);
    return {preview, element: preview.element as unknown as FakeElement};
}

function fileEntry(path: string): ProjectEntry {
    return {path, kind: "file", size: 1, mtimeMs: 1};
}

async function settled(element: FakeElement): Promise<void> {
    for (let turn = 0; turn < MAX_SETTLE_TURNS; turn++) {
        if (element.children.some(child => child.className === FACTS_CLASS_NAME)) return;
        await new Promise(resolve => setTimeout(resolve, 0));
    }
    throw new Error("the preview never finished rendering");
}

function facts(element: FakeElement): Map<string, string> {
    const list = element.children.find(child => child.className === FACTS_CLASS_NAME)?.children ?? [];
    const pairs = new Map<string, string>();
    for (let index = 0; index + 1 < list.length; index += 2) pairs.set(list[index].textContent ?? "", list[index + 1].textContent ?? "");
    return pairs;
}

function findAll(root: FakeElement, matches: (element: FakeElement) => boolean): FakeElement[] {
    const found: FakeElement[] = [];
    const visit = (element: FakeElement): void => {
        if (matches(element)) found.push(element);
        element.children.forEach(visit);
    };
    visit(root);
    return found;
}

function hooked(root: FakeElement, hook: string): FakeElement {
    const found = findAll(root, element => element.attributes.has(hook));
    if (found.length !== 1) throw new Error(`expected one element with ${hook}, found ${found.length}`);
    return found[0];
}

function clipRow(root: FakeElement, name: string): FakeElement {
    const found = findAll(root, element => element.attributes.get(ANIMATION_CLIP_HOOK) === name);
    if (found.length !== 1) throw new Error(`expected one row for clip ${name}, found ${found.length}`);
    return found[0];
}

function click(element: FakeElement): void {
    for (const listener of element.listeners.get("click") ?? []) listener();
}

function frameIndex(root: FakeElement): string | undefined {
    return hooked(root, ANIMATION_FRAME_HOOK).attributes.get(ANIMATION_FRAME_HOOK);
}

function playback(root: FakeElement): string | undefined {
    return hooked(root, ANIMATION_PLAYBACK_HOOK).attributes.get(ANIMATION_PLAYBACK_HOOK);
}

function animationFrames(): FakeAnimationFrames {
    return {pending: [], requested: 0, nowMs: 0};
}

function step(frames: FakeAnimationFrames, elapsedMs: number): void {
    frames.nowMs += elapsedMs;
    for (const callback of frames.pending.splice(0)) callback(frames.nowMs);
}

function paintedPixel(canvas: FakeElement): number[] {
    return [...canvas.painted ?? []];
}

async function shownSprite(frames: FakeAnimationFrames | undefined): Promise<FakeElement> {
    const {preview, element} = previewOf(new Map([[SHEET_PATH, SHEET_TEXT], [SPRITE_ANIMATION_PATH, spriteAnimationText(SHEET_PATH)]]), frames);
    preview.show(fileEntry(SPRITE_ANIMATION_PATH));
    await settled(element);
    return element;
}

describe("animation preview", () => {
    test("a sprite animation over a pattern sheet lists its clips, paints frame 0 of the first and starts playing", async () => {
        const frames = animationFrames();
        const element = await shownSprite(frames);
        const sheetFacts = facts(element);
        expect([sheetFacts.get("Kind"), sheetFacts.get("Sheet"), sheetFacts.get("Frame size")]).toEqual(["Sprite Animation", SHEET_PATH, "1 × 1"]);
        const walk = clipRow(element, "walk"), hit = clipRow(element, "hit");
        expect(walk.children.map(child => child.textContent)).toEqual(["walk", "3 frames", "300 ms", "Loop"]);
        expect(hit.children.map(child => child.textContent)).toEqual(["hit", "2 frames", "200 ms", "Once", FLIP_X_MARK_TEXT]);
        expect([walk.className.includes(SELECTED_CLIP_CLASS), walk.attributes.get("aria-selected"), hit.attributes.get("aria-selected")]).toEqual([true, "true", "false"]);
        const canvas = hooked(element, ANIMATION_PREVIEW_HOOK);
        expect([canvas.tagName, canvas.width, canvas.height, canvas.paints, paintedPixel(canvas)]).toEqual(["canvas", 1, 1, 1, RED]);
        expect([frameIndex(element), hooked(element, ANIMATION_FRAME_HOOK).textContent, playback(element), frames.pending.length]).toEqual(["0", "frame 1 / 3", "playing", 1]);
    });

    test("animation frames advance by real elapsed time, paint only on a frame change and wrap a looping clip", async () => {
        const frames = animationFrames();
        const element = await shownSprite(frames);
        const canvas = hooked(element, ANIMATION_PREVIEW_HOOK);
        step(frames, 0);
        step(frames, WALK_FRAME_MS - ONE_MS);
        expect([frameIndex(element), canvas.paints]).toEqual(["0", 1]);
        step(frames, ONE_MS);
        expect([frameIndex(element), canvas.paints, paintedPixel(canvas)]).toEqual(["1", 2, GREEN]);
        step(frames, WALK_FRAME_MS);
        expect([frameIndex(element), paintedPixel(canvas)]).toEqual(["2", BLUE]);
        step(frames, WALK_FRAME_MS);
        expect([frameIndex(element), canvas.paints, paintedPixel(canvas), playback(element)]).toEqual(["0", 4, RED, "playing"]);
    });

    test("clicking another clip previews it from its first frame, and a finished Once clip pauses on its last frame until Play restarts it", async () => {
        const frames = animationFrames();
        const element = await shownSprite(frames);
        const canvas = hooked(element, ANIMATION_PREVIEW_HOOK);
        const hit = clipRow(element, "hit");
        click(hit);
        expect([hit.attributes.get("aria-selected"), clipRow(element, "walk").attributes.get("aria-selected")]).toEqual(["true", "false"]);
        expect([frameIndex(element), hooked(element, ANIMATION_FRAME_HOOK).textContent, paintedPixel(canvas)]).toEqual(["0", "frame 1 / 2", BLUE]);
        step(frames, 0);
        step(frames, HIT_FIRST_FRAME_MS);
        expect([frameIndex(element), paintedPixel(canvas), playback(element)]).toEqual(["1", RED, "playing"]);
        step(frames, HIT_LAST_FRAME_MS);
        expect([frameIndex(element), playback(element), frames.pending.length]).toEqual(["1", "paused", 0]);
        const button = hooked(element, ANIMATION_PLAYBACK_HOOK);
        expect([button.className, button.textContent]).toEqual([ANIMATION_PLAYBACK_CLASS_NAME, "Play"]);
        click(button);
        expect([frameIndex(element), playback(element), button.textContent, frames.pending.length]).toEqual(["0", "playing", "Pause", 1]);
        click(button);
        step(frames, HIT_LAST_FRAME_MS);
        expect([frameIndex(element), playback(element), frames.pending.length]).toEqual(["0", "paused", 0]);
    });

    test("a sprite animation over sheet regions shows the sheet and region count and paints each region", async () => {
        const frames = animationFrames();
        const {preview, element} = previewOf(new Map([[SHEET_PATH, SHEET_TEXT], [SPRITE_ANIMATION_PATH, REGIONS_ANIMATION_TEXT]]), frames);
        preview.show(fileEntry(SPRITE_ANIMATION_PATH));
        await settled(element);
        const regionFacts = facts(element);
        expect([regionFacts.get("Sheet"), regionFacts.get("Regions"), regionFacts.has("Frame size")]).toEqual([SHEET_PATH, "2", false]);
        const canvas = hooked(element, ANIMATION_PREVIEW_HOOK);
        expect([canvas.width, canvas.height, paintedPixel(canvas)]).toEqual([1, 1, BLUE]);
        step(frames, 0);
        step(frames, WALK_FRAME_MS);
        expect([frameIndex(element), canvas.width, canvas.height, paintedPixel(canvas)]).toEqual(["1", 2, 1, [...RED, ...GREEN]]);
    });

    test("a text animation shows its frame rows in the preview and steps through them", async () => {
        const frames = animationFrames();
        const {preview, element} = previewOf(new Map([[TEXT_ANIMATION_PATH, TEXT_ANIMATION_TEXT]]), frames);
        preview.show(fileEntry(TEXT_ANIMATION_PATH));
        await settled(element);
        expect([facts(element).get("Kind"), facts(element).get("Frames")]).toEqual(["Text Animation", "2"]);
        expect(clipRow(element, "blink").children.map(child => child.textContent)).toEqual(["blink", "2 frames", "200 ms", "PingPong"]);
        const stage = hooked(element, ANIMATION_PREVIEW_HOOK);
        expect([stage.tagName, stage.textContent]).toEqual(["pre", "ab\ncd"]);
        step(frames, 0);
        step(frames, BLINK_FRAME_MS);
        expect([stage.textContent, frameIndex(element)]).toEqual(["ef\ngh", "1"]);
    });

    test("without requestAnimationFrame the first frame is painted and the preview stays paused", async () => {
        const element = await shownSprite(undefined);
        const canvas = hooked(element, ANIMATION_PREVIEW_HOOK);
        expect([canvas.paints, paintedPixel(canvas), frameIndex(element), playback(element)]).toEqual([1, RED, "0", "paused"]);
        click(hooked(element, ANIMATION_PLAYBACK_HOOK));
        expect(playback(element)).toBe("paused");
    });

    test("a file that does not parse and an animation whose sheet is missing show a readable error instead of a preview", async () => {
        const bad = previewOf(new Map([[SPRITE_ANIMATION_PATH, "{\"format\": \"jsengine-sprite-animation\", \"version\": 1}"]]), animationFrames());
        bad.preview.show(fileEntry(SPRITE_ANIMATION_PATH));
        await settled(bad.element);
        const badError = bad.element.children.find(child => child.className === ERROR_CLASS_NAME)?.textContent ?? "";
        expect(badError.startsWith(`Sprite animation "${SPRITE_ANIMATION_PATH}": source must be`)).toBe(true);
        const missingSheet = "art/missing.pattern.json";
        const missing = previewOf(new Map([[SPRITE_ANIMATION_PATH, spriteAnimationText(missingSheet)]]), animationFrames());
        missing.preview.show(fileEntry(SPRITE_ANIMATION_PATH));
        await settled(missing.element);
        const missingError = missing.element.children.find(child => child.className === ERROR_CLASS_NAME)?.textContent;
        expect(missingError).toBe(`${SPRITE_ANIMATION_PATH}: cannot read image "${missingSheet}": missing ${missingSheet}`);
        expect(findAll(missing.element, child => child.attributes.has(ANIMATION_PREVIEW_HOOK))).toEqual([]);
    });

    test("no animation frame is requested once another file replaces the preview or its element leaves the document", async () => {
        const frames = animationFrames();
        const {preview, element} = previewOf(new Map([[SHEET_PATH, SHEET_TEXT], [SPRITE_ANIMATION_PATH, spriteAnimationText(SHEET_PATH)], [OTHER_PATH, "hello"]]), frames);
        preview.show(fileEntry(SPRITE_ANIMATION_PATH));
        await settled(element);
        step(frames, 0);
        expect(frames.pending.length).toBe(1);
        preview.show(fileEntry(OTHER_PATH));
        await settled(element);
        step(frames, WALK_FRAME_MS);
        expect([frames.pending.length, findAll(element, child => child.className === ANIMATION_PREVIEW_CLASS_NAME).length]).toEqual([0, 0]);

        preview.show(fileEntry(SPRITE_ANIMATION_PATH));
        await settled(element);
        const root = findAll(element, child => child.className === ANIMATION_PREVIEW_CLASS_NAME)[0];
        root.isConnected = false;
        const requestedBefore = frames.requested;
        step(frames, WALK_FRAME_MS);
        expect([frames.pending.length, frames.requested, playback(element)]).toEqual([0, requestedBefore, "paused"]);
    });
});
