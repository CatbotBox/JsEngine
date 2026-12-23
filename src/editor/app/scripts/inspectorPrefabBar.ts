import {commandBufferOf} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {UiEvents, UiInteractable, UiTooltip} from "@jsengine/engine/ui";
import type {Command} from "../../model/commandRegistry";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {prefabInstanceTargetOf} from "../../model/prefabOverrideMarks";
import type {PrefabInstanceTarget} from "../../model/prefabOverrideMarks";
import {buttonParts, DIALOG_ROW_GAP, fillWidth, NO_TEXT, rowLayout, showDisabled, showText, textOf} from "./dialogTree";
import {editorAppLookOf} from "./editorAppLook";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSystem} from "./editorAppSystem";
import {inspectionOf} from "./inspection";
import {EditorAppInspectorPrefab} from "./inspectorComponents";
import {widgetOf} from "./inspectorDrawer";
import {PREFAB_COLOR} from "./prefabColor";
import {entitiesIncludingDisabled, showIf} from "./shownEntities";
import {destroyUiTrees} from "./uiTrees";
import {UiTreeBuilder} from "./uiTreeBuilder";

export const PREFAB_BAR_NAMES = {
    path: "prefabBar.path",
    overrides: "prefabBar.overrides",
    open: "prefabBar.open",
    select: "prefabBar.select",
    apply: "prefabBar.apply",
    revert: "prefabBar.revert",
} as const;

export const OPEN_PREFAB_TOOLTIP = "Open the prefab file for editing";
export const SELECT_PREFAB_TOOLTIP = "Show the prefab file in the Project panel";
export const APPLY_PREFAB_TOOLTIP = "Write this instance's overrides into the prefab file and update every instance";
export const REVERT_PREFAB_TOOLTIP = "Discard this instance's overrides";

const ONE_OVERRIDE = 1;
const ONE_OVERRIDE_TEXT = "1 override";

export function overrideCountText(count: number): string {
    return count === ONE_OVERRIDE ? ONE_OVERRIDE_TEXT : `${count} overrides`;
}

interface PrefabBar {
    readonly parts: readonly Entity[];
    readonly overrides: Entity;
    readonly open: Entity;
    readonly select: Entity;
    readonly apply: Entity;
    readonly revert: Entity;
}

export class EditorAppInspectorPrefabBarSystem extends EditorAppSystem {
    private readonly _containers = this.createEntityQuery([EditorAppInspectorPrefab]);
    private _shownPath: string | undefined;
    private _bar: PrefabBar | undefined;

    protected onCreate(): void {
        this.requireQueryOrResourceForUpdate(this._containers, EditorAppProject);
    }

    onUpdate(): void {
        const {workspace, commands} = this.world.resources.getOrCreate(EditorAppProject);
        const containers = entitiesIncludingDisabled(this._containers), container = containers[0];
        const target = workspace === undefined || inspectionOf(workspace).kind !== "shown" ? undefined : prefabInstanceTargetOf(workspace.selectionDetails);
        for (const shown of containers) showIf(this.world, shown, target !== undefined);
        if (container === undefined || workspace === undefined || target === undefined) return;
        if (target.sourcePath !== this._shownPath) this.rebuild(container, target);
        const bar = this._bar;
        if (bar === undefined) return;
        this.runClicked(bar, workspace, target);
        showText(this.world, bar.overrides, overrideCountText(target.overrideCount));
        this.showCommand(bar.apply, commands.prefab.apply, target, APPLY_PREFAB_TOOLTIP);
        this.showCommand(bar.revert, commands.prefab.revert, target, REVERT_PREFAB_TOOLTIP);
    }

    private rebuild(container: Entity, target: PrefabInstanceTarget): void {
        const {world} = this, look = editorAppLookOf(world);
        if (this._bar !== undefined) destroyUiTrees(world, commandBufferOf(world), this._bar.parts);
        this._shownPath = target.sourcePath;
        const tree = new UiTreeBuilder(world, "prefabBar");
        const file = tree.add(container, "file", [rowLayout(DIALOG_ROW_GAP), fillWidth()]);
        tree.add(file, "path", [Object.assign(textOf(target.sourcePath, PREFAB_COLOR), {overflow: "ellipsis"}), fillWidth(), new UiInteractable(), tooltipOf(target.sourcePath)]);
        const open = tree.add(file, "open", [...buttonParts("Open"), tooltipOf(OPEN_PREFAB_TOOLTIP)]);
        const select = tree.add(file, "select", [...buttonParts("Select"), tooltipOf(SELECT_PREFAB_TOOLTIP)]);
        const changes = tree.add(container, "changes", [rowLayout(DIALOG_ROW_GAP), fillWidth()]);
        const overrides = tree.add(changes, "overrides", [Object.assign(textOf(NO_TEXT, look.note), {overflow: "ellipsis"}), fillWidth()]);
        const apply = tree.add(changes, "apply", [...buttonParts("Apply All"), new UiInteractable(), tooltipOf(APPLY_PREFAB_TOOLTIP)]);
        const revert = tree.add(changes, "revert", [...buttonParts("Revert All"), new UiInteractable(), tooltipOf(REVERT_PREFAB_TOOLTIP)]);
        tree.finishReplacingChildrenOf(container);
        this._bar = {parts: [file, changes], overrides, open, select, apply, revert};
    }

    private runClicked(bar: PrefabBar, workspace: EditorWorkspace, target: PrefabInstanceTarget): void {
        const events = this.world.resources.tryGet(UiEvents), {prefab} = this.world.resources.getOrCreate(EditorAppProject).commands;
        if (events === undefined) return;
        if (events.clicked(bar.open)) void workspace.scenes.openPrefab(target.sourcePath);
        if (events.clicked(bar.select)) workspace.reveal(target.sourcePath);
        if (events.clicked(bar.apply)) prefab.apply.runWith(target);
        if (events.clicked(bar.revert)) prefab.revert.runWith(target);
    }

    private showCommand(button: Entity, command: Command<PrefabInstanceTarget>, target: PrefabInstanceTarget, description: string): void {
        const state = command.stateOf(target), tooltip = widgetOf(this.world, button, UiTooltip), shown = state.reason ?? description;
        showDisabled(this.world, button, !state.enabled);
        if (tooltip !== undefined && tooltip.text !== shown) tooltip.text = shown;
    }
}

function tooltipOf(text: string): UiTooltip {
    return Object.assign(new UiTooltip(), {text});
}
