import {System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import type {LaunchParameters} from "@jsengine/engine/project";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {UiWorldView} from "@jsengine/engine/ui";
import {PROJECT_QUERY_PARAMETER} from "../../project/projectServerApi";
import {EditorAppGameView} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {editorAppStorageOf} from "./editorAppStorage";
import {projectOpenerOf} from "./projectSessionOpening";
import {rescaledWorldView, worldViewPixelScaleFor} from "./uiDensity";

const GAME_VIEW_COMPONENTS = {write: {view: UiWorldView}};

export function editedProjectPathOf(parameters: LaunchParameters | undefined): string {
    return parameters?.get(PROJECT_QUERY_PARAMETER)?.trim() ?? "";
}

export class EditorAppProjectWorldSystem extends System {
    private readonly _gameViews = this.createEntityQuery([EditorAppGameView, UiWorldView]);
    private _project!: EditorAppProject;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._gameViews);
        const project = this._project = this.world.resources.getOrCreate(EditorAppProject);
        project.storage = editorAppStorageOf(this.world);
        project.opener = projectOpenerOf(this.world, project);
    }

    protected override onDestroy(): void {
        this._project.dispose();
    }

    onUpdate(): void {
        const frames = this._project.session?.frames, pixelScale = worldViewPixelScaleFor(this.world);
        this._gameViews.stream(GAME_VIEW_COMPONENTS).consume(({view}) => {
            const scaled = rescaledWorldView(view, pixelScale);
            if (view.source === frames) return scaled ? undefined : Unchanged;
            view.source = frames;
            return undefined;
        });
    }
}
