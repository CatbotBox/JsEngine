import {NULL_ENTITY, Resource} from "../../core";
import type {Entity} from "../../core";
import type {Modifiers} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {PointerButton} from "../../input/pointerButton";
import type {UiDropZone} from "../tree/hierarchyDrop";
import {NO_ROW_INDEX} from "../list/uiRowIndex";
import {NOT_IN_TREE} from "../node/uiTreeIndex";
import type {UiTreeIndex} from "../node/uiTreeIndex";

export type UiEventType =
    | "pointerEnter"
    | "pointerLeave"
    | "press"
    | "release"
    | "click"
    | "doubleClick"
    | "contextMenu"
    | "drag"
    | "wheel"
    | "focus"
    | "blur"
    | "keyDown"
    | "shortcut"
    | "change"
    | "step"
    | "submit"
    | "cancel"
    | "activate"
    | "choose"
    | "dragStart"
    | "dragOver"
    | "drop"
    | "dragCancel"
    | "move"
    | "close";

export interface UiEventFields {
    readonly target: Entity;
    readonly origin: Entity;
    readonly x: number;
    readonly y: number;
}

export interface UiPointerEnterEvent extends UiEventFields {
    readonly type: "pointerEnter";
}

export interface UiPointerLeaveEvent extends UiEventFields {
    readonly type: "pointerLeave";
}

export interface UiButtonEvent<Type extends UiEventType> extends UiEventFields {
    readonly type: Type;
    readonly button: PointerButton;
}

export interface UiPressEvent extends UiButtonEvent<"press">, Modifiers {
}
export type UiReleaseEvent = UiButtonEvent<"release">;
export type UiClickEvent = UiButtonEvent<"click">;
export type UiDoubleClickEvent = UiButtonEvent<"doubleClick">;

export interface UiContextMenuEvent extends UiEventFields {
    readonly type: "contextMenu";
}

export interface UiDragEvent extends UiButtonEvent<"drag">, Modifiers {
    readonly dx: number;
    readonly dy: number;
}

export interface UiWheelEvent extends UiEventFields {
    readonly type: "wheel";
    readonly delta: number;
}

export interface UiFocusEvent extends UiEventFields {
    readonly type: "focus";
}

export interface UiBlurEvent extends UiEventFields {
    readonly type: "blur";
}

export interface UiKeyDownEvent extends UiEventFields, Modifiers {
    readonly type: "keyDown";
    readonly key: Key;
    readonly repeat: boolean;
}

export interface UiShortcutEvent extends UiEventFields {
    readonly type: "shortcut";
    readonly name: string;
}

export interface UiChangeEvent extends UiEventFields {
    readonly type: "change";
}

export interface UiStepEvent extends UiEventFields {
    readonly type: "step";
    readonly index: number;
    readonly steps: number;
    readonly begins: boolean;
}

export interface UiSubmitEvent extends UiEventFields {
    readonly type: "submit";
    readonly index: number;
}

export interface UiCancelEvent extends UiEventFields {
    readonly type: "cancel";
    readonly index: number;
}

export interface UiActivateEvent extends UiEventFields {
    readonly type: "activate";
    readonly index: number;
}

export interface UiChooseEvent extends UiEventFields {
    readonly type: "choose";
    readonly id: string;
}

export interface UiDragStartEvent extends UiEventFields {
    readonly type: "dragStart";
    readonly index: number;
}

export interface UiDragOverEvent extends UiEventFields {
    readonly type: "dragOver";
    readonly index: number;
    readonly zone: UiDropZone;
}

export interface UiDropEvent extends UiEventFields {
    readonly type: "drop";
    readonly index: number;
    readonly zone: UiDropZone;
}

export interface UiDragCancelEvent extends UiEventFields {
    readonly type: "dragCancel";
}

export interface UiMoveEvent extends UiEventFields {
    readonly type: "move";
    readonly index: number;
    readonly zone: UiDropZone;
}

export interface UiCloseEvent extends UiEventFields {
    readonly type: "close";
    readonly index: number;
}

export type UiEvent =
    | UiPointerEnterEvent
    | UiPointerLeaveEvent
    | UiPressEvent
    | UiReleaseEvent
    | UiClickEvent
    | UiDoubleClickEvent
    | UiContextMenuEvent
    | UiDragEvent
    | UiWheelEvent
    | UiFocusEvent
    | UiBlurEvent
    | UiKeyDownEvent
    | UiShortcutEvent
    | UiChangeEvent
    | UiStepEvent
    | UiSubmitEvent
    | UiCancelEvent
    | UiActivateEvent
    | UiChooseEvent
    | UiDragStartEvent
    | UiDragOverEvent
    | UiDropEvent
    | UiDragCancelEvent
    | UiMoveEvent
    | UiCloseEvent;

export type UiEventOfType<Type extends UiEventType> = Extract<UiEvent, {readonly type: Type}>;

