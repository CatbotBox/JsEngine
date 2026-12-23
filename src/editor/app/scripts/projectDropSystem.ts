import {dragSessionOf, UI_DRAG_PHASES, UiDropValidators, UiEvents} from "@jsengine/engine/ui";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSystem} from "./editorAppSystem";
import {EditorAppProjectItems} from "./projectComponents";
import {draggedPayloadOf} from "./projectDragPayload";
import {EditorAppProjectDrops, isProjectDropTarget, projectFolderAt} from "./projectDropTargets";

export class EditorAppProjectDropSystem extends EditorAppSystem {
    private readonly _grids = this.createEntityQuery([EditorAppProjectItems]);
    private _drops!: EditorAppProjectDrops;

    protected onCreate(): void {
        this.requireAnyForUpdate(this._grids);
        this._drops = new EditorAppProjectDrops(this.world);
        this.world.resources.getOrCreate(UiDropValidators).add(this._drops);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiDropValidators)?.remove(this._drops);
    }

    onUpdate(): void {
        const world = this.world;
        const project = world.resources.getOrCreate(EditorAppProject);
        const panel = project.projectPanel, workspace = project.workspace;
        const drops = world.resources.tryGet(UiEvents)?.of("drop") ?? [];
        const session = dragSessionOf(world);
        if (panel !== undefined) {
            for (const drop of drops) {
                if (!isProjectDropTarget(world, drop.target)) continue;
                const drag = draggedPayloadOf(world, session, workspace);
                const folder = projectFolderAt(world, drop.target, drop.index, panel);
                if (drag !== undefined && folder !== undefined) void panel.dropOnFolder(drag, folder);
            }
        }
        if (workspace !== undefined && drops.length === 0 && session.phase === UI_DRAG_PHASES.idle && workspace.drag?.kind === "asset") workspace.drag = undefined;
    }
}
