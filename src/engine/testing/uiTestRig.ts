import {createSystems, EntityQuery, World} from "../core";
import type {Component, Entity, EntityManager, System, SystemCtor} from "../core";
import {Input} from "../input/input";
import {NO_MODIFIERS, PointerKind} from "../input/inputEvent";
import type {InputEvent, Modifiers} from "../input/inputEvent";
import {keyForCharacter} from "../input/key";
import type {Key} from "../input/key";
import {PointerButton} from "../input/pointerButton";
import {Camera} from "../rendering/camera";
import {ScreenSize} from "../rendering/screenSize";
import {Children} from "../translation/children";
import {Parent} from "../translation/parent";
import {UiEvents} from "../ui/input/uiEvents";
import {UiFocus} from "../ui/input/uiFocus";
import {UiListRow} from "../ui/list/uiListRow";
import {
    UI_DRAW_CLIP_BOTTOM, UI_DRAW_CLIP_LEFT, UI_DRAW_CLIP_RIGHT, UI_DRAW_CLIP_TOP, UI_DRAW_FLOATS, UI_DRAW_HEIGHT, UI_DRAW_TEXT, UI_DRAW_WIDTH, UI_DRAW_X, UI_DRAW_Y,
} from "../ui/node/uiDrawList";
import type {UiDrawList} from "../ui/node/uiDrawList";
import {UiLayout} from "../ui/node/uiLayout";
import {UiRect} from "../ui/node/uiRect";
import {UiScale} from "../ui/node/uiScale";
import {UiSize} from "../ui/node/uiSize";
import {UiSortOrder} from "../ui/node/uiSortOrder";
import {UiText} from "../ui/node/uiText";
import {MemoryPlatform} from "./memoryPlatform";

export const CTRL: Modifiers = {...NO_MODIFIERS, ctrl: true};
export const SHIFT: Modifiers = {...NO_MODIFIERS, shift: true};
export const ALT: Modifiers = {...NO_MODIFIERS, alt: true};
export const CTRL_SHIFT: Modifiers = {...CTRL, shift: true};

export interface UiTestWorld {
    readonly world: World;
    readonly entityManager: EntityManager;
    readonly camera: Entity;
    readonly screenSize: ScreenSize;
}

export interface DrawnText {
    readonly x: number;
    readonly y: number;
    readonly color: number;
    readonly text: string;
}

export interface DrawnCommand extends DrawnText {
    readonly kind: number;
    readonly width: number;
    readonly height: number;
    readonly clip: readonly number[];
}

export function createUiTestWorld(systems: readonly SystemCtor<System>[], screenWidth: number, screenHeight: number): UiTestWorld {
    const world = new World({platform: new MemoryPlatform()});
    createSystems(world, systems);
    const entityManager = world.entityManager;
    const camera = entityManager.createEntity("camera", [new Camera()]), screenSize = componentOf(entityManager, camera, ScreenSize);
    screenSize.x = screenWidth;
    screenSize.y = screenHeight;
    return {world, entityManager, camera, screenSize};
}

export function stepWith(world: World, events: readonly InputEvent[], stepMs?: number): void {
    const input = world.resources.getOrCreate(Input);
    for (const event of events) input.enqueue(event);
    world.step(stepMs);
}

export function focusOn(world: World, entity: Entity): void {
    world.resources.getOrCreate(UiFocus).focus(entity);
    world.step();
}

export function namedEvents(world: World, types: ReadonlySet<string>): string[] {
    return world.resources.get(UiEvents).events
        .filter(event => types.has(event.type))
        .map(event => `${event.type} ${world.entityManager.nameOf(event.target)}`);
}

export function changesAfter(world: World, events: readonly InputEvent[]): string[] {
    stepWith(world, events);
    return world.resources.get(UiEvents).of("change").map(event => `change ${world.entityManager.nameOf(event.target)}`);
}

export function componentOf<T extends Component>(entityManager: EntityManager, entity: Entity, ctor: new () => T): T {
    const found = entityManager.getComponent<T>(entity, ctor);
    if (found === undefined) throw new Error(`entity ${entity} has no ${ctor.name}`);
    return found;
}

export function attachChildren(entityManager: EntityManager, parent: Entity, children: readonly Entity[]): void {
    const ordered = new Children(...children);
    if (entityManager.hasComponent(parent, Children)) entityManager.setComponent(parent, ordered);
    else entityManager.addComponent(parent, ordered);
    for (const child of children) entityManager.addComponent(child, new Parent(parent));
}

