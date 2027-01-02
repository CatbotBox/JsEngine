import {hostFilesOf} from "@jsengine/engine/hostFiles";
import {Unchanged} from "@jsengine/engine/core";
import type {System, SystemCtor} from "@jsengine/engine/core";
import type {LaunchParameters} from "@jsengine/engine/project";
import {UiWorldView} from "@jsengine/engine/ui";
import {PROJECT_QUERY_PARAMETER} from "../../project/projectServerApi";
import {EditorAppGameView} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {editorAppStorageOf} from "./editorAppStorage";
import {EditorAppSystem} from "./editorAppSystem";
import {EditorAppGameInputSystem} from "./gameInput";
import {projectOpenerOf} from "./projectSessionOpening";
import {rescaledWorldView, worldViewPixelScaleFor} from "./uiDensity";

const GAME_VIEW_COMPONENTS = {read: {marker: EditorAppGameView}, write: {view: UiWorldView}};
const INCLUDE_DISABLED = true;
const EVERY_GAME_VIEW = {includeDisabled: INCLUDE_DISABLED};

export function editedProjectPathOf(parameters: LaunchParameters | undefined): string {
    return parameters?.get(PROJECT_QUERY_PARAMETER)?.trim() ?? "";
}

export class EditorAppProjectWorldSystem extends EditorAppSystem {
    private readonly _gameViews = this.createEntityQuery([EditorAppGameView, UiWorldView]);
    private _project!: EditorAppProject;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), EditorAppGameInputSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._gameViews);
        const project = this._project = this.world.resources.getOrCreate(EditorAppProject);
        project.storage = editorAppStorageOf(this.world);
        project.opener = projectOpenerOf(this.world, project);
        project.hostFiles = hostFilesOf(this.world);
        this.world.sleepWhenIdle();
    }

    protected override onDestroy(): void {
        this._project.dispose();
    }

    onUpdate(): void {
        const project = this._project, pixelScale = worldViewPixelScaleFor(this.world, project.session?.pixelScale);
        this._gameViews.stream(GAME_VIEW_COMPONENTS, EVERY_GAME_VIEW).consume(({marker, view}) => {
            const frames = project.gameViewOf(marker.client)?.frames;
            const scaled = rescaledWorldView(view, pixelScale);
            if (view.source === frames) return scaled ? undefined : Unchanged;
            view.source = frames;
            return undefined;
        });
    }
}
