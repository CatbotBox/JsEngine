import {afterEach, describe, expect, test} from "../../../engine/testing/harness";
import type {Entity, World} from "../../../engine/core";
import {LocalPosition} from "../../../engine/translation/localPosition";
import {LocalToWorld} from "../../../engine/translation/localToWorld";
import {Parent} from "../../../engine/translation/parent";
import {Color} from "../../../engine/rendering/color";
import {Camera} from "../../../engine/rendering/camera";
import {ScreenSize} from "../../../engine/rendering/screenSize";
import {TextColor} from "../../../engine/rendering/textColor";
import {DEFAULT_TEXT_BACKGROUND_RGB, resolveTextColorRgb} from "../../../engine/rendering/textColorPalette";
import {Sprite} from "../../../engine/rendering/2d/sprite";
import {SpriteImage} from "../../../engine/rendering/2d/spriteImage";
import {EditorOnly, parseSceneDocument} from "../../../engine/scene";
import {UiBox} from "../../../engine/ui/node/uiBox";
import {UiLayout} from "../../../engine/ui/node/uiLayout";
import {UiOffset} from "../../../engine/ui/node/uiOffset";
import {UiSize} from "../../../engine/ui/node/uiSize";
import {MemoryPixelPresenter} from "../../../backends/pixels/memoryPixelPresenter";
import {PixelPresenterResource, PixelRenderTargets} from "../../../backends/pixels/pixelPresenterResource";
import {PixelRenderSystemGroup} from "../../../backends/pixels/pixelRenderSystemGroup";
import type {PixelFrame} from "../../../backends/pixels/pixelFrame";
import {UiPixelPassSystem} from "../../../backends/pixels/uiPixelPassSystem";
import {SpritePixelPassSettings} from "../../../backends/pixels/2d/spritePixelPassSettings";
import {SpritePixelPassSystem} from "../../../backends/pixels/2d/spritePixelPassSystem";
import {ask, disposeEditorWorlds, editorWorld, framesPass} from "./editorServiceTestHarness";
import type {Harnessed} from "./editorServiceTestHarness";

const PRESENTER_WIDTH_PX = 640;
const PRESENTER_HEIGHT_PX = 384;
const HIDDEN_PX = 0;
const PIXELS_PER_UNIT_X = 8;
const PIXELS_PER_UNIT_Y = 16;
const RGBA_BYTES = 4;
const RED_SHIFT_BITS = 16;
const GREEN_SHIFT_BITS = 8;
const RED_BYTE = 0;
const GREEN_BYTE = 1;
const BLUE_BYTE = 2;
const SPRITE_SIDE_PX = 400;
const SPRITE_RGB = Color.hex("#20c040");
const PANEL_COLOR = TextColor.RED;
const PANEL_X = 2;
const PANEL_Y = 1;
const PANEL_WIDTH = 12;
const PANEL_HEIGHT = 6;
const PANEL_PADDING = 1;
const PANEL_GAP = 1;
const CHILD_WIDTH = 4;
const CHILD_HEIGHT = 2;
const WIDER_CHILD = 6;
const DISABLED = false;

interface UiScene {
    camera: Entity;
    panel: Entity;
    first: Entity;
    second: Entity;
}

function fixedSize(width: number, height: number): UiSize {
    return Object.assign(new UiSize(), {widthMode: "fixed", heightMode: "fixed", width, height});
}

function uiScene(world: World, scene: UiScene): void {
    const em = world.entityManager;
    scene.camera = em.createEntity("gameCamera", [new Camera(), new LocalPosition(0, 0, 0), new LocalToWorld(), new ScreenSize()]);
    const sprite = new Sprite();
    sprite.image = SpriteImage.solid(SPRITE_SIDE_PX, SPRITE_SIDE_PX, SPRITE_RGB);
    em.createEntity("backdrop", [new LocalPosition(0, 0, 0), new LocalToWorld(), sprite]);
    scene.panel = em.createEntity("panel", [
        Object.assign(new UiBox(), {background: PANEL_COLOR}),
        fixedSize(PANEL_WIDTH, PANEL_HEIGHT),
        Object.assign(new UiOffset(), {x: PANEL_X, y: PANEL_Y}),
        Object.assign(new UiLayout(), {direction: "row", paddingLeft: PANEL_PADDING, paddingTop: PANEL_PADDING, paddingRight: PANEL_PADDING, paddingBottom: PANEL_PADDING, gap: PANEL_GAP}),
    ]);
    scene.first = em.createEntity("first", [new Parent(scene.panel), fixedSize(CHILD_WIDTH, CHILD_HEIGHT)]);
    scene.second = em.createEntity("second", [new Parent(scene.panel), fixedSize(CHILD_WIDTH, CHILD_HEIGHT)]);
    world.resources.insert(new SpritePixelPassSettings());
}