const NO_EVENTS: readonly UiEvent[] = [];
const NO_DELTA = 0;
const NO_STEPS = 0;
const NO_NAME = "";
const NO_ID = "";
const UNZONED: UiDropZone = "onto";

export class UiEventRecord {
    public type: UiEventType = "press";
    public target: Entity = NULL_ENTITY;
    public origin: Entity = NULL_ENTITY;
    public x = 0;
    public y = 0;
    public button: PointerButton = PointerButton.Left;
    public dx = NO_DELTA;
    public dy = NO_DELTA;
    public delta = NO_DELTA;
    public key: Key = Key.Escape;
    public repeat = false;
    public ctrl = false;
    public alt = false;
    public shift = false;
    public meta = false;
    public name = NO_NAME;
    public id = NO_ID;
    public index = NO_ROW_INDEX;
    public zone: UiDropZone = UNZONED;
    public steps = NO_STEPS;
    public begins = false;

    public setModifiers(modifiers: Modifiers): void {
        this.ctrl = modifiers.ctrl;
        this.alt = modifiers.alt;
        this.shift = modifiers.shift;
        this.meta = modifiers.meta;
    }
}

export class UiEvents extends Resource {
    private readonly _events: UiEventRecord[] = [];
    private readonly _records: UiEventRecord[] = [];
    private readonly _byType: Readonly<Record<UiEventType, UiEventRecord[]>> = {
        pointerEnter: [],
        pointerLeave: [],
        press: [],
        release: [],
        click: [],
        doubleClick: [],
        contextMenu: [],
        drag: [],
        wheel: [],
        focus: [],
        blur: [],
        keyDown: [],
        shortcut: [],
        change: [],
        step: [],
        submit: [],
        cancel: [],
        activate: [],
        choose: [],
        dragStart: [],
        dragOver: [],
        drop: [],
        dragCancel: [],
        move: [],
        close: [],
    };
    private readonly _typeLists: readonly UiEventRecord[][] = Object.values(this._byType);
    private _tree: UiTreeIndex | undefined;

    public get events(): readonly UiEvent[] {
        return this._events as readonly UiEventFields[] as readonly UiEvent[];
    }

    public beginFrame(tree: UiTreeIndex | undefined): void {
        this.clear();
        this._tree = tree;
    }

    public clear(): void {
        this._events.length = 0;
        for (const list of this._typeLists) list.length = 0;
    }

    public emit(type: UiEventType, target: Entity, origin: Entity, x: number, y: number): UiEventRecord {
        const index = this._events.length;
        let record = this._records[index];
        if (record === undefined) {
            record = new UiEventRecord();
            this._records.push(record);
        }
        record.type = type;
        record.target = target;
        record.origin = origin;
        record.x = x;
        record.y = y;
        record.button = PointerButton.Left;
        record.dx = NO_DELTA;
        record.dy = NO_DELTA;
        record.delta = NO_DELTA;
        record.repeat = false;
        record.ctrl = false;
        record.alt = false;
        record.shift = false;
        record.meta = false;
        record.name = NO_NAME;
        record.id = NO_ID;
        record.index = NO_ROW_INDEX;
        record.zone = UNZONED;
        record.steps = NO_STEPS;
        record.begins = false;
        this._events.push(record);
        this._byType[type].push(record);
        return record;
    }

    public of<Type extends UiEventType>(type: Type): readonly UiEventOfType<Type>[] {
        return this._byType[type] as readonly UiEventFields[] as readonly UiEventOfType<Type>[];
    }

    public clicked(entity: Entity, button: PointerButton = PointerButton.Left): boolean {
        const clicks = this._byType.click;
        for (let i = 0; i < clicks.length; i++) {
            if (clicks[i].target === entity && clicks[i].button === button) return true;
        }
        return false;
    }

    public changed(entity: Entity): boolean {
        return this.targets(this._byType.change, entity);
    }

    public submitted(entity: Entity): boolean {
        return this.targets(this._byType.submit, entity);
    }

    public activated(entity: Entity): boolean {
        return this.targets(this._byType.activate, entity);
    }

    public within(entity: Entity): readonly UiEvent[] {
        let found: UiEvent[] | undefined;
        const events = this.events;
        const ancestor = this._tree?.indexOf(entity) ?? NOT_IN_TREE;
        for (let i = 0; i < events.length; i++) {
            if (this.targetsSubtree(events[i].target, entity, ancestor)) (found ??= []).push(events[i]);
        }
        return found ?? NO_EVENTS;
    }

    private targets(records: readonly UiEventRecord[], entity: Entity): boolean {
        for (let i = 0; i < records.length; i++) {
            if (records[i].target === entity) return true;
        }
        return false;
    }

    private targetsSubtree(target: Entity, entity: Entity, ancestor: number): boolean {
        if (target === entity) return true;
        const tree = this._tree;
        if (tree === undefined || ancestor === NOT_IN_TREE) return false;
        const node = tree.indexOf(target);
        return node > ancestor && node < tree.subtreeEnd[ancestor];
    }
}
