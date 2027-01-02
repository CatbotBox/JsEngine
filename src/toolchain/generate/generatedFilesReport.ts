import {dirname, relative} from "path";
import {countText, limitedLines} from "../output/textLimits";
import {displayPath} from "../project";
import {describeGeneratedFileState} from "./generatedFiles";
import type {GeneratedFile, GeneratedFiles} from "./generatedFiles";

export type GeneratedFilesReportMode = "generate" | "check" | "regenerate";

export type ReportLine = (line: string) => void;

const PRINT_TO_STDOUT: ReportLine = line => console.log(line);
const MAX_FILES_NAMED = 3;
const MAX_WARNINGS = 10;
const PARENT_FOLDER = "..";
const WARNINGS_HINT = "fix these first";

function commonFolderOf(paths: readonly string[]): string {
    return paths.map(path => dirname(path)).reduce((common, folder) => {
        let shared = common;
        while (relative(shared, folder).startsWith(PARENT_FOLDER)) shared = dirname(shared);
        return shared;
    });
}

function filesText(files: readonly GeneratedFile[]): string {
    const paths = files.map(file => file.path);
    if (paths.length <= MAX_FILES_NAMED) return paths.map(displayPath).join(", ");
    return `${countText(paths.length, "file")} in ${displayPath(commonFolderOf(paths))}`;
}

function printWritten(outdated: readonly GeneratedFile[], print: ReportLine): void {
    const removed = outdated.filter(file => file.state === "unused"), written = outdated.filter(file => file.state !== "unused");
    if (written.length > 0) print(`wrote ${filesText(written)}`);
    if (removed.length > 0) print(`removed ${filesText(removed)}`);
}

export function reportGeneratedFiles({files, warnings}: GeneratedFiles, mode: GeneratedFilesReportMode, print: ReportLine = PRINT_TO_STDOUT): string[] {
    for (const line of limitedLines(warnings.map(warning => `warning: ${warning}`), MAX_WARNINGS, WARNINGS_HINT)) console.warn(line);
    const outdated = files.filter(file => file.state !== "upToDate");
    if (mode !== "check") printWritten(outdated, print);
    if (mode !== "regenerate" && outdated.length === 0) print(`${countText(files.length, "generated file")} up to date`);
    return mode === "check" ? outdated.map(file => `${displayPath(file.path)} ${describeGeneratedFileState(file)}`) : [];
}
