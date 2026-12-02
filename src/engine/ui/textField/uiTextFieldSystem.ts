import {System} from "../../core";
import type {Entity} from "../../core";
import {PointerButton} from "../../input/pointerButton";
import {COLLAPSE_SELECTION, EXTEND_SELECTION} from "../text/textEditing";
import type {TextEditing} from "../text/textEditing";
import {UiContentDrawers} from "../node/uiContentDrawers";
import {UiEvents} from "../input/uiEvents";
import type {UiEvent, UiEventType} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {UiInputSystemGroup} from "../input/uiInputSystemGroup";
import {UiTextField} from "./uiTextField";
import {UiTextFieldDrawer} from "./uiTextFieldDrawer";
import {UiTextFieldEdit} from "./uiTextFieldEdit";
import {UiFocusSystem} from "../input/uiFocusSystem";
import type {SystemCtor} from "../../core/system";

function editsField(type: UiEventType): boolean {
    return type === "focus" || type === "blur" || type === "press" || type === "drag" || type === "doubleClick";
}

export class UiTextFieldSystem extends System {
    private readonly _fields = this.createEntityQuery([UiTextField]);
    private readonly _drawer = new UiTextFieldDrawer(this);
    private _edit!: UiTextFieldEdit;

    override systemGroup() {
        return UiInputSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiFocusSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._fields);
        this.world.resources.getOrCreate(UiEvents);
        this.world.resources.getOrCreate(UiFocus);
        this._edit = new UiTextFieldEdit(this.world);
        this.world.resources.getOrCreate(UiContentDrawers).add(this._drawer);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiContentDrawers)?.remove(this._drawer);
    }

    onUpdate() {
        const resources = this.world.resources;
        const events = resources.getOrCreate(UiEvents).events;
        const focus = resources.getOrCreate(UiFocus);
        const count = events.length;
        for (let i = 0; i < count; i++) this.apply(events[i], focus);
        this.keepCaretVisible(focus.focused);
    }

    private apply(event: UiEvent, focus: UiFocus): void {
        if (!editsField(event.type)) return;
        const editing = this._edit.open(event.target);
        if (editing === undefined) return;
        switch (event.type) {
            case "focus":
                this.focused(editing, focus.focusVisible);
                break;
            case "blur":
                this.blurred(editing);
                break;
            case "press":
                if (event.button === PointerButton.Left) editing.placeCaretAt(this._edit.pointerColumn(event.x), event.shift);
                break;
            case "drag":
                if (event.button === PointerButton.Left) editing.placeCaretAt(this._edit.pointerColumn(event.x), EXTEND_SELECTION);
                break;
            case "doubleClick":
                if (event.button === PointerButton.Left) editing.selectWordAt(this._edit.pointerColumn(event.x));
                break;
        }
        this._edit.close();
    }

    private focused(editing: TextEditing, byKeyboard: boolean): void {
        this._edit.commit();
        if (!byKeyboard) return;
        if (this._edit.field.selectOnFocus) editing.selectAll();
        else editing.moveEnd(COLLAPSE_SELECTION);
    }

    private blurred(editing: TextEditing): void {
        this._edit.endComposition();
        if (this._edit.dirty) this._edit.submit();
        editing.collapse();
    }

    private keepCaretVisible(focused: Entity): void {
        if (this._edit.open(focused) !== undefined) this._edit.close();
    }
}
