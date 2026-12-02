import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {createSystems, EntityCommandBuffer, EntityCommandBufferSystem, NULL_ENTITY, System, World} from "../../core";
import type {Component, Entity, EntityManager} from "../../core";
import {ComponentSchemaRegistry} from "../../scene/componentSchemaRegistry";
import {registerEngineComponentSchemas} from "../../scene/engineComponentSchemas";
import {PrefabAsset} from "../../scene/prefabAsset";
import {prefabSpawnerOf} from "../../scene/prefabSpawner";
import {platformSceneAssetLoader} from "../../scene/sceneAssets";
import {FIRST_SCENE_ENTITY_ID, parseSceneDocument, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../../scene/sceneDocument";
import {Input} from "../../input/input";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent, Modifiers} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {PointerButton} from "../../input/pointerButton";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import {TextColor} from "../../rendering/textColor";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {UiBox} from "../node/uiBox";
import {UiButton} from "../controls/uiButton";
import {UI_BUTTON_SYSTEMS} from "../controls/uiButtonSystems";
import {UiDropdown} from "../dropdown/uiDropdown";
import {UiDropdownState} from "../dropdown/uiDropdownState";
import {UI_DROPDOWN_SYSTEMS} from "../dropdown/uiDropdownSystems";
import {UiEvents} from "../input/uiEvents";
import {POINTER_FOCUS, UiFocus} from "../input/uiFocus";
import {UiFocusable} from "../input/uiFocusable";
import {EMITS_CANCEL, WITHOUT_CANCEL} from "./uiHierarchyClose";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiInteractable} from "../input/uiInteractable";
import {UiLayout} from "../node/uiLayout";
import {UiModal} from "./uiModal";
import {closeUiModal, modalContaining} from "./uiModalClose";
import {UiModalStack} from "./uiModalStack";
import {UI_MODAL_SYSTEMS} from "./uiModalSystems";
import {builtInUiModalTheme, UiModalTheme} from "./uiModalTheme";
import {UiOffset} from "../node/uiOffset";
import {UI_POPUP_SORT_ORDER} from "./uiPopup";
import {UI_POPUP_SYSTEMS} from "./uiPopupSystems";
import {UiRect} from "../node/uiRect";
import {UiShortcut} from "../input/uiShortcut";
import {UiSize} from "../node/uiSize";
import {UiSortOrder} from "../node/uiSortOrder";
import {UiText} from "../node/uiText";
import {UiTextField} from "../textField/uiTextField";
import {NOT_IN_TREE, UiTreeIndex} from "../node/uiTreeIndex";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const PAGE_BUTTON_WIDTH = 6;
const DIALOG_WIDTH = 12;
const DIALOG_HEIGHT = 4;
const DIALOG_BUTTON_WIDTH = 4;
const BACKDROP_X = 1;
const BACKDROP_Y = 10;
const LIST_X = 30;
const SMALL_MODAL_X = 20;
const SMALL_MODAL_Y = 4;
const NO_FOCUS = "none";
const SAVE_CHORD = "ctrl+s";
const TYPED_NAME = "ab";
const CTRL: Modifiers = {...NO_MODIFIERS, ctrl: true};
const SHIFT: Modifiers = {...NO_MODIFIERS, shift: true};
const SETTLING_FRAMES = 3;
const PREFAB_ENTITY_COUNT = 3;
const PREFAB_ENTITY_ENABLED = true;
const MODAL_PREFAB_PATH = "prefabs/confirm.prefab.json";
const WATCHED_EVENTS: ReadonlySet<string> = new Set(["pointerEnter", "press", "click", "wheel", "shortcut", "cancel", "change"]);

class GameplayBufferSystem extends System {
    public readonly buffer = new EntityCommandBuffer();

    onUpdate() {
        if (!this.buffer.isEmpty) this.buffer.playback(this.entityManager);
    }
}

interface OpenedModal {
    readonly modal: Entity;
    readonly dialog: Entity;
    readonly stops: readonly Entity[];
}

function component<T extends Component>(entityManager: EntityManager, entity: Entity, ctor: new () => T): T {
    const found = entityManager.getComponent<T>(entity, ctor);
    if (found === undefined) throw new Error(`entity ${entity} has no ${ctor.name}`);
    return found;
}

