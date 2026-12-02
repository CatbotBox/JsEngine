import {System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {optionalFeature} from "@jsengine/engine/platform";
import {LaunchParameters} from "@jsengine/engine/project";
import {activeRenderBackend, RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {UiWorldView} from "@jsengine/engine/ui";
import {errorText} from "../../model/errorText";
import {ProjectWorldSession} from "../../model/projectWorldSession";
import type {ProjectWorldHost} from "../../model/projectWorldSession";
import {BundleStackMapper} from "../../model/stackMapper";
import {PROJECT_QUERY_PARAMETER} from "../../project/projectServerApi";
import {browserFetch} from "../../project/projectServerClient";
import {EditorAppGameView} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {NO_PROJECT_STATUS, NO_PROJECT_WORLD_HOST_STATUS, NO_RENDER_BACKEND_STATUS} from "./projectStatus";

const MODULE_WORKER: WorkerOptions = {type: "module"};
const GAME_VIEW_COMPONENTS = {write: {view: UiWorldView}};

interface WorkerProjectWorldHost extends ProjectWorldHost {
    readonly stackMapper: BundleStackMapper;
}

function workerProjectWorldHostOrNone(): WorkerProjectWorldHost | undefined {
    return optionalFeature("dom", () => ({
        fetch: browserFetch(),
        spawnWorker: (url: string) => new Worker(url, MODULE_WORKER),
        createCanvas: (widthPx: number, heightPx: number) => new OffscreenCanvas(widthPx, heightPx),
        stackMapper: new BundleStackMapper(location.href),
    }));
}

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
        const projectConsole = project.console;
        const projectPath = editedProjectPathOf(this.world.resources.tryGet(LaunchParameters));
        if (projectPath.length === 0) {
            projectConsole.notice("info", NO_PROJECT_STATUS);
            return;
        }
        const host = workerProjectWorldHostOrNone();
        if (host === undefined) {
            projectConsole.notice("error", NO_PROJECT_WORLD_HOST_STATUS);
            return;
        }
        const backend = activeRenderBackend(this.world);
        if (backend === undefined) {
            projectConsole.notice("error", NO_RENDER_BACKEND_STATUS);
            return;
        }
        const session = new ProjectWorldSession({
            projectPath,
            backend,
            ...host,
            report: (level, text) => projectConsole.notice(level, text),
            onEvent: event => project.receive(event),
            onWorldChanged: (change, remap) => project.worldChanged(change, remap),
        });
        project.session = session;
        project.stackMapper = host.stackMapper;
        session.open().catch(error => projectConsole.notice("error", errorText(error)));
    }

    protected override onDestroy(): void {
        this._project.dispose();
    }

    onUpdate(): void {
        const frames = this._project.session?.frames;
        this._gameViews.stream(GAME_VIEW_COMPONENTS).consume(({view}) => {
            if (view.source === frames) return Unchanged;
            view.source = frames;
            return undefined;
        });
    }
}
