import * as ts from "typescript";
import {isInside} from "./projectSources";
import type {CacheableFileExtraction, ProjectSources} from "./projectSources";

interface CheckedProgram {
    readonly sourceFiles: readonly ts.SourceFile[];
    readonly diagnostics: readonly string[];
}

const MESSAGE_CHAIN_SEPARATOR = " ";
const FIRST_LINE_NUMBER = 1;
const FIRST_COLUMN_NUMBER = 1;
const NODE_MODULES_SEGMENT = "node_modules";

function diagnosticLine(sources: ProjectSources, fileName: string, diagnostic: ts.Diagnostic): string {
    const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, MESSAGE_CHAIN_SEPARATOR);
    const sourceFile = diagnostic.file;
    const where = sources.relativeFile(sourceFile?.fileName ?? fileName);
    if (sourceFile === undefined || diagnostic.start === undefined) return `${where} ${message}`;
    const {line, character} = sourceFile.getLineAndCharacterOfPosition(diagnostic.start);
    return `${where}:${line + FIRST_LINE_NUMBER}:${character + FIRST_COLUMN_NUMBER} ${message}`;
}

const fileTypeDiagnostics: CacheableFileExtraction<readonly string[]> = (sources, file) => {
    const sourceFile = sources.program.getSourceFile(file);
    if (sourceFile === undefined) return [];
    const diagnostics = [...sources.program.getSyntacticDiagnostics(sourceFile), ...sources.program.getSemanticDiagnostics(sourceFile)];
    return diagnostics.map(diagnostic => diagnosticLine(sources, file, diagnostic));
};

function isOwnSourceFile(sources: ProjectSources, file: string): boolean {
    return isInside(sources.folder, file) && !sources.relativeFile(file).split("/").includes(NODE_MODULES_SEGMENT);
}

function sameSourceFiles(recorded: readonly ts.SourceFile[], current: readonly ts.SourceFile[]): boolean {
    return recorded.length === current.length && recorded.every((sourceFile, index) => sourceFile === current[index]);
}

export function projectTypeDiagnostics(sources: ProjectSources): readonly string[] {
    return sources.files.filter(file => isOwnSourceFile(sources, file)).flatMap(file => sources.extractFromFile(file, fileTypeDiagnostics));
}

export class ProjectTypeChecks {
    private readonly checkedByFolder = new Map<string, CheckedProgram>();

    public readonly diagnosticsOf = (sources: ProjectSources): readonly string[] => {
        const sourceFiles = sources.program.getSourceFiles();
        const checked = this.checkedByFolder.get(sources.folder);
        if (checked !== undefined && sameSourceFiles(checked.sourceFiles, sourceFiles)) return checked.diagnostics;
        const diagnostics = projectTypeDiagnostics(sources);
        this.checkedByFolder.set(sources.folder, {sourceFiles, diagnostics});
        return diagnostics;
    };
}