function pixelBackend(host: MemoryPixelPresenter): (world: World) => void {
    return world => {
        world.resources.insert(new PixelPresenterResource(host));
        world.getOrCreateSystem(PixelRenderSystemGroup);
        world.getOrCreateSystem(SpritePixelPassSystem);
        world.getOrCreateSystem(UiPixelPassSystem);
    };
}

function rgbAt(frame: PixelFrame, unitX: number, unitY: number): number {
    const base = (Math.floor(unitY * PIXELS_PER_UNIT_Y) * frame.widthPx + Math.floor(unitX * PIXELS_PER_UNIT_X)) * RGBA_BYTES;
    const rgba = frame.rgba;
    return (rgba[base + RED_BYTE] << RED_SHIFT_BITS) | (rgba[base + GREEN_BYTE] << GREEN_SHIFT_BITS) | rgba[base + BLUE_BYTE];
}

function containsRgb(frame: PixelFrame, rgb: Color): boolean {
    for (let unitY = 0; unitY < frame.heightPx / PIXELS_PER_UNIT_Y; unitY++) {
        for (let unitX = 0; unitX < frame.widthPx / PIXELS_PER_UNIT_X; unitX++) if (rgbAt(frame, unitX, unitY) === rgb) return true;
    }
    return false;
}

function openedUiView(harnessed: Harnessed): MemoryPixelPresenter {
    const presenter = new MemoryPixelPresenter({widthPx: PRESENTER_WIDTH_PX, heightPx: PRESENTER_HEIGHT_PX});
    harnessed.service.showUiView({kind: "pixels", presenter, presentedFrames: () => presenter.frames.length});
    return presenter;
}

afterEach(disposeEditorWorlds);