function attach(entityManager: EntityManager, parent: Entity, children: readonly Entity[]): void {
    entityManager.addComponent(parent, new Children(...children));
    for (const child of children) entityManager.addComponent(child, new Parent(parent));
}

function fixedSize(width: number, height: number): UiSize {
    return Object.assign(new UiSize(), {widthMode: "fixed", heightMode: "fixed", width, height});
}

function label(text: string): UiText {
    return Object.assign(new UiText(), {text});
}

function tap(key: Key, modifiers: Modifiers = NO_MODIFIERS): InputEvent[] {
    return [{type: "keyDown", key, repeat: false, ...modifiers}, {type: "keyUp", key, ...modifiers}];
}

function pointer(type: "pointerDown" | "pointerUp" | "pointerMove", x: number, y: number): InputEvent {
    if (type === "pointerMove") return {type, x, y, ...NO_MODIFIERS};
    return {type, button: PointerButton.Left, x, y, ...NO_MODIFIERS};
}

describe("UiModalSystem", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;
    let page: Entity;
    let save: Entity;
    let list: Entity;
    let names: Map<Entity, string>;

    function create(name: string, components: readonly Component[]): Entity {
        const entity = entityManager.createEntity(name, components);
        names.set(entity, name);
        return entity;
    }

    function control(name: string, width: number, ...extra: Component[]): Entity {
        return create(name, [new UiInteractable(), new UiFocusable(), fixedSize(width, 1), label(name), ...extra]);
    }

    function dialogWith(children: readonly Entity[]): Entity {
        const layout = Object.assign(new UiLayout(), {direction: "row"});
        const dialog = create("dialog", [new UiBox(), layout, fixedSize(DIALOG_WIDTH, DIALOG_HEIGHT)]);
        attach(entityManager, dialog, children);
        return dialog;
    }

    function spawnModal(fields: Partial<UiModal> = {}, children?: readonly Entity[], name = "modal"): OpenedModal {
        const stops = children ?? [control("yes", DIALOG_BUTTON_WIDTH), control("no", DIALOG_BUTTON_WIDTH)];
        const dialog = dialogWith(stops);
        const modal = create(name, [Object.assign(new UiModal(), fields)]);
        attach(entityManager, modal, [dialog]);
        return {modal, dialog, stops};
    }

    function openModal(fields: Partial<UiModal> = {}, children?: readonly Entity[], name = "modal"): OpenedModal {
        const opened = spawnModal(fields, children, name);
        world.step();
        world.step();
        return opened;
    }

    function frame(...events: readonly InputEvent[]): string[] {
        for (const event of events) input.enqueue(event);
        world.step();
        return world.resources.get(UiEvents).events.filter(event => WATCHED_EVENTS.has(event.type)).map(event => `${event.type} ${names.get(event.target)}`);
    }

    function pressAndRelease(x: number, y: number): string[] {
        return [...frame(pointer("pointerMove", x, y), pointer("pointerDown", x, y)), ...frame(pointer("pointerUp", x, y))];
    }

    function centreOf(entity: Entity): [number, number] {
        const rect = component(entityManager, entity, UiRect);
        return [rect.x + rect.width / 2, rect.y + rect.height / 2];
    }

    function focus(entity: Entity, visible: boolean): void {
        world.resources.get(UiFocus).focus(entity, visible);
        world.step();
    }

    function focused(): string {
        const entity = world.resources.get(UiFocus).focused;
        return entity === NULL_ENTITY ? NO_FOCUS : names.get(entity) ?? String(entity);
    }

    function focusVisible(): boolean {
        return world.resources.get(UiFocus).focusVisible;
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_MODAL_SYSTEMS]);
        entityManager = world.entityManager;
        input = world.resources.getOrCreate(Input);
        names = new Map();
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = component(entityManager, camera, ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        save = control("save", PAGE_BUTTON_WIDTH);
        const wheeled = Object.assign(new UiInteractable(), {click: false, wheel: true});
        list = create("list", [wheeled, fixedSize(PAGE_BUTTON_WIDTH, 1), Object.assign(new UiOffset(), {x: LIST_X}), label("list")]);
        const shortcut = Object.assign(new UiShortcut(), {chord: SAVE_CHORD, name: "save"});
        page = create("page", [Object.assign(new UiLayout(), {align: "start"}), shortcut]);
        attach(entityManager, page, [save, list]);
        world.step();
    });

    test("a modal covers the screen above every root, centres its dialog and styles it from the built-in theme", () => {
        const opened = openModal();
        const backdrop = component(entityManager, opened.modal, UiRect), dialog = component(entityManager, opened.dialog, UiRect);
        expect([backdrop.x, backdrop.y, backdrop.width, backdrop.height]).toEqual([0, 0, SCREEN_WIDTH, SCREEN_HEIGHT]);
        expect([dialog.x, dialog.y]).toEqual([(SCREEN_WIDTH - DIALOG_WIDTH) / 2, (SCREEN_HEIGHT - DIALOG_HEIGHT) / 2]);
        const tree = world.resources.get(UiTreeIndex);
        expect([component(entityManager, opened.modal, UiSortOrder).order, tree.entities[tree.roots[tree.roots.length - 1]]]).toEqual([UI_POPUP_SORT_ORDER, opened.modal]);
        const style = builtInUiModalTheme();
        const box = component(entityManager, opened.dialog, UiBox), layout = component(entityManager, opened.dialog, UiLayout);
        expect([box.background, box.border, box.borderColor, layout.paddingLeft, layout.paddingTop, layout.gap]).toEqual([style.background, style.border, style.borderColor, style.paddingX, style.paddingY, style.gap]);
        expect(component(entityManager, opened.modal, UiBox).background).toBe(style.backdrop);
    });

    test("the theme styles the backdrop and dialog, and a modal's own fields beat the theme", () => {
        world.resources.insert(Object.assign(new UiModalTheme(), {backdrop: TextColor.BRIGHT_BLACK, background: TextColor.BLUE, border: "thick", gap: 2}));
        const opened = openModal({border: "double", paddingX: 3});
        const box = component(entityManager, opened.dialog, UiBox), layout = component(entityManager, opened.dialog, UiLayout);
        expect([component(entityManager, opened.modal, UiBox).background, box.background, box.border, layout.paddingLeft, layout.gap]).toEqual([TextColor.BRIGHT_BLACK, TextColor.BLUE, "double", 3, 2]);
    });

    test("a modal that does not take its backdrop from the theme uses its own, so the default colour leaves it see-through", () => {
        world.resources.insert(new UiModalTheme()).backdrop = TextColor.BRIGHT_BLACK;
        const seeThrough = openModal({backdropFromTheme: false});
        const tinted = openModal({backdropFromTheme: false, backdrop: TextColor.BLUE}, [control("ok", DIALOG_BUTTON_WIDTH)], "tinted");
        const themed = openModal({}, [control("fine", DIALOG_BUTTON_WIDTH)], "themed");
        const backdropOf = (modal: Entity) => component(entityManager, modal, UiBox).background;
        expect([backdropOf(seeThrough.modal), backdropOf(tinted.modal), backdropOf(themed.modal)]).toEqual([TextColor.DEFAULT, TextColor.BLUE, TextColor.BRIGHT_BLACK]);
    });

    test("opening moves focus to the first stop inside, with the ring only if the focus before showed one, and closing returns it", () => {
        focus(save, true);
        const opened = openModal();
        expect([focused(), focusVisible()]).toEqual(["yes", true]);
        closeUiModal(world, opened.modal, WITHOUT_CANCEL);
        world.step();
        expect([focused(), focusVisible(), entityManager.exists(opened.modal), entityManager.exists(opened.stops[0])]).toEqual(["save", true, false, false]);
        focus(save, POINTER_FOCUS);
        const again = openModal();
        expect([focused(), focusVisible()]).toEqual(["yes", false]);
        expect(modalContaining(world, again.stops[1])).toBe(again.modal);
    });

    test("in the frame a modal appears, before it is laid out, focus is already on the modal so keys skip what is below, and it moves to the first stop once laid out", () => {
        focus(save, true);
        spawnModal();
        expect([frame(...tap(Key.S, CTRL), ...tap(Key.Enter)), focused(), input.keyboardClaimed]).toEqual([[], "modal", true]);
        world.step();
        expect([focused(), focusVisible()]).toEqual(["yes", true]);
    });

    test("Tab in the frame a modal appears stays on the modal instead of walking the page", () => {
        const other = control("other", PAGE_BUTTON_WIDTH);
        attach(entityManager, page, [save, list, other]);
        world.step();
        focus(save, true);
        spawnModal();
        frame(...tap(Key.Tab));
        const focusedThisFrame = world.resources.get(UiEvents).events.filter(event => event.type === "focus").map(event => names.get(event.target));
        expect([focusedThisFrame, focused(), input.keyboardClaimed]).toEqual([["modal"], "modal", true]);
        world.step();
        expect(focused()).toBe("yes");
    });

    test("a click in the frame a modal appears never reaches the page below it", () => {
        const [saveX, saveY] = centreOf(save);
        expect(frame(pointer("pointerMove", saveX, saveY))).toEqual(["pointerEnter save"]);
        spawnModal();
        expect(frame(pointer("pointerDown", saveX, saveY), pointer("pointerUp", saveX, saveY))).toEqual([]);
        world.step();
        expect([focused(), input.pointerClaimed]).toEqual(["yes", true]);
    });

    test("presses, hover and the wheel never reach the roots below, even where the backdrop draws nothing", () => {
        const [listX, listY] = centreOf(list);
        expect(frame(pointer("pointerMove", listX, listY), {type: "wheel", delta: 1, x: listX, y: listY, ...NO_MODIFIERS})).toEqual(["pointerEnter list", "wheel list"]);
        frame(pointer("pointerMove", BACKDROP_X, BACKDROP_Y));
        openModal();
        expect(TextColor.isDefault(builtInUiModalTheme().backdrop)).toBe(true);
        const [saveX, saveY] = centreOf(save);
        expect(pressAndRelease(saveX, saveY)).toEqual([]);
        expect(frame(pointer("pointerMove", listX, listY), {type: "wheel", delta: 1, x: listX, y: listY, ...NO_MODIFIERS})).toEqual([]);
        expect([input.pointerClaimed, focused()]).toEqual([true, "yes"]);
    });

    test("a modal sized and placed by its own UiSize and UiOffset still blocks every root below, and a press outside it is a backdrop press", () => {
        const opened = spawnModal({dismissOnBackdropPress: true});
        entityManager.addComponent(opened.modal, fixedSize(DIALOG_WIDTH + 2, DIALOG_HEIGHT + 2));
        entityManager.addComponent(opened.modal, Object.assign(new UiOffset(), {x: SMALL_MODAL_X, y: SMALL_MODAL_Y}));
        entityManager.addComponent(opened.dialog, Object.assign(new UiOffset(), {x: 1, y: 1}));
        world.step();
        world.step();
        const modalRect = component(entityManager, opened.modal, UiRect);
        expect([modalRect.x, modalRect.width]).toEqual([SMALL_MODAL_X, DIALOG_WIDTH + 2]);
        const [saveX, saveY] = centreOf(save), [listX, listY] = centreOf(list);
        expect(frame(pointer("pointerMove", listX, listY), {type: "wheel", delta: 1, x: listX, y: listY, ...NO_MODIFIERS})).toEqual([]);
        expect(frame(pointer("pointerMove", saveX, saveY), pointer("pointerDown", saveX, saveY))).toEqual(["cancel modal"]);
        expect([frame(pointer("pointerUp", saveX, saveY)), entityManager.exists(opened.modal)]).toEqual([["pointerEnter save"], false]);
    });

    test("a press on the backdrop leaves focus on whatever the modal had focused", () => {
        const opened = openModal();
        frame(...tap(Key.Tab));
        expect(focused()).toBe("no");
        expect(pressAndRelease(BACKDROP_X, BACKDROP_Y)).toEqual([]);
        expect(focused()).toBe("no");
        const dialog = component(entityManager, opened.dialog, UiRect);
        expect(pressAndRelease(dialog.x + dialog.width - 1, dialog.y + dialog.height - 1)).toEqual([]);
        expect(focused()).toBe("no");
    });

    test("Tab and Shift+Tab cycle inside the modal, and keys reach neither the page's shortcuts nor the game", () => {
        expect(frame(...tap(Key.S, CTRL))).toEqual(["shortcut page"]);
        openModal();
        expect(frame(...tap(Key.S, CTRL))).toEqual([]);
        expect(input.keyboardClaimed).toBe(true);
        const visited = [focused()];
        for (const modifiers of [NO_MODIFIERS, NO_MODIFIERS, SHIFT]) {
            frame(...tap(Key.Tab, modifiers));
            visited.push(focused());
        }
        expect(visited).toEqual(["yes", "no", "yes", "no"]);
    });

    test("Esc closes the modal with cancel and returns focus, even with nothing focused; a modal that keeps Esc stays open", () => {
        focus(save, true);
        const opened = openModal();
        expect(frame(...tap(Key.Escape))).toEqual(["cancel modal"]);
        expect([entityManager.exists(opened.modal), focused()]).toEqual([false, "save"]);
        const blurred = openModal();
        world.resources.get(UiFocus).blur();
        world.step();
        expect([focused(), frame(...tap(Key.Escape)), entityManager.exists(blurred.modal)]).toEqual([NO_FOCUS, ["cancel modal"], false]);
        const kept = openModal({dismissOnEscape: false});
        expect([frame(...tap(Key.Escape)), entityManager.exists(kept.modal), input.keyboardClaimed]).toEqual([[], true, true]);
    });

    test("a backdrop press closes only a modal that asks for it, and a press on the dialog never does", () => {
        const kept = openModal();
        expect(pressAndRelease(BACKDROP_X, BACKDROP_Y)).toEqual([]);
        expect(entityManager.exists(kept.modal)).toBe(true);
        closeUiModal(world, kept.modal, WITHOUT_CANCEL);
        world.step();
        focus(save, true);
        const dismissable = openModal({dismissOnBackdropPress: true});
        const dialog = component(entityManager, dismissable.dialog, UiRect);
        expect(pressAndRelease(dialog.x + dialog.width - 1, dialog.y + dialog.height - 1)).toEqual([]);
        expect(pressAndRelease(BACKDROP_X, BACKDROP_Y)).toEqual(["cancel modal"]);
        expect([entityManager.exists(dismissable.modal), focused()]).toEqual([false, "save"]);
    });

    test("a focused text field in the modal takes Esc to revert its edit before the modal closes", () => {
        const name = create("name", [new UiTextField(), fixedSize(DIALOG_BUTTON_WIDTH * 2, 1)]);
        const opened = openModal({}, [name]);
        expect(focused()).toBe("name");
        frame({type: "text", text: TYPED_NAME});
        expect(component(entityManager, name, UiTextField).text).toBe(TYPED_NAME);
        expect([frame(...tap(Key.Escape)), component(entityManager, name, UiTextField).text, entityManager.exists(opened.modal)]).toEqual([["change name", "cancel name"], "", true]);
        expect([frame(...tap(Key.Escape)), entityManager.exists(opened.modal)]).toEqual([["cancel modal"], false]);
    });

    test("stacked modals: the topmost takes focus and Esc, and closing it hands focus back to the one below", () => {
        focus(save, true);
        const lower = openModal();
        const upper = openModal({}, [control("ok", DIALOG_BUTTON_WIDTH)], "upper");
        expect([focused(), world.resources.get(UiFocus).trap]).toEqual(["ok", upper.modal]);
        expect(frame(...tap(Key.Escape))).toEqual(["cancel upper"]);
        expect([focused(), world.resources.get(UiFocus).trap, entityManager.exists(lower.modal)]).toEqual(["yes", lower.modal, true]);
        expect(frame(...tap(Key.Escape))).toEqual(["cancel modal"]);
        expect([focused(), world.resources.get(UiFocus).trap]).toEqual(["save", NULL_ENTITY]);
    });

    test("closing a lower modal leaves the upper one's focus alone and points its return at the lower one's", () => {
        focus(save, true);
        const lower = openModal();
        const upper = openModal({}, [control("ok", DIALOG_BUTTON_WIDTH)], "upper");
        closeUiModal(world, lower.modal, EMITS_CANCEL);
        world.step();
        expect([focused(), world.resources.get(UiFocus).trap]).toEqual(["ok", upper.modal]);
        closeUiModal(world, upper.modal, WITHOUT_CANCEL);
        world.step();
        expect(focused()).toBe("save");
    });

    test("a modal destroyed without closeUiModal frees the keys and returns focus", () => {
        focus(save, true);
        const opened = openModal();
        for (const entity of [...opened.stops, opened.dialog, opened.modal]) entityManager.destroyEntity(entity);
        world.step();
        expect([focused(), world.resources.get(UiFocus).trap, world.resources.get(UiModalStack).count]).toEqual(["save", NULL_ENTITY, 0]);
        expect(frame(...tap(Key.S, CTRL))).toEqual(["shortcut page"]);
    });

    test("a modal without stops leaves nothing focused, and Tab cannot leave it for the page", () => {
        focus(save, true);
        const title = create("title", [label("Saved"), fixedSize(DIALOG_BUTTON_WIDTH * 2, 1)]);
        openModal({}, [title]);
        expect(focused()).toBe(NO_FOCUS);
        frame(...tap(Key.Tab));
        expect(focused()).toBe(NO_FOCUS);
    });

    test("focus moved below the modal is pulled back to its first stop", () => {
        openModal();
        focus(save, true);
        expect(focused()).toBe("yes");
    });

    function bufferOf(): EntityCommandBuffer {
        return world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
    }

    function spawnModalThroughBuffer(name: string): Entity[] {
        const buffer = bufferOf();
        const modal = buffer.createEntity(name, [new UiModal()]);
        const dialog = buffer.createEntity("dialog", [new UiBox(), new UiLayout(), new Parent(modal)]);
        const ok = buffer.createEntity("ok", [new UiInteractable(), new UiFocusable(), label("ok"), new Parent(dialog)]);
        names.set(modal, name);
        return [modal, dialog, ok];
    }

    function cancelled(): string[] {
        return world.resources.get(UiEvents).of("cancel").map(event => names.get(event.target) ?? String(event.target));
    }

    function framesAfterClosing(modal: Entity): (string | number | boolean)[][] {
        const seen: (string | number | boolean)[][] = [];
        for (let i = 0; i < SETTLING_FRAMES; i++) {
            world.step();
            const tree = world.resources.get(UiTreeIndex);
            seen.push([focused(), world.resources.get(UiModalStack).count, world.resources.get(UiFocus).trap === NULL_ENTITY, tree.indexOf(modal) === NOT_IN_TREE]);
        }
        return seen;
    }

    function settledFrames(): (string | number | boolean)[][] {
        return Array.from({length: SETTLING_FRAMES}, () => ["save", 0, true, true]);
    }

    test("a modal spawned through a command buffer and closed in that frame never shows or takes focus, and it and everything below it are destroyed", () => {
        focus(save, true);
        const spawned = spawnModalThroughBuffer("buffered");
        closeUiModal(world, spawned[0], WITHOUT_CANCEL);
        expect(cancelled()).toEqual([]);
        expect(framesAfterClosing(spawned[0])).toEqual(settledFrames());
        expect(spawned.filter(entity => entityManager.exists(entity))).toEqual([]);
        expect(frame(...tap(Key.S, CTRL))).toEqual(["shortcut page"]);
    });

    test("closing a modal spawned through a command buffer with cancel emits cancel at once, as closing an open modal does", () => {
        focus(save, true);
        const opened = openModal();
        closeUiModal(world, opened.modal, EMITS_CANCEL);
        const openCancels = cancelled();
        world.step();
        const spawned = spawnModalThroughBuffer("modal");
        closeUiModal(world, spawned[0], EMITS_CANCEL);
        closeUiModal(world, spawned[0], EMITS_CANCEL);
        expect([openCancels, cancelled()]).toEqual([["modal"], ["modal"]]);
        expect(framesAfterClosing(spawned[0])).toEqual(settledFrames());
        expect(spawned.filter(entity => entityManager.exists(entity))).toEqual([]);
    });

    test("a modal spawned from a prefab and closed in that frame never shows, and the prefab's children are destroyed with it", () => {
        const registry = new ComponentSchemaRegistry();
        registerEngineComponentSchemas(registry);
        const spawner = prefabSpawnerOf(world, registry, platformSceneAssetLoader({files: world.platform.files, inflate: world.platform.inflate}));
        const dialogId = FIRST_SCENE_ENTITY_ID + 1, okId = FIRST_SCENE_ENTITY_ID + 2;
        const prefab = new PrefabAsset(MODAL_PREFAB_PATH, parseSceneDocument({
            format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: [
                {id: FIRST_SCENE_ENTITY_ID, name: "prefabbed", enabled: PREFAB_ENTITY_ENABLED, components: {UiModal: {}}},
                {id: dialogId, name: "dialog", enabled: PREFAB_ENTITY_ENABLED, components: {UiBox: {}, UiLayout: {}, Parent: {entity: FIRST_SCENE_ENTITY_ID}}},
                {id: okId, name: "ok", enabled: PREFAB_ENTITY_ENABLED, components: {UiInteractable: {}, UiFocusable: {}, UiText: {text: "OK"}, Parent: {entity: dialogId}}},
            ],
        }));
        focus(save, true);
        const spawned = spawner.spawn(bufferOf(), prefab);
        closeUiModal(world, spawned.root, WITHOUT_CANCEL);
        expect(framesAfterClosing(spawned.root)).toEqual(settledFrames());
        expect([spawned.entities.length, spawned.entities.filter(entity => entityManager.exists(entity))]).toEqual([PREFAB_ENTITY_COUNT, []]);
    });

    test("a modal closed before a gameplay buffer spawns it between the input group and rendering is never laid out or drawn", () => {
        focus(save, true);
        const buffer = world.getOrCreateSystem(GameplayBufferSystem).buffer;
        const modal = buffer.createEntity("gameplay", [new UiModal()]);
        const dialog = buffer.createEntity("dialog", [new UiBox(), new UiLayout(), fixedSize(DIALOG_WIDTH, DIALOG_HEIGHT), new Parent(modal)]);
        closeUiModal(world, modal, WITHOUT_CANCEL);
        expect(framesAfterClosing(modal)).toEqual(settledFrames());
        expect([modal, dialog].filter(entity => entityManager.exists(entity))).toEqual([]);
    });
});

