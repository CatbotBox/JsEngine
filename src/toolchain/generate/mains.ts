import {serverPortOf, serverTargetOf, targetSettingsOf} from "../../engine/project/projectTargets";
import type {ProjectTarget, ProjectTargetSettings, ServerTargetSettings} from "../../engine/project/projectTargets";
import {RENDER_BACKEND_KINDS} from "../../engine/rendering/renderBackend";
import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import {
    DEFAULT_ENTRY_FILE,
    editorWorkerMainFile,
    GENERATED_PROJECT_SYSTEMS_EXPORT,
    GENERATED_SCHEMAS_EXPORT,
    GENERATED_SCHEMAS_FILE,
    GENERATED_SYSTEMS_EXPORT,
    GENERATED_SYSTEMS_FILE,
    generatedBackendPassesExport,
    generatedBackendSchemasExport,
    generatedBackendSchemasFile,
    generatedBackendSystemsExport,
    generatedBackendSystemsFile,
    generatedHostedProjectsExport,
    generatedHostedProjectsFile,
    projectSlug,
    HOSTED_SERVER_MAIN_FILE,
    SERVER_MAIN_FILE,
    START_PROJECT_EXPORT,
    TERMINAL_MAIN_FILE,
    WEB_PAGE_BOOTSTRAP_FILE,
    WEB_PROJECT_DIRECTORY,
    webBundleFile,
    webPageBundle,
    webPageMainFile,
    webWorkerBundle,
    webWorkerMainFile,
} from "../projectLayout";
import {generatedFileHeader} from "./generatedHeader";
import type {GeneratedSource, GeneratorOutput, ProjectGenerator} from "./generatedHeader";
import {GENERATED_INDENT, generatedText, importLines} from "./generatedModule";
import type {ModuleExport, ModuleImport} from "./generatedModule";
import {HOST_FEATURE_MAINS, HostFeatureCall, HostFeatureInEditor, reachableHostFeatureMains} from "./hostFeatureMains";
import type {HostFeatureMain} from "./hostFeatureMains";
import type {ProjectSources} from "./projectSources";
import {backendTypeNames} from "./reachability";
import {otherBackendTypesEntryText, projectReachabilityOf} from "./schemas";

export const MAINS_GENERATOR_NAME = "mains";
export const MAINS_GENERATOR_VERSION = 16;
export const MAINS_GENERATED_HEADER = generatedFileHeader(MAINS_GENERATOR_NAME, MAINS_GENERATOR_VERSION);

interface EditorPresenterMain {
    readonly setup: readonly string[];
    readonly imports: readonly ModuleExport[];
}

interface BackendMain {
    readonly installer: ModuleExport;
    readonly editorPasses: ModuleExport;
    readonly display: ModuleExport;
    readonly scaledDisplay?: ModuleExport;
    readonly presenterSetup: readonly string[];
    readonly installArguments: string;
    readonly setupImports: readonly ModuleExport[];
    readonly pageWatch?: ModuleExport;
    readonly editorCanvasPresenter?: ModuleExport;
    readonly editorPresenter?: EditorPresenterMain;
}

const TERMINAL_BACKEND: RenderBackendKind = "cells";
const GPU_BACKEND: RenderBackendKind = "gpu";
const GPU_STARTUP_FALLBACK_BACKEND: RenderBackendKind = "pixels";
const PROJECT_DIRECTORY_CONSTANT = "PROJECT_DIRECTORY";
const SERVER_HOST_SCHEMAS_CONSTANT = "SERVER_HOST_SCHEMAS";
const TERMINAL_PROJECT_DIRECTORY = "`${__dirname}/..`";
const PRESENTER_FROM_PAGE = "presenter";
const WEB_TARGET: ProjectTarget = "web";
const PAGE_DEFAULT_BACKEND_FUNCTION = "pageDefaultRenderBackend";
const ENGINE_CORE_ENTRY_POINT = "engine/core";
const ENGINE_SCENE_ENTRY_POINT = "engine/scene";
const TERMINAL_HOST_ENTRY_POINT = "hosts/terminal";
const SERVER_HOST_ENTRY_POINT = "hosts/server";
const SERVER_ROLES_EXPRESSION = "NetworkRoles.Server";
const SERVER_WORLD_ARGUMENT = "serverWorld";
const LAN_ADDRESSES_FUNCTION = "lanIpv4Addresses";
const DIRECTORY_ARGUMENT = "directory";
const PROJECT_DIRECTORY_OPTION = `${DIRECTORY_ARGUMENT}: ${PROJECT_DIRECTORY_CONSTANT}`;
const WEB_PAGE_ENTRY_POINT = "hosts/web";
const WEB_BOOTSTRAP_ENTRY_POINT = "hosts/web/bootstrap";
const WEB_WORKER_ENTRY_POINT = "hosts/web/worker";
const EDITOR_LAUNCH_ENTRY_POINT = "editor/launch";