describe("the UI view", () => {
    test("draws the UI alone on its own editor-only camera while editing, and the Game view still draws the world under it", async () => {
        const scene = {} as UiScene;
        const host = new MemoryPixelPresenter({widthPx: PRESENTER_WIDTH_PX, heightPx: PRESENTER_HEIGHT_PX});
        const harnessed = editorWorld(world => {
            uiScene(world, scene);
            pixelBackend(host)(world);
        });
        const uiPresenter = openedUiView(harnessed);
        expect(await framesPass(harnessed)).toBe(true);
        const panelRgb = resolveTextColorRgb(PANEL_COLOR, DEFAULT_TEXT_BACKGROUND_RGB);
        const ui = uiPresenter.lastFrame!, game = host.lastFrame!;
        expect([rgbAt(game, PANEL_X, PANEL_Y), rgbAt(ui, PANEL_X, PANEL_Y)]).toEqual([panelRgb, panelRgb]);
        expect([containsRgb(game, SPRITE_RGB), containsRgb(ui, SPRITE_RGB)]).toEqual([true, false]);
        expect([ui.widthPx, ui.heightPx]).toEqual([PRESENTER_WIDTH_PX, PRESENTER_HEIGHT_PX]);

        const world = harnessed.world, entityManager = world.entityManager;
        const camera = harnessed.service.uiViewCamera!;
        expect([entityManager.hasComponent(camera, EditorOnly), entityManager.isEnabled(camera)]).toEqual([true, DISABLED]);
        expect((await ask(harnessed, {op: "listEntities"})).entities.some(entity => entity.entity === camera)).toBe(false);
        expect(parseSceneDocument((await ask(harnessed, {op: "saveScene"})).sceneText).entities.some(record => record.name === "UI View Camera")).toBe(false);

        harnessed.service.closeUiView();
        expect([entityManager.exists(camera), world.resources.tryGet(PixelRenderTargets)]).toEqual([false, undefined]);
    });

    test("picks the topmost laid-out node first, and describes the selection with its parent and siblings in draw order", async () => {
        const scene = {} as UiScene;
        const harnessed = editorWorld(world => {
            uiScene(world, scene);
            pixelBackend(new MemoryPixelPresenter({widthPx: PRESENTER_WIDTH_PX, heightPx: PRESENTER_HEIGHT_PX}))(world);
        });
        expect(await framesPass(harnessed)).toBe(true);
        const insideFirst = {x: PANEL_X + PANEL_PADDING + 1, y: PANEL_Y + PANEL_PADDING + 1};
        expect((await ask(harnessed, {op: "pickUiNodes", ...insideFirst})).entities).toEqual([scene.first, scene.panel]);
        expect((await ask(harnessed, {op: "pickUiNodes", x: PANEL_X + PANEL_WIDTH - PANEL_PADDING / 2, y: PANEL_Y + 1})).entities).toEqual([scene.panel]);
        expect((await ask(harnessed, {op: "pickUiNodes", x: 0, y: 0})).entities).toEqual([]);

        const info = await ask(harnessed, {op: "getUiViewInfo", entities: [scene.second]});
        expect(info.nodes.map(node => node.entity)).toEqual([scene.panel, scene.first, scene.second]);
        const [panel, first, second] = info.nodes;
        expect([panel.placement, first.placement, second.placement]).toEqual(["free", "flow", "flow"]);
        expect(panel.rect).toEqual({x: PANEL_X, y: PANEL_Y, width: PANEL_WIDTH, height: PANEL_HEIGHT});
        expect(panel.layout).toEqual({direction: "row", paddingLeft: PANEL_PADDING, paddingTop: PANEL_PADDING, paddingRight: PANEL_PADDING, paddingBottom: PANEL_PADDING, gap: PANEL_GAP});
        expect(second.rect.x).toBe(PANEL_X + PANEL_PADDING + CHILD_WIDTH + PANEL_GAP);
        expect([second.parent, panel.parent, panel.offset]).toEqual([scene.panel, null, {x: PANEL_X, y: PANEL_Y, anchorX: 0, anchorY: 0}]);
        expect(second.size).toEqual({widthMode: "fixed", width: CHILD_WIDTH, heightMode: "fixed", height: CHILD_HEIGHT});
        expect([info.screenWidth, info.screenHeight]).toEqual([PRESENTER_WIDTH_PX / PIXELS_PER_UNIT_X, PRESENTER_HEIGHT_PX / PIXELS_PER_UNIT_Y]);
    });

    test("lays the UI out at the UI view's own size while the Game view has never been shown", async () => {
        const scene = {} as UiScene;
        const harnessed = editorWorld(world => {
            uiScene(world, scene);
            pixelBackend(new MemoryPixelPresenter({widthPx: HIDDEN_PX, heightPx: HIDDEN_PX}))(world);
        });
        openedUiView(harnessed);
        await ask(harnessed, {op: "setSelection", entities: [scene.panel]});
        expect(await framesPass(harnessed)).toBe(true);
        const info = harnessed.service.uiFrameInfo()!;
        expect([info.screenWidth, info.screenHeight]).toEqual([PRESENTER_WIDTH_PX / PIXELS_PER_UNIT_X, PRESENTER_HEIGHT_PX / PIXELS_PER_UNIT_Y]);
        expect(info.nodes.find(node => node.entity === scene.panel)?.rect).toEqual({x: PANEL_X, y: PANEL_Y, width: PANEL_WIDTH, height: PANEL_HEIGHT});
    });

    test("lays out UI edits while editing and playing, and its frames carry the selection as drawn", async () => {
        const scene = {} as UiScene;
        const host = new MemoryPixelPresenter({widthPx: PRESENTER_WIDTH_PX, heightPx: PRESENTER_HEIGHT_PX});
        const harnessed = editorWorld(world => {
            uiScene(world, scene);
            pixelBackend(host)(world);
        });
        openedUiView(harnessed);
        await ask(harnessed, {op: "setSelection", entities: [scene.first]});
        expect(await framesPass(harnessed)).toBe(true);
        expect(harnessed.service.uiFrameInfo()?.nodes.find(node => node.entity === scene.first)?.rect.width).toBe(CHILD_WIDTH);

        await ask(harnessed, {op: "setField", entity: scene.first, typeName: "UiSize", key: "width", value: WIDER_CHILD});
        expect(await framesPass(harnessed)).toBe(true);
        const edited = harnessed.service.uiFrameInfo()!;
        expect(edited.nodes.find(node => node.entity === scene.first)?.rect.width).toBe(WIDER_CHILD);
        expect(edited.nodes.find(node => node.entity === scene.second)?.rect.x).toBe(PANEL_X + PANEL_PADDING + WIDER_CHILD + PANEL_GAP);
        expect(edited.presentedFrames).toBeGreaterThan(0);

        await ask(harnessed, {op: "setMode", mode: "play"});
        await ask(harnessed, {op: "setField", entity: scene.first, typeName: "UiSize", key: "width", value: CHILD_WIDTH});
        expect(await framesPass(harnessed)).toBe(true);
        expect(harnessed.service.uiFrameInfo()?.nodes.find(node => node.entity === scene.first)?.rect.width).toBe(CHILD_WIDTH);
    });
});
