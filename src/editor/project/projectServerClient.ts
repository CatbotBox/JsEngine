import type {ProjectTarget} from "../../engine/project/projectTargets";
import {isBlueprintReportResponse, PROJECT_BLUEPRINT_REPORT_ROUTE} from "./blueprintReportApi";
import type {BlueprintReportRequest, BlueprintReportResponse} from "./blueprintReportApi";
import {CollabRole} from "./collabProtocol";
import {isAllowControlsResult, PROJECT_ALLOW_CONTROLS_ROUTE} from "./heldControls";
import type {AllowControlsRequest, HeldControls} from "./heldControls";
import {HttpProjectFileSystem} from "./httpProjectFileSystem";
import {responseFailure} from "./httpFetch";
import type {HttpFetch, HttpRequestInit, HttpResponseLike} from "./httpFetch";
import {exportedProject} from "./projectLibraryClient";
import type {ExportedWebsite, WebsiteStep} from "./websiteExportApi";
import {exportedWebsite} from "./websiteExportClient";
import {NO_OWNER_RIGHTS, ownerHeaders} from "./ownerRights";
import type {OwnerRights} from "./ownerRights";
import {ServerEventStream} from "./serverEvents";
import type {StreamingFetch} from "./serverEvents";
import {DEFAULT_NEW_PROJECT_TEMPLATE} from "./newProjectTemplates";
import type {NewProjectTemplate} from "./newProjectTemplates";
import {editorSettingsOf} from "./editorSettings";
import type {EditorSettings, GameTarget} from "./editorSettings";
import {
    EDITOR_SETTINGS_UPDATE_METHOD,
    HTTP_FORBIDDEN,
    HTTP_UNAUTHORIZED,
    isGenerateProjectReport,
    isPackageResult,
    isTargetReportResult,
    PROJECT_EDITOR_SETTINGS_ROUTE,
    PROJECT_GENERATE_ROUTE,
    PROJECT_LATEST_BUILD_ROUTE,
    PROJECT_PACKAGE_ROUTE,
    PROJECT_SHARED_ROUTE,
    PROJECT_TARGET_REPORT_ROUTE,
    projectApiError,
    projectApiUrl,
} from "./projectServerApi";
import type {
    BrowseResult,
    BuildProjectRequest,
    BuildProjectResult,
    CreateProjectRequest,
    GenerateProjectReport,
    OpenProjectRequest,
    OpenProjectResult,
    PackageResult,
    PickFolderResult,
    ProjectCapabilities,
    TargetReportRequest,
    TargetReportResult,
} from "./projectServerApi";

export type ProjectServerConnection =
    | {readonly kind: "connected"; readonly client: ProjectServerClient}
    | {readonly kind: "unpaired"}
    | {readonly kind: "absent"};

const JSON_HEADERS: Readonly<Record<string, string>> = {"Content-Type": "application/json"};
const NO_STORE: RequestCache = "no-store";
const UNPAIRED: ProjectServerConnection = {kind: "unpaired"};
const ABSENT: ProjectServerConnection = {kind: "absent"};

function isCapabilities(value: unknown): value is ProjectCapabilities {
    if (typeof value !== "object" || value === null) return false;
    const capabilities = value as {build?: unknown, pickFolder?: unknown, browse?: unknown};
    return typeof capabilities.build === "boolean" && typeof capabilities.pickFolder === "boolean" && typeof capabilities.browse === "boolean";
}

export function browserFetch(): HttpFetch & StreamingFetch {
    return (url: string, init?: HttpRequestInit) => fetch(url, init as RequestInit) as unknown as Promise<HttpResponseLike & Response>;
}

export class ProjectServerClient {
    private constructor(public readonly capabilities: ProjectCapabilities, private readonly fetch: HttpFetch & StreamingFetch, private readonly ownerRights: OwnerRights) {
    }

    public static async connect(fetchFunction: HttpFetch & StreamingFetch = browserFetch(), ownerRights: OwnerRights = NO_OWNER_RIGHTS): Promise<ProjectServerClient | undefined> {
        const connection = await ProjectServerClient.connection(fetchFunction, ownerRights);
        return connection.kind === "connected" ? connection.client : undefined;
    }

