import type {Component, Entity} from "@jsengine/engine/core";
import {UiTextField, uiTextMetricsOf} from "@jsengine/engine/ui";
import type {UiEvents} from "@jsengine/engine/ui";
import {fixedWidth, labeledRow, NO_TEXT, showEnabled, showWrappedText, textOf, wrappedTextParts} from "./dialogTree";
import {editorAppLookOf} from "./editorAppLook";
import type {EditorAppLook} from "./editorAppLook";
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
    problems(): readonly string[] | undefined;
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
        return this.add(parent, name, wrappedTextParts(text, SETTINGS_TEXT_WIDTH, uiTextMetricsOf(this.context.world), this.look.note));
    }

    public heading(parent: Entity, name: string, text: string): Entity {
        return this.add(parent, name, [textOf(text)]);
    }

    public labeled(parent: Entity, name: string, label: string, control: readonly Component[]): Entity {
        return labeledRow(this.context.tree, parent, name, label, SETTINGS_LABEL_WIDTH, control);
    }

    public textField(parent: Entity, name: string, label: string, text: string, placeholder: string, edited: (text: string) => void): Entity {
        const field = this.labeled(parent, name, label, [Object.assign(new UiTextField(), {text, placeholder}), fixedWidth(SETTINGS_FIELD_WIDTH)]);
        this.onChange(field, () => edited(textIn(this.context.world, field)));
        return field;
    }

    public problemSlot(parent: Entity, name: string, problems: () => readonly string[] | undefined): void {
        this._slots.push({slot: this.add(parent, name, [textOf(NO_TEXT, this.look.problem), fixedWidth(SETTINGS_TEXT_WIDTH)]), problems});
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
        for (const {slot, problems} of this._slots) {
            const text = (problems() ?? []).join(LINE_BREAK);
            showWrappedText(world, slot, text, SETTINGS_TEXT_WIDTH);
            showEnabled(world, slot, text.length > 0);
        }
    }
}