const BACKEND_MAINS: Readonly<Record<RenderBackendKind, BackendMain>> = {
    cells: {
        installer: {entryPoint: "backends/cells", name: "installCellsBackend"},
        editorPasses: {entryPoint: "backends/cells", name: "CELLS_STANDARD_PASSES"},
        display: {entryPoint: "hosts/web/cells", name: "cellCanvasDisplayFromQuery"},
        presenterSetup: ["const presenter = page.cellPresenter();"],
        installArguments: PRESENTER_FROM_PAGE,
        setupImports: [],
    },
    pixels: {
        installer: {entryPoint: "backends/pixels", name: "installPixelsBackend"},
        editorPasses: {entryPoint: "backends/pixels", name: "PIXELS_STANDARD_PASSES"},
        display: {entryPoint: "hosts/web/pixels", name: "pixelCanvasDisplayFromQuery"},
        scaledDisplay: {entryPoint: "hosts/web/pixels", name: "pixelCanvasDisplayScaledBy"},
        presenterSetup: ["const presenter = page.pixelPresenter();"],
        installArguments: PRESENTER_FROM_PAGE,
        setupImports: [],
    },
    gpu: {
        installer: {entryPoint: "backends/gpu", name: "installGpuBackend"},
        editorPasses: {entryPoint: "backends/gpu/2d", name: "GPU_STANDARD_PASSES"},
        display: {entryPoint: "hosts/web/gpu", name: "gpuCanvasDisplayFromQuery"},
        scaledDisplay: {entryPoint: "hosts/web/gpu", name: "gpuCanvasDisplayScaledBy"},
        presenterSetup: ["const device = await requestGpuDevice(page);", "const presenter = gpuCanvasPresenter(page, device);"],
        installArguments: `device, ${PRESENTER_FROM_PAGE}`,
        setupImports: [
            {entryPoint: "hosts/web/worker/gpu", name: "requestGpuDevice"},
            {entryPoint: "hosts/web/worker/gpu", name: "gpuCanvasPresenter"},
        ],
        pageWatch: {entryPoint: "hosts/web/worker/gpu", name: "recoverLostGpuDevice"},
        editorCanvasPresenter: {entryPoint: "backends/gpu", name: "gpuCanvasPresenterFactory"},
        editorPresenter: {
            setup: ["const device = await requestGpuDevice(page, repeatedFrameSkipping);", "const presenter = gameViewGpuPresenter(page, device, gameView);"],
            imports: [
                {entryPoint: "hosts/web/worker/gpu", name: "requestGpuDevice"},
                {entryPoint: "backends/gpu", name: "repeatedFrameSkipping"},
                {entryPoint: "editor/launch", name: "gameViewGpuPresenter"},
            ],
        },
    },
};
const GPU_DEVICE_VARIABLE = "device";
const WORLD_ARGUMENT = "world";
const ENGINE_PROJECT_ENTRY_POINT = "engine/project";
const START_WITH_HOSTED_PROJECTS_CONSTANT = "startWithHostedProjects";
const WORLD_AND_PAGE_ARGUMENTS = "world, page";
const EDITOR_INSTALLER_PARAMETERS_WITH_GAME_VIEW = "world, page, gameView";

type HostFeatureModule = (entry: HostFeatureMain) => ModuleExport | undefined;

interface HostFeatureInstall {
    readonly module: ModuleExport;
    readonly call: HostFeatureCall;
}