    public static async connection(fetchFunction: HttpFetch & StreamingFetch = browserFetch(), ownerRights: OwnerRights = NO_OWNER_RIGHTS): Promise<ProjectServerConnection> {
        try {
            const response = await fetchFunction(projectApiUrl("capabilities"), {cache: NO_STORE});
            if (response.status === HTTP_UNAUTHORIZED) return UNPAIRED;
            if (!response.ok) return ABSENT;
            const capabilities = JSON.parse(await response.text()) as unknown;
            return isCapabilities(capabilities) ? {kind: "connected", client: new ProjectServerClient(capabilities, fetchFunction, ownerRights)} : ABSENT;
        } catch {
            return ABSENT;
        }
    }

    public get sharedProjectOnly(): boolean {
        return this.capabilities.sharedProjectOnly === true;
    }

    public get role(): CollabRole {
        return this.capabilities.readOnlyGuest === true ? CollabRole.Guest : CollabRole.Editor;
    }

    public async shared(): Promise<OpenProjectResult> {
        return await this.json<OpenProjectResult>(PROJECT_SHARED_ROUTE, {cache: NO_STORE});
    }

    public async latestBuild(projectId: string): Promise<BuildProjectResult> {
        return await this.json<BuildProjectResult>(`${encodeURIComponent(projectId)}/${PROJECT_LATEST_BUILD_ROUTE}`, {cache: NO_STORE});
    }

    public async openOrShared(path: string): Promise<OpenProjectResult> {
        return this.sharedProjectOnly ? await this.shared() : await this.open(path);
    }

    public async buildOrLatest(projectId: string, gameTarget?: GameTarget): Promise<BuildProjectResult> {
        return this.sharedProjectOnly && !this.capabilities.build ? await this.latestBuild(projectId) : await this.build(projectId, gameTarget);
    }

    public async pickFolder(): Promise<string | null> {
        return (await this.ownerPost<PickFolderResult>("pick-folder", {})).path;
    }

    public async browse(path: string | undefined): Promise<BrowseResult> {
        const query = path === undefined ? "" : `?path=${encodeURIComponent(path)}`;
        return await this.ownerJson<BrowseResult>(`browse${query}`, {cache: NO_STORE, headers: ownerHeaders(this.ownerRights)});
    }

    public async open(path: string): Promise<OpenProjectResult> {
        const body: OpenProjectRequest = {path};
        return await this.ownerPost<OpenProjectResult>("open", body);
    }

    public async create(path: string, name: string, template: NewProjectTemplate = DEFAULT_NEW_PROJECT_TEMPLATE): Promise<OpenProjectResult> {
        const body: CreateProjectRequest = {path, name, template};
        return await this.ownerPost<OpenProjectResult>("create", body);
    }

    public async build(projectId: string, gameTarget?: GameTarget): Promise<BuildProjectResult> {
        const body: BuildProjectRequest = gameTarget === undefined ? {} : {gameTarget};
        return await this.post<BuildProjectResult>(`${encodeURIComponent(projectId)}/build`, body);
    }

    public async generate(projectId: string): Promise<GenerateProjectReport> {
        const report = await this.post<unknown>(`${encodeURIComponent(projectId)}/${PROJECT_GENERATE_ROUTE}`, {});
        if (!isGenerateProjectReport(report)) throw new Error(`the project server answered generate with ${JSON.stringify(report)}`);
        return report;
    }

    public async targetReport(projectId: string, target: ProjectTarget): Promise<TargetReportResult> {
        const body: TargetReportRequest = {target};
        const result = await this.post<unknown>(`${encodeURIComponent(projectId)}/${PROJECT_TARGET_REPORT_ROUTE}`, body);
        if (!isTargetReportResult(result)) throw new Error(`the project server answered target-report with ${JSON.stringify(result)}`);
        return result;
    }

