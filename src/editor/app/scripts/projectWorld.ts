import {System, Unchanged} from "@jsengine/engine/core";
import {optionalFeature} from "@jsengine/engine/platform";
import {LaunchParameters} from "@jsengine/engine/project";
import {activeRenderBackend} from "@jsengine/engine/rendering";
import {UiText, UiWorldView} from "@jsengine/engine/ui";
import {errorText} from "../../model/errorText";
import {ProjectWorldSession} from "../../model/projectWorldSession";
import type {ProjectWorldHost} from "../../model/projectWorldSession";
import {PROJECT_QUERY_PARAMETER} from "../../project/projectServerApi";
import {browserFetch} from "../../project/projectServerClient";
import {EditorAppGameView, EditorAppProjectStatus} from "./components";
import {NO_PROJECT_STATUS, NO_PROJECT_WORLD_HOST_STATUS, NO_RENDER_BACKEND_STATUS, ProjectStatusLines} from "./projectStatusLines";

const MODULE_WORKER: WorkerOptions = {type: "module"};
const STATUS_COMPONENTS = {write: {status: UiText}};
const GAME_VIEW_COMPONENTS = {write: {view: UiWorldView}};

function workerProjectWorldHostOrNone(): ProjectWorldHost | undefined {
    return optionalFeature("dom", () => ({
        fetch: browserFetch(),
        spawnWorker: (url: string) => new Worker(url, MODULE_WORKER),
        createCanvas: (widthPx: number, heightPx: number) => new OffscreenCanvas(widthPx, heightPx),
    }));
}

export function editedProjectPathOf(parameters: LaunchParameters | undefined): string {
    return parameters?.get(PROJECT_QUERY_PARAMETER)?.trim() ?? "";
}

export class EditorAppProjectWorldSystem extends System {
    private readonly _statusTexts = this.createEntityQuery([EditorAppProjectStatus, UiText]);
    private readonly _gameViews = this.createEntityQuery([EditorAppGameView, UiWorldView]);
    private readonly _lines = new ProjectStatusLines();
    private _session: ProjectWorldSession | undefined;

    protected onCreate(): void {
        this.requireAnyForUpdate(this._statusTexts);
        this.requireAnyForUpdate(this._gameViews);
        const projectPath = editedProjectPathOf(this.world.resources.tryGet(LaunchParameters));
        if (projectPath.length === 0) {
            this._lines.add("info", NO_PROJECT_STATUS);
            return;
        }
        const lines = this._lines;
        const host = workerProjectWorldHostOrNone();
        if (host === undefined) {
            lines.add("error", NO_PROJECT_WORLD_HOST_STATUS);
            return;
        }
        const backend = activeRenderBackend(this.world);
        if (backend === undefined) {
            lines.add("error", NO_RENDER_BACKEND_STATUS);
            return;
        }
        const session = new ProjectWorldSession({projectPath, backend, ...host, report: (level, text) => lines.add(level, text)});
        this._session = session;
        session.open().catch(error => lines.add("error", errorText(error)));
    }

    protected override onDestroy(): void {
        this._session?.dispose();
    }

    onUpdate(): void {
        const text = this._lines.text;
        this._statusTexts.stream(STATUS_COMPONENTS).consume(({status}) => {
            if (status.text === text) return Unchanged;
            status.text = text;
            return undefined;
        });
        const frames = this._session?.frames;
        this._gameViews.stream(GAME_VIEW_COMPONENTS).consume(({view}) => {
            if (view.source === frames) return Unchanged;
            view.source = frames;
            return undefined;
        });
    }
}