export function spawnRoot(entityManager: EntityManager, children: readonly Entity[], layout: Partial<UiLayout> = {}): Entity {
    const root = entityManager.createEntity("root", [Object.assign(new UiLayout(), {align: "start"}, layout)]);
    attachChildren(entityManager, root, children);
    return root;
}

export function shownListRow(world: World, list: Entity, index: number): Entity {
    let found: Entity | undefined;
    new EntityQuery(world, [UiListRow]).stream({read: {row: UiListRow}}, {includeEntity: true}).forEach(({entity, row}) => {
        if (row.list === list && row.index === index) found = entity;
    });
    if (found === undefined) throw new Error(`no shown row holds index ${index}`);
    return found;
}

export function rectOf(entityManager: EntityManager, entity: Entity): [number, number, number, number] {
    const rect = componentOf(entityManager, entity, UiRect);
    return [rect.x, rect.y, rect.width, rect.height];
}

export function centreOf(entityManager: EntityManager, entity: Entity): [number, number] {
    const rect = componentOf(entityManager, entity, UiRect);
    return [rect.x + rect.width / 2, rect.y + rect.height / 2];
}

export function fixedWidth(width: number): UiSize {
    return Object.assign(new UiSize(), {widthMode: "fixed", width});
}

export function fixedSize(width: number, height: number): UiSize {
    return Object.assign(new UiSize(), {widthMode: "fixed", heightMode: "fixed", width, height});
}

export function labelled(text: string): UiText {
    return Object.assign(new UiText(), {text});
}

export function scaled(scale: number): UiScale {
    return Object.assign(new UiScale(), {scale});
}

export function sortedAt(order: number): UiSortOrder {
    return Object.assign(new UiSortOrder(), {order});
}

export function tapKey(key: Key, modifiers: Modifiers = NO_MODIFIERS): InputEvent[] {
    return [{type: "keyDown", key, repeat: false, ...modifiers}, {type: "keyUp", key, ...modifiers}];
}

export function typeText(text: string): InputEvent[] {
    const events: InputEvent[] = [];
    for (const character of text) {
        const typedKey = keyForCharacter(character);
        if (typedKey !== undefined) events.push({type: "keyDown", key: typedKey.key, repeat: false, ...NO_MODIFIERS, shift: typedKey.shift});
        events.push({type: "text", text: character});
    }
    return events;
}

export function pointerAt(type: "pointerDown" | "pointerUp" | "pointerMove", x: number, y: number, button: PointerButton = PointerButton.Left): InputEvent {
    if (type === "pointerMove") return {type, x, y, ...NO_MODIFIERS};
    return {type, button, x, y, ...NO_MODIFIERS};
}

export function tapAt(type: "pointerDown" | "pointerUp", x: number, y: number): InputEvent {
    return {type, button: PointerButton.Left, x, y, pointerKind: PointerKind.Touch, ...NO_MODIFIERS};
}

export function clickAt(x: number, y: number, button: PointerButton = PointerButton.Left, modifiers: Modifiers = NO_MODIFIERS): InputEvent[] {
    return [{type: "pointerMove", x, y, ...NO_MODIFIERS}, {type: "pointerDown", button, x, y, ...modifiers}, {type: "pointerUp", button, x, y, ...modifiers}];
}

export function wheelAt(x: number, y: number, delta: number): InputEvent {
    return {type: "wheel", delta, x, y, ...NO_MODIFIERS};
}

export function drawnCommandsOf(list: UiDrawList): DrawnCommand[] {
    return Array.from({length: list.count}, (_, command) => {
        const base = command * UI_DRAW_FLOATS, geometry = list.geometry, start = list.glyphStarts[command];
        return {
            kind: list.kinds[command],
            x: geometry[base + UI_DRAW_X],
            y: geometry[base + UI_DRAW_Y],
            width: geometry[base + UI_DRAW_WIDTH],
            height: geometry[base + UI_DRAW_HEIGHT],
            color: list.colors[command],
            clip: [UI_DRAW_CLIP_LEFT, UI_DRAW_CLIP_TOP, UI_DRAW_CLIP_RIGHT, UI_DRAW_CLIP_BOTTOM].map(side => geometry[base + side]),
            text: String.fromCodePoint(...list.glyphs.subarray(start, start + list.glyphCounts[command])),
        };
    });
}

export function drawnTextsOf(list: UiDrawList, kind: number = UI_DRAW_TEXT): DrawnText[] {
    return drawnCommandsOf(list).filter(command => command.kind === kind).map(({x, y, color, text}) => ({x, y, color, text}));
}
