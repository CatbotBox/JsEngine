import {createHash} from "crypto";
import type * as FileSystem from "fs";
import {dirname, join} from "path";

const CLIENT_NAME = "game-sound-tools/1.0";
const MAKING_PARENTS = {recursive: true};

export interface SourceRecording {
    readonly file: string;
    readonly sha256: string;
    readonly url: string;
}

type FileStore = Pick<typeof FileSystem, "existsSync" | "mkdirSync" | "readFileSync" | "writeFileSync">;
type Download = (url: string) => Promise<Uint8Array>;

function matches(bytes: Uint8Array, {sha256}: SourceRecording): boolean {
    return createHash("sha256").update(bytes).digest("hex") === sha256;
}

export async function downloadedBytes(url: string): Promise<Uint8Array> {
    const response = await fetch(url, {headers: {"User-Agent": CLIENT_NAME}});
    if (!response.ok) throw new Error(`${url} answered ${response.status}`);
    return new Uint8Array(await response.arrayBuffer());
}

export async function fetchRecordings(fs: FileStore, folder: string, recordings: readonly SourceRecording[], download: Download): Promise<readonly string[]> {
    const fetched: string[] = [];
    for (const recording of recordings) {
        const path = join(folder, recording.file);
        if (fs.existsSync(path) && matches(fs.readFileSync(path), recording)) continue;
        const bytes = await download(recording.url);
        if (!matches(bytes, recording)) throw new Error(`${recording.url} is not the recording the sounds were made from`);
        fs.mkdirSync(dirname(path), MAKING_PARENTS);
        fs.writeFileSync(path, bytes);
        fetched.push(recording.file);
    }
    return fetched;
}
