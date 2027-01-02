import {Unchanged} from "../../core";
import type {System, SystemCtor} from "../../core";
import {PointerButton} from "../../input/pointerButton";
import {UiControlSystem} from "../input/uiControlSystem";
import {UiEvents} from "../input/uiEvents";
import type {UiEvent} from "../input/uiEvents";
import {UiKeyboardSystem} from "../input/uiKeyboardSystem";
import {EXTEND_SELECTION} from "../text/textEditing";
import {UiTextFieldEdit} from "../textField/uiTextFieldEdit";
import {UiTextFieldState} from "../textField/uiTextFieldState";
import {UiTextFieldSystem} from "../textField/uiTextFieldSystem";
import {CodeEditing} from "./codeEditing";
import {UiCodeArea} from "./uiCodeArea";
import {UiCodeAreaDrawerSystem} from "./uiCodeAreaDrawerSystem";
import {UiCodeAreaKeys} from "./uiCodeAreaKeys";
import {UiCodeAreaPointer} from "./uiCodeAreaPointer";
import {UiCodeAreaState} from "./uiCodeAreaState";
import {UiCodeAreaTabSystem} from "./uiCodeAreaTabSystem";
import {UiCodeAreaViewSystem} from "./uiCodeAreaViewSystem";

type CaretEvent = Extract<UiEvent, {readonly type: "press" | "drag" | "doubleClick"}>;

const AREA_FIELD_STATES = {write: {state: UiTextFieldState}};

export class UiCodeAreaSystem extends UiControlSystem {
    private readonly _areas = this.createEntityQuery([UiCodeArea, UiTextFieldState]);
    private _edit!: UiTextFieldEdit;
    private _pointer!: UiCodeAreaPointer;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiTextFieldSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiKeyboardSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._areas);
        this._edit = new UiTextFieldEdit(this.world);
        this._pointer = new UiCodeAreaPointer(this.world);
        this.useKeys(new UiCodeAreaKeys(this.world));
    }

    onUpdate() {
        this._areas.stream(AREA_FIELD_STATES).consume(({state}) => {
            if (state.editing instanceof CodeEditing) return Unchanged;
            const editing = new CodeEditing();
            editing.reset(state.editing?.text ?? state.syncedText);
            state.editing = editing;
            return undefined;
        });
        for (const event of this.world.resources.getOrCreate(UiEvents).events) {
            if ((event.type === "press" || event.type === "drag" || event.type === "doubleClick") && event.button === PointerButton.Left) this.placeCaret(event);
        }
    }

    private placeCaret(event: CaretEvent): void {
        const {entityManager} = this, {target, x, y} = event;
        if (!entityManager.exists(target) || !entityManager.hasComponent(target, UiCodeArea)) return;
        const editing = this._edit.open(target);
        if (editing instanceof CodeEditing) {
            const {layout} = entityManager.getComponent<UiCodeAreaState>(target, UiCodeAreaState)!;
            layout.follow(editing.text, editing.codePoints, entityManager.getComponent<UiCodeArea>(target, UiCodeArea)!.language);
            if (event.type === "doubleClick") this._pointer.selectWord(target, editing, layout, x, y);
            else this._pointer.placeCaret(target, editing, layout, x, y, event.type === "drag" ? EXTEND_SELECTION : event.shift);
        }
        if (editing !== undefined) this._edit.close();
    }
}

export const UI_CODE_AREA_SYSTEMS: readonly SystemCtor<System>[] = [UiCodeAreaTabSystem, UiCodeAreaSystem, UiCodeAreaViewSystem, UiCodeAreaDrawerSystem];
