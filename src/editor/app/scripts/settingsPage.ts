import type {Component, Entity} from "@jsengine/engine/core";
import type {TextColor} from "@jsengine/engine/rendering";
import {SCROLLBAR_THICKNESS_UNITS, UiLayout, UiTextField} from "@jsengine/engine/ui";
import type {UiEvents, UiSize} from "@jsengine/engine/ui";
import {fillWidth, fixedWidth, labeledRow, NO_TEXT, rowLayout, showEnabled, showText, textOf, wrappedTextParts} from "./dialogTree";
import {editorAppLookOf} from "./editorAppLook";
import type {EditorAppLook, EditorAppSettingsFormLook} from "./editorAppLook";
import {SETTINGS_FIELD_WIDTH, SETTINGS_LABEL_WIDTH, SETTINGS_TEXT_WIDTH} from "./settingsPageContext";
import type {SettingsPageContext} from "./settingsPageContext";
import {textIn} from "./widgetValues";

interface WidgetHandler {
    readonly widget: Entity;
    readonly clicks: boolean;
    handle(): void;
}

interface PickHandler {
    readonly picker: Entity;
    handle(index: number): void;
}

interface ProblemSlot {
    readonly slot: Entity;
    readonly shown: Entity;
    problems(): readonly string[] | undefined;
}

interface UnderControl {
    readonly row: Entity;
    readonly text: Entity;
}

const LINE_BREAK = "\n";
const ON_CLICK = true;
const ON_CHANGE = false;

export class SettingsPage {
    private readonly _handlers: WidgetHandler[] = [];
    private readonly _picks: PickHandler[] = [];
    private readonly _slots: ProblemSlot[] = [];

    public constructor(public readonly context: SettingsPageContext) {
    }

    public get look(): EditorAppLook {
        return editorAppLookOf(this.context.world);
    }

    public add(parent: Entity, name: string, components: readonly Component[]): Entity {
        return this.context.tree.add(parent, name, components);
    }

    public note(parent: Entity, name: string, text: string): Entity {
        return this.add(parent, name, wrappedTextParts(text, this.noteWidth(), this.look.note));
    }

    public hint(parent: Entity, name: string, text: string): Entity {
        const form = this.look.settingsFormOrNone;
        return form === undefined ? this.note(parent, name, text) : this.underControl(parent, name, text, this.look.note, form).text;
    }

    public heading(parent: Entity, name: string, text: string): Entity {
        const form = this.look.settingsFormOrNone;
        return this.add(parent, name, form === undefined ? [textOf(text)] : [textOf(text), Object.assign(new UiLayout(), {paddingTop: form.sectionGap})]);
    }

    public labeled(parent: Entity, name: string, label: string, control: readonly Component[]): Entity {
        const form = this.look.settingsFormOrNone;
        if (form === undefined) return labeledRow(this.context.tree, parent, name, label, SETTINGS_LABEL_WIDTH, control);
        const row = this.add(parent, `${name}Row`, [Object.assign(rowLayout(form.columnGap), {paddingTop: form.rowGap}), fillWidth()]);
        this.add(row, `${name}Label`, [textOf(label, this.look.note), fixedWidth(form.labelWidth)]);
        return this.add(row, name, control);
    }

    public controlSize(cellsWidth: number = SETTINGS_FIELD_WIDTH): UiSize {
        return this.look.settingsFormOrNone === undefined ? fixedWidth(cellsWidth) : fillWidth();
    }

    public textField(parent: Entity, name: string, label: string, text: string, placeholder: string, edited: (text: string) => void): Entity {
        const field = this.labeled(parent, name, label, [Object.assign(new UiTextField(), {text, placeholder}), this.controlSize()]);
        this.onChange(field, () => edited(textIn(this.context.world, field)));
        return field;
    }

    public problemSlot(parent: Entity, name: string, problems: () => readonly string[] | undefined): void {
        const slot = this.add(parent, name, wrappedTextParts(NO_TEXT, this.noteWidth(), this.look.problem));
        this._slots.push({slot, shown: slot, problems});
    }

    public fieldProblemSlot(parent: Entity, name: string, problems: () => readonly string[] | undefined): void {
        const form = this.look.settingsFormOrNone;
        if (form === undefined) {
            this.problemSlot(parent, name, problems);
            return;
        }
        const {row, text} = this.underControl(parent, name, NO_TEXT, this.look.problem, form);
        this._slots.push({slot: text, shown: row, problems});
    }

    private noteWidth(): number {
        const form = this.look.settingsFormOrNone;
        return form === undefined ? SETTINGS_TEXT_WIDTH : form.contentWidth - SCROLLBAR_THICKNESS_UNITS;
    }

    private underControl(parent: Entity, name: string, text: string, foreground: TextColor, form: EditorAppSettingsFormLook): UnderControl {
        const row = this.add(parent, `${name}Row`, [Object.assign(rowLayout(form.columnGap), {paddingTop: form.hintGap}), fillWidth()]);
        this.add(row, `${name}Indent`, [fixedWidth(form.labelWidth)]);
        const controlWidth = form.contentWidth - SCROLLBAR_THICKNESS_UNITS - form.labelWidth - form.columnGap;
        return {row, text: this.add(row, name, wrappedTextParts(text, controlWidth, foreground))};
    }

    public onChange(widget: Entity, handle: () => void): void {
        this._handlers.push({widget, clicks: ON_CHANGE, handle});
    }

    public onClick(widget: Entity, handle: () => void): void {
        this._handlers.push({widget, clicks: ON_CLICK, handle});
    }

    public onPick(picker: Entity, handle: (index: number) => void): void {
        this._picks.push({picker, handle});
    }

    public follow(events: UiEvents): void {
        for (const handler of this._handlers) {
            if (handler.clicks ? events.clicked(handler.widget) : events.changed(handler.widget)) handler.handle();
        }
        for (const submit of events.of("submit")) {
            for (const pick of this._picks) if (submit.target === pick.picker) pick.handle(submit.index);
        }
    }

    public showState(): void {
        const world = this.context.world;
        for (const {slot, shown, problems} of this._slots) {
            const text = (problems() ?? []).join(LINE_BREAK);
            showText(world, slot, text);
            showEnabled(world, shown, text.length > 0);
        }
    }
}
