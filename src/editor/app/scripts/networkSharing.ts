import {commandBufferOf, NULL_ENTITY, Resource} from "@jsengine/engine/core";
import type {Component, Entity, World} from "@jsengine/engine/core";
import type {TextColor} from "@jsengine/engine/rendering";
import {UiButton, UiClipboard, UiEvents, UiHost} from "@jsengine/engine/ui";
import type {UiSize, UiTextOverflow} from "@jsengine/engine/ui";
import {NOTHING_KNOWN, ProjectSharing} from "../../model/projectSharing";
import type {ProjectSharingView} from "../../model/projectSharing";
import {VISITOR} from "../../model/projectSharingAccess";
import type {ProjectSharingAccess} from "../../model/projectSharingAccess";
import {sharingRows} from "../../model/sharingRows";
import type {SharingAction, SharingButton, SharingRow, SharingTone} from "../../model/sharingRows";
import {buttonParts, DIALOG_ROW_GAP, fillWidth, fixedWidth, primaryButtonParts, rowLayout, showDisabled, textOf, wrappedText} from "./dialogTree";
import {editorAppLookOf} from "./editorAppLook";
import type {EditorAppLook, EditorAppLookKind, EditorAppLookRoleName} from "./editorAppLook";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSystem} from "./editorAppSystem";
import {EditorAppLookRole} from "./lookComponents";
import {EditorAppNetworkSharing} from "./networkComponents";
import {entitiesIncludingDisabled, showIf} from "./shownEntities";
import {shownInUi} from "./shownInUi";
import {destroyUiTrees, returnLostFocus} from "./uiTrees";
import {UiTreeBuilder} from "./uiTreeBuilder";

interface ShownButton {
    readonly entity: Entity;
    readonly action: SharingAction;
}

interface SharingColumns {
    readonly label: number;
    readonly value: number;
}

const SHARING_COLUMNS: Readonly<Record<EditorAppLookKind, SharingColumns>> = {
    cells: {label: 17, value: 52},
    window: {label: 12, value: 40},
};
const ONE_COLUMN = 1;
const RAISED_BUTTON: EditorAppLookRoleName = "raisedButton";
const ELLIPSIS: UiTextOverflow = "ellipsis";
const NO_ROWS: readonly SharingRow[] = [];
const NO_ENTITIES: readonly Entity[] = [];
const NO_BUTTONS: readonly ShownButton[] = [];

export class EditorAppProjectSharing extends Resource {
    public access: ProjectSharingAccess = VISITOR;
    public sharingOrNone: ProjectSharing | undefined = undefined;
    public shownAccess: ProjectSharingAccess = VISITOR;
    public shownView: ProjectSharingView = NOTHING_KNOWN;
    public shownRows: readonly SharingRow[] = NO_ROWS;
    public rowEntities: readonly Entity[] = NO_ENTITIES;
    public buttons: readonly ShownButton[] = NO_BUTTONS;
    public pressed = false;
    public nextFocused: Entity = NULL_ENTITY;
    public visible = false;

    public get view(): ProjectSharingView {
        return this.sharingOrNone?.view ?? NOTHING_KNOWN;
    }

    public follow(access: ProjectSharingAccess): void {
        if (access === this.access) return;
        this.sharingOrNone?.dispose();
        this.access = access;
        this.sharingOrNone = access.kind === "owner" ? new ProjectSharing(access) : undefined;
        this.visible = false;
    }

    public dispose(): void {
        this.follow(VISITOR);
    }
}

function toneColor(look: EditorAppLook, tone: SharingTone): TextColor {
    return look[tone];
}

function upToWidth(columns: number): UiSize {
    return Object.assign(fillWidth(), {maxWidth: columns});
}

function sameRows(rows: readonly SharingRow[], others: readonly SharingRow[]): boolean {
    return JSON.stringify(rows) === JSON.stringify(others);
}

export class EditorAppNetworkSharingSystem extends EditorAppSystem {
    private readonly _sections = this.createEntityQuery([EditorAppNetworkSharing]);

    protected override onDestroy(): void {
        this.world.resources.tryGet(EditorAppProjectSharing)?.dispose();
    }