const PAGE_FEATURE: HostFeatureModule = entry => entry.page;
const WORKER_FEATURE: HostFeatureModule = entry => entry.worker;
const TERMINAL_FEATURE: HostFeatureModule = entry => entry.terminal;

function workerFeatureFor(kind: RenderBackendKind): HostFeatureModule {
    return entry => entry.workerBackends === undefined || entry.workerBackends.includes(kind) ? entry.worker : undefined;
}

function editorWorkerFeatureFor(kind: RenderBackendKind): HostFeatureModule {
    const workerFeature = workerFeatureFor(kind);
    return entry => entry.editorWorker ?? (entry.inEditor === HostFeatureInEditor.Skipped ? undefined : workerFeature(entry));
}

class MainsWriter {
    private readonly slug: string;
    private readonly gameName: string;
    private readonly entryModule: string;
    private readonly webSettings: ProjectTargetSettings;
    private readonly serverSettings: ServerTargetSettings | undefined;

    public constructor(private readonly sources: ProjectSources, private readonly hostFeatures: readonly HostFeatureMain[]) {
        this.slug = projectSlug(sources.folder);
        this.gameName = sources.manifest?.name ?? this.slug;
        this.entryModule = sources.projectModule(sources.manifest?.entry ?? DEFAULT_ENTRY_FILE);
        this.webSettings = targetSettingsOf(sources.manifest?.targets, WEB_TARGET);
        this.serverSettings = serverTargetOf(sources.manifest?.targets);
    }

    public all(): GeneratedSource[] {
        return [
            this.terminalMain(),
            this.webPageBootstrap(),
            ...RENDER_BACKEND_KINDS.flatMap(kind => [this.webPageMain(kind), this.webWorkerMain(kind)]),
            ...RENDER_BACKEND_KINDS.map(kind => this.editorWorkerMain(kind)),
            ...(this.serverSettings === undefined ? [] : [this.serverMain(this.serverSettings)]),
            ...(this.serverSettings?.lastingWorld !== undefined || this.installsWith(HostFeatureCall.AwaitedWithServerPort, WORKER_FEATURE) ? [this.hostedServerMain()] : []),
        ];
    }

    private source(file: string, imports: readonly ModuleImport[], body: readonly string[]): GeneratedSource {
        return {file, source: generatedText([MAINS_GENERATED_HEADER, ...importLines(this.sources, file, imports), "", ...body])};
    }

    private exported(module: ModuleExport): ModuleImport {
        return {names: [module.name], module: this.sources.entryPointModule(module.entryPoint)};
    }

    private hostFeatureInstalls(module: HostFeatureModule): HostFeatureInstall[] {
        const installs: HostFeatureInstall[] = [];
        for (const entry of this.hostFeatures) {
            if (entry.call === HostFeatureCall.WithServerStart && this.serverSettings === undefined) continue;
            const named = module(entry);
            const ownCall = named === entry.worker ? entry.workerCall : named === entry.editorWorker ? entry.editorWorkerCall : undefined;
            const call = ownCall ?? entry.call ?? HostFeatureCall.WithHostArguments;
            if (named !== undefined && !installs.some(each => each.module.name === named.name)) installs.push({module: named, call});
        }
        return installs;
    }

    private hostFeatureModules(module: HostFeatureModule): ModuleExport[] {
        return this.hostFeatureInstalls(module).map(install => install.module);
    }

    private hostFeatureImports(module: HostFeatureModule): ModuleImport[] {
        return this.hostFeatureModules(module).map(named => this.exported(named));
    }

    private hostFeatureInstallLines(module: HostFeatureModule, hostArguments: string): string[] {
        return this.hostFeatureInstalls(module).map(install => GENERATED_INDENT + this.installCall(install, hostArguments));
    }

