import {ProjectPanel} from "../../model/projectPanel";
import {openDocumentsOf} from "./changedDocuments";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSystem} from "./editorAppSystem";
import {EditorAppProjectItems} from "./projectComponents";
import {EditorAppProjectPanel} from "./projectPanelResource";

const NO_ROOT_FOLDER = undefined;
const NO_ROOT_LABEL = "";

export class EditorAppProjectPanelSystem extends EditorAppSystem {
    private readonly _grids = this.createEntityQuery([EditorAppProjectItems]);
    private _unsubscribes: (() => void)[] = [];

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
        const shown = resources.getOrCreate(EditorAppProjectPanel);
        if (workspace === undefined) {
            shown.folders.show(NO_ROOT_FOLDER, NO_ROOT_LABEL);
            return;
        }
        let panel = project.projectPanel;
        if (panel === undefined || panel.workspace !== workspace) {
            panel?.dispose();
            panel = project.projectPanel = new ProjectPanel(workspace, {
                prompts: project.prompts,
                documents: openDocumentsOf(project, workspace),
                openBlueprint: path => project.blueprints.open(path),
                openCode: path => project.code.open(path),
            });
            this.follow(panel, shown);
        }
        if (panel.boundSession !== workspace.session) panel.bind();
        shown.folders.show(panel.root, workspace.session.files.rootLabel);
    }

    private follow(panel: ProjectPanel, shown: EditorAppProjectPanel): void {
        this.unsubscribe();
        shown.forget();
        this._unsubscribes = [panel.on("reveal", () => shown.reveals++)];
    }

    private unsubscribe(): void {
        for (const unsubscribe of this._unsubscribes.splice(0)) unsubscribe();
    }
}
