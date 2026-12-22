import {Unchanged} from "../../core";
import type {System, SystemCtor} from "../../core";
import {PointerButton} from "../../input/pointerButton";
import {EXTEND_SELECTION} from "../text/textEditing";
import {UiEvents} from "../input/uiEvents";
import type {UiEvent} from "../input/uiEvents";
import {UiControlSystem} from "../input/uiControlSystem";
import {UiKeyboardSystem} from "../input/uiKeyboardSystem";
import {UiTextFieldEdit} from "../textField/uiTextFieldEdit";
import {UiTextFieldState} from "../textField/uiTextFieldState";
import {UiTextFieldSystem} from "../textField/uiTextFieldSystem";
import {installMultiLineEditing} from "./textAreaEditing";
import {UiTextArea} from "./uiTextArea";
import {UiTextAreaKeys} from "./uiTextAreaKeys";
import {UiTextAreaPointer} from "./uiTextAreaPointer";
import {UiTextAreaCaretSystem} from "./uiTextAreaCaretSystem";
import {UiTextAreaDrawerSystem} from "./uiTextAreaDrawerSystem";

const AREA_FIELD_STATES = {write: {state: UiTextFieldState}};

function placesCaret(event: UiEvent): boolean {
    const type = event.type;
    return (type === "press" || type === "drag" || type === "doubleClick") && event.button === PointerButton.Left;
}

export class UiTextAreaSystem extends UiControlSystem {
    private readonly _areas = this.createEntityQuery([UiTextArea, UiTextFieldState]);
    private _edit!: UiTextFieldEdit;
    private _pointer!: UiTextAreaPointer;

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
        this.useKeys(new UiTextAreaKeys(this.world));
    }

    onUpdate() {
        this._areas.stream(AREA_FIELD_STATES).consume(({state}) => installMultiLineEditing(state) ? undefined : Unchanged);
        const events = this.world.resources.getOrCreate(UiEvents).events;
        for (let i = 0; i < events.length; i++) {
            if (placesCaret(events[i])) this.placeCaret(events[i]);
        }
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

export const UI_TEXT_AREA_SYSTEMS: readonly SystemCtor<System>[] = [UiTextAreaSystem, UiTextAreaCaretSystem, UiTextAreaDrawerSystem];