    private installCall(install: HostFeatureInstall, hostArguments: string): string {
        if (install.call === HostFeatureCall.AwaitedWithGameName) return `await ${install.module.name}(${WORLD_ARGUMENT}, ${JSON.stringify(this.gameName)});`;
        if (install.call === HostFeatureCall.WithWorld) return `${install.module.name}(${WORLD_ARGUMENT});`;
        if (install.call === HostFeatureCall.WithServerPort) return `${install.module.name}(${WORLD_ARGUMENT}, {defaultPort: ${serverPortOf(this.serverSettings!)}});`;
        if (install.call === HostFeatureCall.AwaitedWithServerPort) return `await ${install.module.name}(${WORLD_ARGUMENT}, {defaultPort: ${serverPortOf(this.serverSettings!)}});`;
        if (install.call === HostFeatureCall.WithServerStart) {
            const options = `{defaultPort: ${serverPortOf(this.serverSettings!)}, lanAddresses: ${LAN_ADDRESSES_FUNCTION}}`;
            return `${install.module.name}(${WORLD_ARGUMENT}, ${options}, ${SERVER_WORLD_ARGUMENT} => ${this.serverStartCall(SERVER_WORLD_ARGUMENT, PROJECT_DIRECTORY_OPTION)});`;
        }
        return `${install.module.name}(${hostArguments});`;
    }

    private serverStartCall(worldArgument: string, directoryOption: string): string {
        return `${START_PROJECT_EXPORT}(${worldArgument}, {${directoryOption}, networkRoles: ${SERVER_ROLES_EXPRESSION}, hostSchemas: ${SERVER_HOST_SCHEMAS_CONSTANT}})`;
    }

    private serverHostSchemasLine(): string {
        return `const ${SERVER_HOST_SCHEMAS_CONSTANT}: readonly SchemaEntry[] = [${otherBackendTypesEntryText(backendTypeNames())}];`;
    }

    private serverStartImports(): ModuleImport[] {
        return [
            {names: ["NetworkRoles"], module: this.sources.entryPointModule(ENGINE_CORE_ENTRY_POINT)},
            {names: ["SchemaEntry"], module: this.sources.entryPointModule(ENGINE_SCENE_ENTRY_POINT), typeOnly: true},
        ];
    }

    private installsWith(call: HostFeatureCall, module: HostFeatureModule): boolean {
        return this.hostFeatureInstalls(module).some(install => install.call === call);
    }

    private startProjectImport(): ModuleImport {
        return {names: [START_PROJECT_EXPORT], module: this.entryModule};
    }

    private get hostsProjects(): boolean {
        return (this.sources.manifest?.projects ?? []).length > 0;
    }

    private get startFunction(): string {
        return this.hostsProjects ? START_WITH_HOSTED_PROJECTS_CONSTANT : START_PROJECT_EXPORT;
    }

    private get startOption(): string {
        return this.hostsProjects ? `${START_PROJECT_EXPORT}: ${START_WITH_HOSTED_PROJECTS_CONSTANT}` : START_PROJECT_EXPORT;
    }

    private startImports(kind: RenderBackendKind): ModuleImport[] {
        if (!this.hostsProjects) return [this.startProjectImport()];
        return [
            this.startProjectImport(),
            {names: ["StartProject"], module: this.sources.entryPointModule(ENGINE_PROJECT_ENTRY_POINT), typeOnly: true},
            {names: [generatedHostedProjectsExport(kind)], module: this.sources.projectModule(generatedHostedProjectsFile(kind))},
        ];
    }

    private startFunctionLines(kind: RenderBackendKind): string[] {
        if (!this.hostsProjects) return [];
        return [`const ${START_WITH_HOSTED_PROJECTS_CONSTANT}: StartProject = (world, host) => ${START_PROJECT_EXPORT}(world, {...host, hostedProjects: ${generatedHostedProjectsExport(kind)}});`];
    }

    private backendSystemsImport(kind: RenderBackendKind): ModuleImport {
        return {names: [generatedBackendSystemsExport(kind)], module: this.sources.projectModule(generatedBackendSystemsFile(kind))};
    }

    private backendHostImports(kind: RenderBackendKind): ModuleImport[] {
        return [
            {names: [generatedBackendSystemsExport(kind), generatedBackendPassesExport(kind)], module: this.sources.projectModule(generatedBackendSystemsFile(kind))},
            {names: [generatedBackendSchemasExport(kind)], module: this.sources.projectModule(generatedBackendSchemasFile(kind))},
        ];
    }

