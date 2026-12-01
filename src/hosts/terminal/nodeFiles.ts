import type {FileSource} from "../../engine/platform/platform";
import type {NodeFs, NodePath} from "./nodeFsShims";

export function createNodeFiles(): FileSource {
    const fs = (): NodeFs => require("fs") as NodeFs;
    return {
        readBytes(path: string): Uint8Array {
            const buffer = fs().readFileSync(path);
            return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
        },
        readText(path: string): string {
            return fs().readFileSync(path, "utf8");
        },
        exists(path: string): boolean {
            return fs().existsSync(path);
        },
        stat(path: string) {
            const stats = fs().statSync(path);
            return {size: stats.size, mtimeMs: stats.mtimeMs};
        },
        write(path: string, bytes: Uint8Array): void {
            fs().mkdirSync((require("path") as NodePath).dirname(path), {recursive: true});
            fs().writeFileSync(path, bytes);
        },
    };
}