describe("UiModalSystem with a dropdown inside", () => {
    test("the dropdown's list opens above the modal and choosing an option keeps the modal open", () => {
        const world = new World({platform: new MemoryPlatform()});
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_POPUP_SYSTEMS, ...UI_DROPDOWN_SYSTEMS, ...UI_MODAL_SYSTEMS]);
        const entityManager = world.entityManager;
        const input = world.resources.getOrCreate(Input);
        const camera = entityManager.createEntity("camera", [new Camera()]);
        Object.assign(component(entityManager, camera, ScreenSize), {x: SCREEN_WIDTH, y: SCREEN_HEIGHT});
        const quality = entityManager.createEntity("quality", [Object.assign(new UiDropdown(), {options: ["low", "high"], selected: 0}), Object.assign(new UiButton(), {border: "none"})]);
        const dialog = entityManager.createEntity("dialog", [new UiBox(), new UiLayout()]);
        attach(entityManager, dialog, [quality]);
        const modal = entityManager.createEntity("modal", [new UiModal()]);
        attach(entityManager, modal, [dialog]);
        world.step();
        world.step();
        const optionNames = new Map<Entity, string>();
        const clickAt = (entity: Entity): string[] => {
            const rect = component(entityManager, entity, UiRect);
            const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
            input.enqueue(pointer("pointerMove", x, y));
            input.enqueue(pointer("pointerDown", x, y));
            world.step();
            input.enqueue(pointer("pointerUp", x, y));
            world.step();
            return world.resources.get(UiEvents).events.filter(event => WATCHED_EVENTS.has(event.type)).map(event => `${event.type} ${optionNames.get(event.target) ?? entityManager.nameOf(event.target)}`);
        };
        clickAt(quality);
        world.step();
        const rows = component(entityManager, quality, UiDropdownState).optionRows;
        expect(rows.length).toBe(2);
        optionNames.set(rows[1], "high");
        expect(clickAt(rows[1])).toEqual(["click high", "change quality"]);
        world.step();
        expect([component(entityManager, quality, UiDropdown).selected, entityManager.exists(modal), world.resources.get(UiFocus).focused]).toEqual([1, true, quality]);
    });
});