    private backendHostOptions(kind: RenderBackendKind): string {
        return `backendSystems: ${generatedBackendSystemsExport(kind)}, hostSchemas: ${generatedBackendSchemasExport(kind)}`;
    }

    private terminalMain(): GeneratedSource {
        const backend = BACKEND_MAINS[TERMINAL_BACKEND];
        const hostsLocalServer = this.installsWith(HostFeatureCall.WithServerStart, TERMINAL_FEATURE);
        return this.source(TERMINAL_MAIN_FILE, [
            this.exported(backend.installer),
            {names: ["runTerminalGame"], module: this.sources.entryPointModule(TERMINAL_HOST_ENTRY_POINT)},
            ...(hostsLocalServer ? [{names: [LAN_ADDRESSES_FUNCTION], module: this.sources.entryPointModule(SERVER_HOST_ENTRY_POINT)}, ...this.serverStartImports()] : []),
            ...this.hostFeatureImports(TERMINAL_FEATURE),
            ...this.startImports(TERMINAL_BACKEND),
            ...this.backendHostImports(TERMINAL_BACKEND),
        ], [
            `const ${PROJECT_DIRECTORY_CONSTANT} = ${TERMINAL_PROJECT_DIRECTORY};`,
            ...(hostsLocalServer ? [this.serverHostSchemasLine()] : []),
            ...this.startFunctionLines(TERMINAL_BACKEND),
            "",
            `runTerminalGame(${JSON.stringify(this.gameName)}, async (world, presenter) => {`,
            `${GENERATED_INDENT}${backend.installer.name}(world, presenter, ${generatedBackendPassesExport(TERMINAL_BACKEND)});`,
            ...this.hostFeatureInstallLines(TERMINAL_FEATURE, WORLD_ARGUMENT),
            `${GENERATED_INDENT}await ${this.startFunction}(world, {directory: ${PROJECT_DIRECTORY_CONSTANT}, ${this.backendHostOptions(TERMINAL_BACKEND)}});`,
            "});",
        ]);
    }

    private serverMain(settings: ServerTargetSettings): GeneratedSource {
        return this.source(SERVER_MAIN_FILE, [
            ...this.serverStartImports(),
            {names: ["runGameServer"], module: this.sources.entryPointModule(SERVER_HOST_ENTRY_POINT)},
            {names: ["nodePlatform"], module: this.sources.entryPointModule(TERMINAL_HOST_ENTRY_POINT)},
            this.startProjectImport(),
        ], [
            `const ${PROJECT_DIRECTORY_CONSTANT} = ${TERMINAL_PROJECT_DIRECTORY};`,
            this.serverHostSchemasLine(),
            "",
            `void runGameServer(nodePlatform(), ${JSON.stringify(this.gameName)}, {defaultPort: ${serverPortOf(settings)}}, ${WORLD_ARGUMENT} => ${this.serverStartCall(WORLD_ARGUMENT, PROJECT_DIRECTORY_OPTION)});`,
        ]);
    }

    private hostedServerMain(): GeneratedSource {
        return this.source(HOSTED_SERVER_MAIN_FILE, [
            ...this.serverStartImports(),
            {names: [LAN_ADDRESSES_FUNCTION, "runHostedGameServer"], module: this.sources.entryPointModule(SERVER_HOST_ENTRY_POINT)},
            {names: ["nodePlatform"], module: this.sources.entryPointModule(TERMINAL_HOST_ENTRY_POINT)},
            this.startProjectImport(),
        ], [
            this.serverHostSchemasLine(),
            "",
            `runHostedGameServer(nodePlatform(), {lanAddresses: ${LAN_ADDRESSES_FUNCTION}}, (${WORLD_ARGUMENT}, ${DIRECTORY_ARGUMENT}) => ${this.serverStartCall(WORLD_ARGUMENT, DIRECTORY_ARGUMENT)});`,
        ]);
    }

