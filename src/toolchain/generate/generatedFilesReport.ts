import {displayPath} from "../project";
import {describeGeneratedFileState} from "./generatedFiles";
import type {GeneratedFiles} from "./generatedFiles";

export type GeneratedFilesReportMode = "generate" | "check" | "regenerate";

export type ReportLine = (line: string) => void;

const PRINT_TO_STDOUT: ReportLine = line => console.log(line);

export function reportGeneratedFiles(generated: GeneratedFiles, mode: GeneratedFilesReportMode, print: ReportLine = PRINT_TO_STDOUT): string[] {
    for (const warning of generated.warnings) console.warn(`warning: ${warning}`);
    const problems: string[] = [];
    for (const file of generated.files) {
        const path = displayPath(file.path);
        if (file.state === "upToDate") {
            if (mode !== "regenerate") print(`${path} is up to date`);
        } else if (mode === "check") {
            problems.push(`${path} ${describeGeneratedFileState(file)}`);
        } else if (file.state === "unused") {
            print(`removed ${path}`);
        } else {
            print(`wrote ${path}`);
        }
    }
    return problems;
}