    onUpdate(): void {
        const section = entitiesIncludingDisabled(this._sections)[0] ?? NULL_ENTITY;
        if (section === NULL_ENTITY) return;
        const resources = this.world.resources;
        const project = resources.getOrCreate(EditorAppProject), panel = resources.getOrCreate(EditorAppProjectSharing);
        panel.follow(project.session?.services?.sharing ?? VISITOR);
        showIf(this.world, section, panel.access.kind !== "visitor");
        const visible = shownInUi(this.world, section);
        if (visible !== panel.visible) {
            panel.visible = visible;
            panel.sharingOrNone?.setVisible(visible);
        }
        this.focusNext(panel);
        this.followClicks(panel, project);
        const {access, view} = panel;
        if (access !== panel.shownAccess || view !== panel.shownView) {
            panel.shownAccess = access;
            panel.shownView = view;
            this.showRows(panel, section, sharingRows(access, view));
            if (!view.changing) this.keepKeyboardHere(panel);
        }
        for (const {entity, action} of panel.buttons) if (action.kind !== "copy" && this.entityManager.exists(entity)) showDisabled(this.world, entity, view.changing);
    }

    private keepKeyboardHere(panel: EditorAppProjectSharing): void {
        if (!panel.pressed) return;
        panel.pressed = false;
        panel.nextFocused = panel.buttons.find(({action}) => action.kind === "copy")?.entity ?? NULL_ENTITY;
    }

    private focusNext(panel: EditorAppProjectSharing): void {
        const next = panel.nextFocused;
        panel.nextFocused = NULL_ENTITY;
        if (next !== NULL_ENTITY) returnLostFocus(this.world, next);
    }

    private followClicks(panel: EditorAppProjectSharing, project: EditorAppProject): void {
        const events = this.world.resources.tryGet(UiEvents);
        if (events === undefined) return;
        for (const {entity, action} of panel.buttons) {
            if (!events.clicked(entity)) continue;
            if (action.kind === "copy") {
                copyToClipboard(this.world, action.text);
                project.notice("info", action.copied);
                continue;
            }
            panel.pressed = action.kind === "change";
            if (action.kind === "stop") void panel.sharingOrNone?.stop(project.prompts);
            else void panel.sharingOrNone?.change(action.request);
        }
    }

    private showRows(panel: EditorAppProjectSharing, section: Entity, rows: readonly SharingRow[]): void {
        if (sameRows(rows, panel.shownRows)) return;
        destroyUiTrees(this.world, commandBufferOf(this.world), panel.rowEntities);
        panel.shownRows = rows;
        const tree = new SharingTree(this.world);
        panel.rowEntities = rows.map(row => tree.addRow(section, row));
        panel.buttons = tree.buttons;
        tree.finishReplacingChildrenOf(section);
    }
}

class SharingTree extends UiTreeBuilder {
    public readonly buttons: ShownButton[] = [];
    private readonly _look: EditorAppLook;

    public constructor(world: World) {
        super(world, "sharing");
        this._look = editorAppLookOf(world);
    }

    public addRow(section: Entity, {name, labelOrNone, text, tone, buttons}: SharingRow): Entity {
        const look = this._look, color = toneColor(look, tone), columns = SHARING_COLUMNS[look.kind];
        if (labelOrNone === undefined && buttons.length === 0) return this.add(section, name, [wrappedText(text, color), fillWidth()]);
        const row = this.add(section, name, [rowLayout(DIALOG_ROW_GAP), fillWidth()]);
        if (labelOrNone !== undefined) this.add(row, `${name}.label`, [textOf(labelOrNone, look.note), fixedWidth(columns.label)]);
        const valueColumns = labelOrNone === undefined ? columns.label + DIALOG_ROW_GAP + columns.value : columns.value;
        if (text.length > 0) this.add(row, `${name}.text`, [Object.assign(textOf(text, color), {overflow: ELLIPSIS}), upToWidth(valueColumns)]);
        for (const button of buttons) this.buttons.push({entity: this.addButton(row, name, button), action: button.action});
        return row;
    }

    private addButton(row: Entity, rowName: string, {name, text, primary}: SharingButton): Entity {
        const look = this._look;
        if (look.kind === "cells") return this.add(row, `${rowName}.${name}`, oneRowButtonParts(text));
        return this.add(row, `${rowName}.${name}`, primary ? primaryButtonParts(text, look) : buttonParts(text));
    }
}

function oneRowButtonParts(text: string): readonly Component[] {
    return [Object.assign(new UiButton(), {border: "none", paddingX: ONE_COLUMN}), textOf(text), Object.assign(new EditorAppLookRole(), {role: RAISED_BUTTON})];
}

function copyToClipboard(world: World, text: string): void {
    world.resources.getOrCreate(UiClipboard).text = text;
    world.resources.tryGet(UiHost)?.clipboard?.writeText?.(text);
}
