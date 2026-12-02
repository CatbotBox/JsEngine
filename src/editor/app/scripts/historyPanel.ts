import {Resource, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {selectListRow, UiEvents, UiList, UiListSelection} from "@jsengine/engine/ui";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {undoHistoryRows} from "../../model/undoHistoryRows";
import type {UndoHistoryRow} from "../../model/undoHistoryRows";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppHistory} from "./historyComponents";

const NO_ROWS: readonly UndoHistoryRow[] = [];
const NOT_SHOWN = -1;
const INCLUDE_DISABLED = true;
const LIST_COMPONENTS = {write: {list: UiList}};
const WITH_ENTITY = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};

export class EditorAppHistoryPanel extends Resource {
    public rows: readonly UndoHistoryRow[] = NO_ROWS;
    public rowsVersion = 0;
    public historyChanges = 0;
}

export class EditorAppHistorySystem extends System {
    private readonly _lists = this.createEntityQuery([EditorAppHistory, UiList, UiListSelection]);
    private _followed: EditorWorkspace | undefined;
    private _unsubscribes: (() => void)[] = [];
    private _shownChanges = NOT_SHOWN;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._lists);
    }

    protected override onDestroy(): void {
        this.follow(undefined, this.world.resources.getOrCreate(EditorAppHistoryPanel));
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const panel = resources.getOrCreate(EditorAppHistoryPanel);
        const workspace = resources.getOrCreate(EditorAppProject).workspace;
        if (workspace !== this._followed) this.follow(workspace, panel);
        for (const change of resources.tryGet(UiEvents)?.of("change") ?? []) this.jump(change.target, workspace, panel);
        if (panel.historyChanges !== this._shownChanges) this.show(workspace, panel);
    }

    private follow(workspace: EditorWorkspace | undefined, panel: EditorAppHistoryPanel): void {
        for (const unsubscribe of this._unsubscribes.splice(0)) unsubscribe();
        this._followed = workspace;
        panel.historyChanges++;
        if (workspace === undefined) return;
        const changed = (): void => {
            panel.historyChanges++;
        };
        this._unsubscribes = [workspace.on("state", changed), workspace.on("document", changed)];
    }

    private jump(target: Entity, workspace: EditorWorkspace | undefined, panel: EditorAppHistoryPanel): void {
        const entityManager = this.entityManager;
        if (workspace === undefined || !entityManager.exists(target) || !entityManager.hasComponent(target, EditorAppHistory)) return;
        const depth = entityManager.getComponent<UiListSelection>(target, UiListSelection)?.selected[0];
        const shown = (): void => {
            panel.historyChanges++;
        };
        if (depth !== undefined && panel.rows[depth]?.state !== "current") workspace.jumpToHistory(depth).then(shown, shown);
    }

    private show(workspace: EditorWorkspace | undefined, panel: EditorAppHistoryPanel): void {
        this._shownChanges = panel.historyChanges;
        panel.rows = workspace === undefined ? NO_ROWS : undoHistoryRows(workspace.undo.history);
        panel.rowsVersion++;
        const current = panel.rows.findIndex(row => row.state === "current");
        this._lists.stream(LIST_COMPONENTS, WITH_ENTITY).consume(({entity, list}) => {
            if (list.rowCount !== panel.rows.length) list.rowCount = panel.rows.length;
            selectListRow(this.world, entity, current);
        });
    }
}
