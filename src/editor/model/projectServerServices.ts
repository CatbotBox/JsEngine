import type {ProjectTarget} from "../../engine/project/projectTargets";
import type {GenerateProjectReport, PackageResult, TargetReportResult} from "../project/projectServerApi";
import type {ProjectServerClient} from "../project/projectServerClient";

export interface ProjectServerServices {
    readonly path: string;
    readonly name: string;
    readonly buildUnavailableReason: string | undefined;

    generate(): Promise<GenerateProjectReport>;

    targetReport(target: ProjectTarget): Promise<TargetReportResult>;

    packageProject(): Promise<PackageResult>;
}

export function projectServerServicesOf(server: ProjectServerClient, projectId: string, path: string, name: string): ProjectServerServices {
    return {
        path,
        name,
        buildUnavailableReason: server.capabilities.buildUnavailableReason,
        generate: () => server.generate(projectId),
        targetReport: target => server.targetReport(projectId, target),
        packageProject: () => server.packageProject(projectId),
    };
}
