import type {FileSource, FileStat} from "../../engine/platform";

const SCRIPT_EXTENSION = /\.js$/;
const SERVER_ONLY_SUFFIX = "-server-files";
const PATH_SEPARATOR = "/";
const WINDOWS_SEPARATORS = /\\/g;

export function serverOnlyFolderOf(script: string): string {
    return script.replace(SCRIPT_EXTENSION, "") + SERVER_ONLY_SUFFIX;
}

function withSlashes(path: string): string {
    return path.replace(WINDOWS_SEPARATORS, PATH_SEPARATOR);
}

export class ServerOnlyFiles implements FileSource {
    private readonly _projectStart: string;

    public constructor(private readonly _files: FileSource, projectFolder: string, private readonly _serverOnlyFolder: string) {
        this._projectStart = withSlashes(projectFolder) + PATH_SEPARATOR;
    }

    public exists(path: string): boolean {
        return this._files.exists(this.placeOf(path));
    }

    public readBytes(path: string): Uint8Array {
        return this._files.readBytes(this.placeOf(path));
    }

    public readText(path: string): string {
        return this._files.readText(this.placeOf(path));
    }

    public stat(path: string): FileStat {
        if (this._files.stat === undefined) throw new Error(`the time of ${path} is unknown here`);
        return this._files.stat(this.placeOf(path));
    }

    private placeOf(path: string): string {
        const slashed = withSlashes(path);
        if (!slashed.startsWith(this._projectStart)) return path;
        const serverOnly = this._serverOnlyFolder + PATH_SEPARATOR + slashed.slice(this._projectStart.length);
        return this._files.exists(serverOnly) ? serverOnly : path;
    }
}
