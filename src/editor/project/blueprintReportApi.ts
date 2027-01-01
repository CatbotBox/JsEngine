import type {BlueprintValue} from "../../engine/blueprints/blueprintValues";
import type {SceneJsonObject} from "../../engine/scene/sceneDocument";

export const PROJECT_BLUEPRINT_REPORT_ROUTE = "blueprint-report";

export type BlueprintReportPinDirection = "in" | "out";
export type BlueprintReplayNote = "skipped" | "spawnsGhost";
export type BlueprintProblemSeverity = "error" | "warning";

const REPLAY_NOTES: readonly unknown[] = ["skipped", "spawnsGhost"] satisfies readonly BlueprintReplayNote[];
const PROBLEM_SEVERITIES: readonly unknown[] = ["error", "warning"] satisfies readonly BlueprintProblemSeverity[];
const UNMARKED_PROBLEM_SEVERITY: BlueprintProblemSeverity = "error";

export interface BlueprintReportRequest {
    readonly path: string;
    readonly text: string;
    readonly paletteKey?: string;
}

export interface BlueprintReportPin {
    readonly name: string;
    readonly direction: BlueprintReportPinDirection;
    readonly type: string;
    readonly fallback?: BlueprintValue;
    readonly optional?: boolean;
}

export interface BlueprintReportNode {
    readonly id: string;
    readonly title: string;
    readonly category: string;
    readonly pins: readonly BlueprintReportPin[];
    readonly replay?: BlueprintReplayNote;
    readonly description?: string;
}

export interface BlueprintPaletteEntry {
    readonly title: string;
    readonly category: string;
    readonly type: string;
    readonly values: SceneJsonObject;
    readonly pins: readonly BlueprintReportPin[];
    readonly path?: readonly string[];
    readonly choices?: Readonly<Record<string, readonly string[]>>;
}

export interface BlueprintReportProblem {
    readonly nodeId?: string;
    readonly subject: string;
    readonly message: string;
    readonly severity?: BlueprintProblemSeverity;
}

export interface BlueprintReportLines {
    readonly nodeId: string;
    readonly firstLine: number;
    readonly lastLine: number;
}

export interface BlueprintReport {
    readonly paletteKey: string;
    readonly palette: readonly BlueprintPaletteEntry[];
    readonly components?: readonly string[];
    readonly systems?: readonly string[];
    readonly nodes: readonly BlueprintReportNode[];
    readonly problems: readonly BlueprintReportProblem[];
    readonly generatedFile: string;
    readonly nodeMap: readonly BlueprintReportLines[];
}

export type BlueprintReportResponse = Omit<BlueprintReport, "palette"> & {readonly palette?: readonly BlueprintPaletteEntry[]};

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isListOf(value: unknown, isItem: (item: unknown) => boolean): boolean {
    return Array.isArray(value) && value.every(isItem);
}

function isPin(value: unknown): boolean {
    return isRecord(value) && typeof value.name === "string" && (value.direction === "in" || value.direction === "out") && typeof value.type === "string";
}

function isNode(value: unknown): boolean {
    return isRecord(value) && typeof value.id === "string" && typeof value.title === "string" && typeof value.category === "string" && isListOf(value.pins, isPin)
        && (value.replay === undefined || REPLAY_NOTES.includes(value.replay)) && (value.description === undefined || isText(value.description));
}

function isText(value: unknown): boolean {
    return typeof value === "string";
}

function isPaletteEntry(value: unknown): boolean {
    return isRecord(value) && typeof value.title === "string" && typeof value.category === "string" && typeof value.type === "string" && isRecord(value.values) && isListOf(value.pins, isPin)
        && (value.path === undefined || isListOf(value.path, isText))
        && (value.choices === undefined || isRecord(value.choices) && Object.values(value.choices).every(listed => isListOf(listed, isText)));
}

function isProblem(value: unknown): boolean {
    return isRecord(value) && typeof value.subject === "string" && typeof value.message === "string" && (value.nodeId === undefined || typeof value.nodeId === "string")
        && (value.severity === undefined || PROBLEM_SEVERITIES.includes(value.severity));
}

export function severityOfReportProblem(problem: BlueprintReportProblem): BlueprintProblemSeverity {
    return problem.severity ?? UNMARKED_PROBLEM_SEVERITY;
}

function isLines(value: unknown): boolean {
    return isRecord(value) && typeof value.nodeId === "string" && typeof value.firstLine === "number" && typeof value.lastLine === "number";
}

export function isBlueprintReportRequest(value: unknown): value is BlueprintReportRequest {
    return isRecord(value) && typeof value.path === "string" && typeof value.text === "string" && (value.paletteKey === undefined || typeof value.paletteKey === "string");
}

export function isBlueprintReportResponse(value: unknown): value is BlueprintReportResponse {
    return isRecord(value)
        && typeof value.paletteKey === "string"
        && (value.palette === undefined || isListOf(value.palette, isPaletteEntry))
        && (value.components === undefined || isListOf(value.components, isText))
        && (value.systems === undefined || isListOf(value.systems, isText))
        && isListOf(value.nodes, isNode)
        && isListOf(value.problems, isProblem)
        && typeof value.generatedFile === "string"
        && isListOf(value.nodeMap, isLines);
}
