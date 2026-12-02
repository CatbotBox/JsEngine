import type {AppendStream, NodeFs, NodePath} from "./nodeFsShims";

interface NodeUtil {
    format(...data: unknown[]): string;
    inspect(value: unknown, options?: object): string;
}

export interface NodeLogHost {
    format(...data: unknown[]): string;
    inspect(value: unknown, options?: object): string;
    openAppendStream(path: string, truncate: boolean): AppendStream;
}

let sharedLogHost: NodeLogHost | undefined;

export function nodeLogHost(): NodeLogHost {
    return sharedLogHost ??= createNodeLogHost();
}

function createNodeLogHost(): NodeLogHost {
    const util = require("util") as NodeUtil;
    const fs = require("fs") as NodeFs;
    const path = require("path") as NodePath;
    return {
        format: (...data: unknown[]) => util.format(...data),
        inspect: (value: unknown, options?: object) => util.inspect(value, options),
        openAppendStream(filePath: string, truncate: boolean): AppendStream {
            fs.mkdirSync(path.dirname(filePath), {recursive: true});
            return fs.createWriteStream(filePath, {flags: truncate ? "w" : "a"});
        },
    };
}