    private webPageBootstrap(): GeneratedSource {
        const scripts = RENDER_BACKEND_KINDS.map(kind => `${kind}: ${JSON.stringify(webBundleFile(webPageBundle(this.slug, kind)))}`).join(", ");
        const projectBackend = this.webSettings.backend;
        const bootstrapNames = projectBackend === undefined ? ["loadRenderBackendScript", PAGE_DEFAULT_BACKEND_FUNCTION] : ["loadRenderBackendScript"];
        const defaultBackend = projectBackend === undefined ? `${PAGE_DEFAULT_BACKEND_FUNCTION}(document)` : JSON.stringify(projectBackend);
        return this.source(WEB_PAGE_BOOTSTRAP_FILE, [
            {names: ["connectDevReload", ...bootstrapNames], module: this.sources.entryPointModule(WEB_BOOTSTRAP_ENTRY_POINT)},
        ], [
            `loadRenderBackendScript({${scripts}}, {defaultBackend: ${defaultBackend}});`,
            "connectDevReload();",
        ]);
    }

    private webPageDisplay(kind: RenderBackendKind): {readonly module: ModuleExport, readonly expression: string} {
        const featureDisplay = this.hostFeatures.map(entry => entry.pageDisplays?.[kind]).find(display => display !== undefined);
        if (featureDisplay !== undefined) return {module: featureDisplay, expression: featureDisplay.name};
        const backend = BACKEND_MAINS[kind];
        const pixelScale = this.webSettings.pixelScale;
        const scaled = backend.scaledDisplay;
        if (pixelScale === undefined || scaled === undefined) return {module: backend.display, expression: backend.display.name};
        return {module: scaled, expression: `${scaled.name}(${pixelScale})`};
    }

    private webPageMain(kind: RenderBackendKind): GeneratedSource {
        const display = this.webPageDisplay(kind);
        const features = this.hostFeatureModules(PAGE_FEATURE);
        const fallbackOrNone = kind === GPU_BACKEND ? this.webPageDisplay(GPU_STARTUP_FALLBACK_BACKEND) : undefined;
        const featureList = `[${features.map(feature => feature.name).join(", ")}]`;
        const fallbackArgument = fallbackOrNone === undefined ? "" : `, {workerUrl: ${this.webWorkerUrl(GPU_STARTUP_FALLBACK_BACKEND)}, createDisplay: ${fallbackOrNone.expression}}`;
        const featureArgument = features.length === 0 && fallbackOrNone === undefined ? "" : `, ${featureList}`;
        return this.source(webPageMainFile(kind), [
            this.exported(display.module),
            ...(fallbackOrNone === undefined ? [] : [this.exported(fallbackOrNone.module)]),
            {names: ["startWorldPage"], module: this.sources.entryPointModule(WEB_PAGE_ENTRY_POINT)},
            ...this.hostFeatureImports(PAGE_FEATURE),
        ], [
            `startWorldPage(${this.webWorkerUrl(kind)}, ${JSON.stringify(this.gameName)}, ${display.expression}${featureArgument}${fallbackArgument});`,
        ]);
    }

    private webWorkerUrl(kind: RenderBackendKind): string {
        return JSON.stringify(webBundleFile(webWorkerBundle(this.slug, kind)));
    }

    private webWorkerMain(kind: RenderBackendKind): GeneratedSource {
        const backend = BACKEND_MAINS[kind];
        const pageWatch = backend.pageWatch;
        const workerFeature = workerFeatureFor(kind);
        return this.source(webWorkerMainFile(kind), [
            {names: ["App"], module: this.sources.entryPointModule(ENGINE_CORE_ENTRY_POINT)},
            this.exported(backend.installer),
            ...[...backend.setupImports, ...(pageWatch === undefined ? [] : [pageWatch])].map(module => this.exported(module)),
            {names: ["runProjectInWorker", "runWorldWorker"], module: this.sources.entryPointModule(WEB_WORKER_ENTRY_POINT)},
            ...this.hostFeatureImports(workerFeature),
            ...this.startImports(kind),
            ...this.backendHostImports(kind),
        ], [
            `const ${PROJECT_DIRECTORY_CONSTANT} = ${JSON.stringify(WEB_PROJECT_DIRECTORY)};`,
            ...this.startFunctionLines(kind),
            "",
            "runWorldWorker(async (page, files) => {",
            ...backend.presenterSetup.map(line => GENERATED_INDENT + line),
            `${GENERATED_INDENT}const world = new App({platform: page.platform}).createDebugWorld();`,
            `${GENERATED_INDENT}${backend.installer.name}(world, ${backend.installArguments}, ${generatedBackendPassesExport(kind)});`,
            ...(pageWatch === undefined ? [] : [`${GENERATED_INDENT}${pageWatch.name}(${WORLD_AND_PAGE_ARGUMENTS});`]),
            ...this.hostFeatureInstallLines(workerFeature, WORLD_AND_PAGE_ARGUMENTS),
            `${GENERATED_INDENT}await runProjectInWorker(world, page, files, {directory: ${PROJECT_DIRECTORY_CONSTANT}, ${this.startOption}, ${this.backendHostOptions(kind)}});`,
            "});",
        ]);
    }

