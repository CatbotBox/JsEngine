import {existsSync} from "fs";
import {join} from "path";
import {CliError} from "../cliArguments";
import {writeGeneratedFiles} from "../generate/generatedFiles";
import {reportGeneratedFiles} from "../generate/generatedFilesReport";
import {displayPath} from "../project";

export type GeneratedFilesUse = "regenerate" | "asTheyAre";

const PRINT_TO_STDERR = (line: string): void => console.warn(line);

export function prepareGeneratedFiles(folder: string, use: GeneratedFilesUse): void {
    if (use === "regenerate") reportGeneratedFiles(writeGeneratedFiles(folder), "regenerate", PRINT_TO_STDERR);
}

export function projectModuleExport(folder: string, file: string, exportName: string): unknown {
    const path = join(folder, file);
    if (!existsSync(path)) throw new CliError(`${displayPath(path)} does not exist; run jsengine generate, or drop --no-generate`);
    const loaded = require(path) as Readonly<Record<string, unknown>>;
    const value = loaded[exportName];
    if (value === undefined) throw new CliError(`${displayPath(path)} exports no ${exportName}; run jsengine generate, or drop --no-generate`);
    return value;
}
