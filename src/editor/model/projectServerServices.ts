import type {ProjectTarget} from "../../engine/project/projectTargets";
import type {BlueprintReportRequest, BlueprintReportResponse} from "../project/blueprintReportApi";
import type {EditorSettings} from "../project/editorSettings";
import type {GenerateProjectReport, PackageResult, TargetReportResult} from "../project/projectServerApi";
import type {ProjectServerClient} from "../project/projectServerClient";
import type {ExportedWebsite, WebsiteStep} from "../project/websiteExportApi";
import type {ProjectSharingAccess} from "./projectSharingAccess";

export interface ProjectServerServices {
    readonly path: string;
    readonly name: string;
    readonly buildUnavailableReason: string | undefined;
    readonly sharing: ProjectSharingAccess;

    exportZip(): Promise<Uint8Array>;

    exportWebsite?(onStep: (step: WebsiteStep) => void): Promise<ExportedWebsite>;

    generate(): Promise<GenerateProjectReport>;

    targetReport(target: ProjectTarget): Promise<TargetReportResult>;

    packageProject(): Promise<PackageResult>;

    blueprintReport(request: BlueprintReportRequest): Promise<BlueprintReportResponse>;

    editorSettings(): Promise<EditorSettings>;

    updateEditorSettings(settings: EditorSettings): Promise<EditorSettings>;
}

export interface ServedProject {
    readonly id: string;
    readonly path: string;
    readonly name: string;
}

export function projectServerServicesOf(server: ProjectServerClient, project: ServedProject, sharing: ProjectSharingAccess): ProjectServerServices {
    const {id: projectId, path, name} = project;
    return {
        path,
        name,
        sharing,
        buildUnavailableReason: server.capabilities.buildUnavailableReason,
        exportZip: () => server.exportProject(projectId),
        ...server.capabilities.exportsWebsites === true ? {exportWebsite: onStep => server.exportWebsite(projectId, onStep)} : {},
        generate: () => server.generate(projectId),
        targetReport: target => server.targetReport(projectId, target),
        packageProject: () => server.packageProject(projectId),
        blueprintReport: request => server.blueprintReport(projectId, request),
        editorSettings: () => server.editorSettings(projectId),
        updateEditorSettings: settings => server.updateEditorSettings(projectId, settings),
    };
}
