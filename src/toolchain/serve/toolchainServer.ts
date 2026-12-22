import type {ProjectWorkerBuildReport} from "../../editor/desktop";
import {BLUEPRINT_REPORT_OP, BUILD_EDITOR_OP, GENERATE_OP, parseToolchainRequest, toolchainReplyRecord} from "../../editor/desktop/toolchainServerProtocol";
import type {BlueprintReportOperation, BuildEditorOperation, GenerateOperation, ToolchainRequest} from "../../editor/desktop/toolchainServerProtocol";
import type {BlueprintReportResponse} from "../../editor/project/blueprintReportApi";
import type {GenerateProjectReport} from "../../editor/project/projectServerApi";
import {errorText} from "../../engine/debugging/errorText";

export interface ToolchainOperations {
    buildEditor(operation: BuildEditorOperation): Promise<ProjectWorkerBuildReport>;
    generate(operation: GenerateOperation): GenerateProjectReport;
    blueprintReport(operation: BlueprintReportOperation): BlueprintReportResponse;
}

export class ToolchainServer {
    public constructor(private readonly operations: ToolchainOperations) {
    }

    public async answer(line: string): Promise<string | undefined> {
        if (line.trim().length === 0) return undefined;
        const parsed = parseToolchainRequest(line);
        if (!parsed.ok) return toolchainReplyRecord({id: parsed.id, error: parsed.problem});
        const {id} = parsed.request;
        try {
            return toolchainReplyRecord({id, report: await this.reportFor(parsed.request)});
        } catch (error) {
            return toolchainReplyRecord({id, error: errorText(error)});
        }
    }

    private async reportFor(request: ToolchainRequest): Promise<ProjectWorkerBuildReport | GenerateProjectReport | BlueprintReportResponse> {
        switch (request.op) {
            case BUILD_EDITOR_OP:
                return await this.operations.buildEditor(request);
            case GENERATE_OP:
                return this.operations.generate(request);
            case BLUEPRINT_REPORT_OP:
                return this.operations.blueprintReport(request);
        }
    }
}

export async function answerRequests(lines: AsyncIterable<string>, server: ToolchainServer, write: (reply: string) => void): Promise<void> {
    for await (const line of lines) {
        const reply = await server.answer(line);
        if (reply !== undefined) write(reply);
    }
}
