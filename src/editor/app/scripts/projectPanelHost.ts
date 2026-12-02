import {System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {ProjectPanel} from "../../model/projectPanel";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppProjectItems} from "./projectComponents";
import {EditorAppProjectPanel} from "./projectPanelResource";

export const NO_DATA_ASSETS_PANEL_TEXT = "the editor app has no Data Assets panel yet; open the file in the editor page (jsengine edit)";

const REBUILDS_ON_CODE_CHANGE = true;

export class EditorAppProjectPanelSystem extends System {
    private readonly _grids = this.createEntityQuery([EditorAppProjectItems]);
    private _unsubscribes: (() => void)[] = [];

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._grids);
    }

    protected override onDestroy(): void {
        this.unsubscribe();
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const project = resources.getOrCreate(EditorAppProject);
        const workspace = project.workspace;
        if (workspace === undefined) return;
        const shown = resources.getOrCreate(EditorAppProjectPanel);
        let panel = project.projectPanel;
        if (panel === undefined || panel.workspace !== workspace) {
            panel?.dispose();
            panel = project.projectPanel = new ProjectPanel(workspace, {prompts: project.prompts, rebuildsOnCodeChange: REBUILDS_ON_CODE_CHANGE});
            this.follow(panel, workspace, shown);
        }
        if (panel.boundSession !== workspace.session) panel.bind();
        shown.folders.show(panel.root, workspace.session.files.rootLabel);
    }

    private follow(panel: ProjectPanel, workspace: EditorWorkspace, shown: EditorAppProjectPanel): void {
        this.unsubscribe();
        shown.forget();
        this._unsubscribes = [
            panel.on("reveal", () => shown.reveals++),
            workspace.on("openDataAsset", () => workspace.notice("info", `${workspace.openedDataAsset ?? ""}: ${NO_DATA_ASSETS_PANEL_TEXT}`)),
        ];
    }

    private unsubscribe(): void {
        for (const unsubscribe of this._unsubscribes.splice(0)) unsubscribe();
    }
}
