import type {Component, Entity, EntityManager} from "../core";
import {NO_MODIFIERS} from "../input/inputEvent";
import type {InputEvent, Modifiers} from "../input/inputEvent";
import {keyForCharacter} from "../input/key";
import type {Key} from "../input/key";
import {PointerButton} from "../input/pointerButton";
import {Children} from "../translation/children";
import {Parent} from "../translation/parent";
import {UiRect} from "../ui/node/uiRect";
import {UiScale} from "../ui/node/uiScale";
import {UiSize} from "../ui/node/uiSize";
import {UiSortOrder} from "../ui/node/uiSortOrder";
import {UiText} from "../ui/node/uiText";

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