    public async blueprintReport(projectId: string, request: BlueprintReportRequest): Promise<BlueprintReportResponse> {
        const report = await this.post<unknown>(`${encodeURIComponent(projectId)}/${PROJECT_BLUEPRINT_REPORT_ROUTE}`, request);
        if (!isBlueprintReportResponse(report)) throw new Error(`the project server answered blueprint-report with ${JSON.stringify(report)}`);
        return report;
    }

    public async exportProject(projectId: string): Promise<Uint8Array> {
        return await exportedProject(this.fetch, projectId);
    }

    public async exportWebsite(projectId: string, onStep: (step: WebsiteStep) => void): Promise<ExportedWebsite> {
        return await exportedWebsite(this.fetch, projectId, onStep);
    }

    public async packageProject(projectId: string): Promise<PackageResult> {
        const result = await this.post<unknown>(`${encodeURIComponent(projectId)}/${PROJECT_PACKAGE_ROUTE}`, {});
        if (!isPackageResult(result)) throw new Error(`the project server answered package with ${JSON.stringify(result)}`);
        return result;
    }

    public async editorSettings(projectId: string): Promise<EditorSettings> {
        return editorSettingsOf(await this.json<unknown>(this.editorSettingsRoute(projectId), {cache: NO_STORE}));
    }

    public async updateEditorSettings(projectId: string, settings: EditorSettings): Promise<EditorSettings> {
        const init: HttpRequestInit = {method: EDITOR_SETTINGS_UPDATE_METHOD, body: JSON.stringify(settings), headers: JSON_HEADERS};
        return editorSettingsOf(await this.json<unknown>(this.editorSettingsRoute(projectId), init));
    }

    public async allowControls(projectId: string, revision: string): Promise<HeldControls | undefined> {
        const body: AllowControlsRequest = {revision};
        const result = await this.ownerPost<unknown>(`${encodeURIComponent(projectId)}/${PROJECT_ALLOW_CONTROLS_ROUTE}`, body);
        if (!isAllowControlsResult(result)) throw new Error(`the project server answered ${PROJECT_ALLOW_CONTROLS_ROUTE} with ${JSON.stringify(result)}`);
        return result.heldOrNull ?? undefined;
    }

    public events(projectId: string): ServerEventStream {
        return new ServerEventStream(projectApiUrl(`${encodeURIComponent(projectId)}/events`), {fetch: this.fetch});
    }

    public files(projectId: string, rootLabel: string, events: ServerEventStream): HttpProjectFileSystem {
        return new HttpProjectFileSystem({projectId, rootLabel, fetch: this.fetch, events, showInFolder: this.capabilities.showInFolder, ownerRights: this.sharedProjectOnly ? NO_OWNER_RIGHTS : this.ownerRights});
    }

    private editorSettingsRoute(projectId: string): string {
        return `${encodeURIComponent(projectId)}/${PROJECT_EDITOR_SETTINGS_ROUTE}`;
    }

    private async post<T>(route: string, body: unknown): Promise<T> {
        return await this.json<T>(route, {method: "POST", body: JSON.stringify(body), headers: JSON_HEADERS});
    }

    private async ownerPost<T>(route: string, body: unknown): Promise<T> {
        return await this.ownerJson<T>(route, {method: "POST", body: JSON.stringify(body), headers: {...JSON_HEADERS, ...ownerHeaders(this.ownerRights)}});
    }

    private async ownerJson<T>(route: string, init: HttpRequestInit): Promise<T> {
        const rights = this.ownerRights, ownServer = !this.sharedProjectOnly;
        return await this.json<T>(route, init, ownServer && rights.kind === "refused" ? rights.openingProblem : undefined);
    }

    private async json<T>(route: string, init: HttpRequestInit, problemIfForbiddenOrNone?: string): Promise<T> {
        const response = await this.fetch(projectApiUrl(route), init);
        if (response.status === HTTP_FORBIDDEN && problemIfForbiddenOrNone !== undefined) throw new Error(problemIfForbiddenOrNone);
        if (!response.ok) {
            const failure = await responseFailure(response);
            throw projectApiError(failure.message, failure);
        }
        return JSON.parse(await response.text()) as T;
    }
}
