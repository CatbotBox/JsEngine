import type {OptionSpec, ParsedOptions} from "../cliArguments";
import {jsonText, textTreeLines} from "../projectData/textTree";
import type {Inspection} from "../projectData/textTree";
import {fittedTreeLines} from "./fittedTree";

const LINE_END = "\n";
const FULL_HINT = "--full shows everything";

export type OutputExtent = "limited" | "full";

export const OUTPUT_OPTIONS = {
    json: {kind: "flag"},
    full: {kind: "flag"},
} as const satisfies Readonly<Record<string, OptionSpec>>;

export function outputExtentOf(options: ParsedOptions): OutputExtent {
    return options.flag("full") ? "full" : "limited";
}

export function printLine(text: string): void {
    process.stdout.write(text + LINE_END);
}

export function printResult(options: ParsedOptions, text: string, json: unknown): void {
    printLine(options.flag("json") ? jsonText(json) : text);
}

export function printInspection(options: ParsedOptions, {json, nodes}: Inspection, narrowerHint: string): void {
    const lines = outputExtentOf(options) === "full" ? textTreeLines(nodes) : fittedTreeLines(nodes, `${narrowerHint}; ${FULL_HINT}`);
    if (lines.length > 0 || options.flag("json")) printResult(options, lines.join(LINE_END), json);
}
