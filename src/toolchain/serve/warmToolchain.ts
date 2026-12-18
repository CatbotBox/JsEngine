import type {ProjectWorkerBuildReport} from "../../editor/desktop";
import type {BlueprintReportOperation, BuildEditorOperation, GenerateOperation} from "../../editor/desktop/toolchainServerProtocol";
import type {BlueprintReportResponse} from "../../editor/project/blueprintReportApi";
import type {GenerateProjectReport} from "../../editor/project/projectServerApi";
import {blueprintReportOf} from "../blueprints/blueprintReport";
import {BlueprintCatalogCache, blueprintReportCatalog} from "../blueprints/blueprintReportCatalog";
import {BLUEPRINTS_GENERATOR} from "../blueprints/blueprintsGenerator";
import {editorWorkerReport} from "../build/editorBuild";
import {generateReport} from "../commands/generate";
import type {GeneratedFiles} from "../generate/generatedFiles";
import {IncrementalGenerator} from "../generate/incrementalGenerator";
import {ProjectTypeChecks} from "../generate/projectTypeDiagnostics";
import {editorSimulationOf} from "../targets";
import type {ToolchainOperations} from "./toolchainServer";

export class WarmToolchain implements ToolchainOperations {
    private readonly generator = new IncrementalGenerator();
    private readonly typeChecks = new ProjectTypeChecks();
    private readonly blueprintCatalogs = new BlueprintCatalogCache();

    public async buildEditor(operation: BuildEditorOperation): Promise<ProjectWorkerBuildReport> {
        const simulation = editorSimulationOf(operation.simulate, operation.backend);
        return await editorWorkerReport(operation.project, simulation, folder => this.generator.writeGeneratedFiles([folder], this.typeChecks.diagnosticsOf)[0]);
    }

    public generate(operation: GenerateOperation): GenerateProjectReport {
        return generateReport(operation.project, folder => this.generateProject(folder));
    }

    public blueprintReport(operation: BlueprintReportOperation): BlueprintReportResponse {
        const {project, path, text, paletteKey} = operation;
        const catalog = this.blueprintCatalogs.catalogOf(project, () => blueprintReportCatalog(this.generator.sourcesBefore(BLUEPRINTS_GENERATOR, project), path));
        return blueprintReportOf(text, path, catalog, paletteKey);
    }

    private generateProject(folder: string): GeneratedFiles {
        return this.generator.writeGeneratedFiles([folder])[0];
    }
}
