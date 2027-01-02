import {displayPath} from "../project";
import {absoluteBuildPath} from "./editorBuildErrors";

type BundleLog = BuildMessage | ResolveMessage;

export function bundleLogLine({message, position}: BundleLog): string {
    return position === null ? message : `${displayPath(absoluteBuildPath(position.file))}:${position.line}:${position.column}: ${message}`;
}

export function bundleLogLines(logs: readonly BundleLog[]): string[] {
    return logs.map(bundleLogLine);
}
