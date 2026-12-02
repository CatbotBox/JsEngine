import {System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {optionalFeature} from "@jsengine/engine/platform";
import {LaunchParameters} from "@jsengine/engine/project";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {UiText} from "@jsengine/engine/ui";
import {errorText} from "../../model/errorText";
import {ProjectWorldSession} from "../../model/projectWorldSession";
import type {ProjectWorldHost} from "../../model/projectWorldSession";
import {PROJECT_QUERY_PARAMETER} from "../../project/projectServerApi";
import {browserFetch} from "../../project/projectServerClient";
import {EditorAppProjectStatus} from "./components";
import {NO_PROJECT_STATUS, NO_PROJECT_WORLD_HOST_STATUS, ProjectStatusLines} from "./projectStatusLines";

const MODULE_WORKER: WorkerOptions = {type: "module"};
const STATUS_COMPONENTS = {write: {status: UiText}};

function workerProjectWorldHostOrNone(): ProjectWorldHost | undefined {
    return optionalFeature("dom", () => ({fetch: browserFetch(), spawnWorker: (url: string) => new Worker(url, MODULE_WORKER)}));
}

export function editedProjectPathOf(parameters: LaunchParameters | undefined): string {
    return parameters?.get(PROJECT_QUERY_PARAMETER)?.trim() ?? "";
}

export class EditorAppProjectWorldSystem extends System {
    private readonly _statusTexts = this.createEntityQuery([EditorAppProjectStatus, UiText]);
    private readonly _lines = new ProjectStatusLines();
    private _session: ProjectWorldSession | undefined;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._statusTexts);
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
        const session = new ProjectWorldSession({projectPath, ...host, report: (level, text) => lines.add(level, text)});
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
    }
}
