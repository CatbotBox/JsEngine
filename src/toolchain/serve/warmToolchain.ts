import type {ProjectWorkerBuildReport} from "../../editor/desktop";
import type {BuildEditorOperation, GenerateOperation} from "../../editor/desktop/toolchainServerProtocol";
import type {GenerateProjectReport} from "../../editor/project/projectServerApi";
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

    public async buildEditor(operation: BuildEditorOperation): Promise<ProjectWorkerBuildReport> {
        const simulation = editorSimulationOf(operation.simulate, operation.backend);
        return await editorWorkerReport(operation.project, simulation, folder => this.generator.writeGeneratedFiles([folder], this.typeChecks.diagnosticsOf)[0]);
    }

    public generate(operation: GenerateOperation): GenerateProjectReport {
        return generateReport(operation.project, folder => this.generateProject(folder));
    }

    private generateProject(folder: string): GeneratedFiles {
        return this.generator.writeGeneratedFiles([folder])[0];
    }
}
