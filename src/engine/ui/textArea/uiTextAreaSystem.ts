import {System, Unchanged} from "../../core";
import type {SystemCtor} from "../../core";
import {PointerButton} from "../../input/pointerButton";
import {EXTEND_SELECTION} from "../text/textEditing";
import {UiEvents} from "../input/uiEvents";
import type {UiEvent} from "../input/uiEvents";
import {UiInputSystemGroup} from "../input/uiInputSystemGroup";
import {UiKeyHandlers} from "../input/uiKeyHandlers";
import {UiKeyboardSystem} from "../input/uiKeyboardSystem";
import {UiContentDrawers} from "../node/uiContentDrawers";
import {UiTextFieldDrawer} from "../textField/uiTextFieldDrawer";
import {UiTextFieldEdit} from "../textField/uiTextFieldEdit";
import {UiTextFieldState} from "../textField/uiTextFieldState";
import {UiTextFieldSystem} from "../textField/uiTextFieldSystem";
import {installMultiLineEditing} from "./textAreaEditing";
import {UiTextArea} from "./uiTextArea";
import {UiTextAreaDrawer} from "./uiTextAreaDrawer";
import {UiTextAreaKeys} from "./uiTextAreaKeys";
import {UiTextAreaPointer} from "./uiTextAreaPointer";

const AREA_FIELD_STATES = {write: {state: UiTextFieldState}};

function placesCaret(event: UiEvent): boolean {
    const type = event.type;
    return (type === "press" || type === "drag" || type === "doubleClick") && event.button === PointerButton.Left;
}

export class UiTextAreaSystem extends System {
    private readonly _areas = this.createEntityQuery([UiTextArea, UiTextFieldState]);
    private readonly _drawer = new UiTextAreaDrawer(this);
    private _edit!: UiTextFieldEdit;
    private _pointer!: UiTextAreaPointer;
    private _keys!: UiTextAreaKeys;

    override systemGroup() {
        return UiInputSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiTextFieldSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiKeyboardSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._areas);
        this._edit = new UiTextFieldEdit(this.world);
        this._pointer = new UiTextAreaPointer(this.world);
        this._keys = new UiTextAreaKeys(this.world);
        this.world.resources.getOrCreate(UiKeyHandlers).add(this._keys);
    }

    protected override onDestroy(): void {
        const resources = this.world.resources;
        resources.tryGet(UiKeyHandlers)?.remove(this._keys);
        const drawers = resources.tryGet(UiContentDrawers);
        if (drawers === undefined || !drawers.drawers.includes(this._drawer)) return;
        drawers.remove(this._drawer);
        const fieldDrawer = this._drawer.fieldDrawer;
        if (fieldDrawer !== undefined) drawers.add(fieldDrawer);
    }

    onUpdate() {
        this._areas.stream(AREA_FIELD_STATES).consume(({state}) => installMultiLineEditing(state) ? undefined : Unchanged);
        this.drawAreas();
        const events = this.world.resources.getOrCreate(UiEvents).events;
        for (let i = 0; i < events.length; i++) {
            if (placesCaret(events[i])) this.placeCaret(events[i]);
        }
    }

    private drawAreas(): void {
        const drawers = this.world.resources.getOrCreate(UiContentDrawers);
        const fieldDrawer = drawers.drawers.find(drawer => drawer instanceof UiTextFieldDrawer);
        if (fieldDrawer !== undefined) {
            drawers.remove(fieldDrawer);
            this._drawer.wrap(fieldDrawer);
        }
        if (!drawers.drawers.includes(this._drawer)) drawers.add(this._drawer);
    }

    private placeCaret(event: UiEvent): void {
        const target = event.target;
        if (!this.entityManager.exists(target) || !this.entityManager.hasComponent(target, UiTextArea)) return;
        const editing = this._edit.open(target);
        if (editing === undefined) return;
        switch (event.type) {
            case "press":
                this._pointer.placeCaret(target, editing, event.x, event.y, event.shift);
                break;
            case "drag":
                this._pointer.placeCaret(target, editing, event.x, event.y, EXTEND_SELECTION);
                break;
            case "doubleClick":
                this._pointer.selectWord(target, editing, event.x, event.y);
                break;
        }
        this._edit.close();
    }
}