    private editorWorkerMain(kind: RenderBackendKind): GeneratedSource {
        const backend = BACKEND_MAINS[kind];
        const canvasPresenter = backend.editorCanvasPresenter;
        const editorPresenter = backend.editorPresenter;
        const installerParameters = editorPresenter === undefined ? WORLD_AND_PAGE_ARGUMENTS : EDITOR_INSTALLER_PARAMETERS_WITH_GAME_VIEW;
        const editorWorkerFeature = editorWorkerFeatureFor(kind);
        return this.source(editorWorkerMainFile(kind), [
            ...(canvasPresenter === undefined ? [] : [this.exported(canvasPresenter)]),
            this.exported(backend.installer),
            this.exported(backend.editorPasses),
            ...(editorPresenter?.imports ?? backend.setupImports).map(module => this.exported(module)),
            {names: ["runProjectEditorWorker"], module: this.sources.entryPointModule(EDITOR_LAUNCH_ENTRY_POINT)},
            ...this.hostFeatureImports(editorWorkerFeature),
            ...this.startImports(kind),
            {names: [GENERATED_SCHEMAS_EXPORT], module: this.sources.projectModule(GENERATED_SCHEMAS_FILE)},
            {names: [GENERATED_PROJECT_SYSTEMS_EXPORT, GENERATED_SYSTEMS_EXPORT], module: this.sources.projectModule(GENERATED_SYSTEMS_FILE)},
            this.backendSystemsImport(kind),
        ], [
            ...this.startFunctionLines(kind),
            `runProjectEditorWorker(${this.startFunction}, {shared: ${GENERATED_SYSTEMS_EXPORT}, backend: ${generatedBackendSystemsExport(kind)}, project: ${GENERATED_PROJECT_SYSTEMS_EXPORT}, schemas: ${GENERATED_SCHEMAS_EXPORT}}, async (${installerParameters}) => {`,
            ...(editorPresenter?.setup ?? backend.presenterSetup).map(line => GENERATED_INDENT + line),
            `${GENERATED_INDENT}${backend.installer.name}(world, ${backend.installArguments}, ${backend.editorPasses.name});`,
            ...this.hostFeatureInstallLines(editorWorkerFeature, WORLD_AND_PAGE_ARGUMENTS),
            ...(canvasPresenter === undefined ? [] : [`${GENERATED_INDENT}return {canvasPresenter: ${canvasPresenter.name}(${GPU_DEVICE_VARIABLE})};`]),
            "});",
        ]);
    }
}

export function mainsOf(sources: ProjectSources, table: readonly HostFeatureMain[]): GeneratorOutput {
    const hostFeatures = table.length === 0 ? table : reachableHostFeatureMains(table, projectReachabilityOf(sources), sources.manifest);
    return {sources: new MainsWriter(sources, hostFeatures).all(), warnings: []};
}

export const MAINS_GENERATOR: ProjectGenerator = {
    name: MAINS_GENERATOR_NAME,
    version: MAINS_GENERATOR_VERSION,
    files: [
        TERMINAL_MAIN_FILE,
        WEB_PAGE_BOOTSTRAP_FILE,
        ...RENDER_BACKEND_KINDS.flatMap(kind => [webPageMainFile(kind), webWorkerMainFile(kind)]),
        ...RENDER_BACKEND_KINDS.map(editorWorkerMainFile),
        SERVER_MAIN_FILE,
        HOSTED_SERVER_MAIN_FILE,
    ],
    generate: sources => mainsOf(sources, HOST_FEATURE_MAINS),
};
