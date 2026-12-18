import type {ProjectTarget} from "../../engine/project/projectTargets";
import type {BlueprintReportRequest, BlueprintReportResponse} from "../project/blueprintReportApi";
import type {EditorSettings} from "../project/editorSettings";
import type {GenerateProjectReport, PackageResult, TargetReportResult} from "../project/projectServerApi";
import type {ProjectServerClient} from "../project/projectServerClient";

export interface ProjectServerServices {
    readonly path: string;
    readonly name: string;
    readonly buildUnavailableReason: string | undefined;

    generate(): Promise<GenerateProjectReport>;

    targetReport(target: ProjectTarget): Promise<TargetReportResult>;

    packageProject(): Promise<PackageResult>;

    blueprintReport(request: BlueprintReportRequest): Promise<BlueprintReportResponse>;

    editorSettings(): Promise<EditorSettings>;

    updateEditorSettings(settings: EditorSettings): Promise<EditorSettings>;
}

export function projectServerServicesOf(server: ProjectServerClient, projectId: string, path: string, name: string): ProjectServerServices {
    return {
        path,
        name,
        buildUnavailableReason: server.capabilities.buildUnavailableReason,
        generate: () => server.generate(projectId),
        targetReport: target => server.targetReport(projectId, target),
        packageProject: () => server.packageProject(projectId),
        blueprintReport: request => server.blueprintReport(projectId, request),
        editorSettings: () => server.editorSettings(projectId),
        updateEditorSettings: settings => server.updateEditorSettings(projectId, settings),
    };
}
