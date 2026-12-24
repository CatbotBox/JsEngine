import {Resource} from "../core/resource";
import type {System, SystemCtor} from "../core/system";
import type {World} from "../core/world";
import {joinPath} from "../platform/paths";
import {NO_SPLASH} from "../project/projectSplash";
import type {ProjectHost, StartedGame, StartProject} from "../project/startGameTypes";
import type {RenderBackendKind} from "../rendering/renderBackend";
import type {RenderPassCtor} from "../rendering/renderPasses";
import type {SchemaEntry} from "../scene/schemaEntries";
import {HostedProjectFiles, preloadIn} from "./hostedProjectFiles";
import type {HostedWorldBackend, HostedWorldBackends} from "./hostedWorldRendering";

export interface HostedProjectCode {
    readonly startProject: StartProject;
    readonly passes: readonly RenderPassCtor[];
    readonly backendSystems: readonly SystemCtor<System>[];
    readonly hostSchemas: readonly SchemaEntry[];

    prepareWorld?(world: World): void;
}

export type HostedProjectLoader = () => Promise<HostedProjectCode>;

export interface HostedProjectTable {
    readonly backend: RenderBackendKind;
    readonly projects: Readonly<Record<string, HostedProjectLoader>>;
}

export interface HostedProjectOptions {
    readonly startScene?: string;
    readonly tables?: readonly HostedProjectTable[];
}

const PROJECT_FOLDER = "";
const NO_TABLES: readonly HostedProjectTable[] = [];

export class HostedProject extends Resource {
    public constructor(public readonly path: string, public readonly game: StartedGame) {
        super();
    }
}

export class HostedProjects extends Resource {
    public constructor(public readonly paths: readonly string[], private readonly host: ProjectHost) {
        super();
    }

    public backendsOf(path: string, {startScene, tables = NO_TABLES}: HostedProjectOptions = {}): HostedWorldBackends {
        if (!this.paths.includes(path)) throw new Error(`"${path}" is not a project this one can host; "projects" in jsengine.project.json lists ${this.paths.join(", ")}`);
        const {hostedProjects} = this.host;
        const known = hostedProjects === undefined ? tables : [...tables, hostedProjects];
        return Object.fromEntries(known.flatMap(({backend, projects}) => {
            const load = projects[path];
            return load === undefined ? [] : [[backend, async () => this.backendOf(path, await load(), startScene)]];
        }));
    }

    private backendOf(path: string, code: HostedProjectCode, startScene: string | undefined): HostedWorldBackend {
        return {passes: code.passes, start: child => this.start(child, path, code, startScene)};
    }

    private async start(child: World, path: string, code: HostedProjectCode, hostStartScene: string | undefined): Promise<void> {
        const {directory = PROJECT_FOLDER, files: parentFiles, preload, unknownComponentTypes, schemaChanges} = this.host;
        const files = parentFiles === undefined ? undefined : new HostedProjectFiles(parentFiles, path);
        await files?.loadStartFiles();
        code.prepareWorld?.(child);
        const game = await code.startProject(child, {
            directory: joinPath(directory, path),
            files,
            preload: preload === undefined ? undefined : preloadIn(path, preload),
            unknownComponentTypes,
            schemaChanges,
            backendSystems: code.backendSystems,
            hostSchemas: code.hostSchemas,
            splash: NO_SPLASH,
            hostStartScene,
        });
        child.resources.insert(new HostedProject(path, game));
    }
}

export function installHostedProjects(world: World, paths: readonly string[], host: ProjectHost): void {
    world.resources.insert(new HostedProjects(paths, host));
}
