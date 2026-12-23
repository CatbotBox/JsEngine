import {parentEntityOf} from "@jsengine/engine/scene";
import {UiText} from "@jsengine/engine/ui";
import {EditorAppSceneProblem, EditorAppSceneView} from "./components";
import {showText} from "./dialogTree";
import {editorAppLookOf} from "./editorAppLook";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSystem} from "./editorAppSystem";
import {widgetOf} from "./inspectorDrawer";
import {entitiesIncludingDisabled, showIf} from "./shownEntities";

export class EditorAppSceneProblemSystem extends EditorAppSystem {
    private readonly _notices = this.createEntityQuery([EditorAppSceneProblem]);

    protected onCreate(): void {
        this.requireAnyForUpdate([EditorAppSceneView]);
    }

    onUpdate(): void {
        const views = this.world.resources.getOrCreate(EditorAppProject).sceneViews, color = editorAppLookOf(this.world).problem;
        for (const notice of entitiesIncludingDisabled(this._notices)) {
            const view = parentEntityOf(this.world, notice);
            const problem = views.all.find(bound => bound.entity === view)?.controller.shownProblem;
            const text = widgetOf(this.world, notice, UiText);
            if (text !== undefined && text.foreground !== color) text.foreground = color;
            if (problem !== undefined) showText(this.world, notice, problem);
            showIf(this.world, notice, problem !== undefined);
        }
    }
}
