import {joinPath} from "../platform/paths";
import {isSaveDataKey} from "./saveDataKeys";
import type {SaveDataStore, SaveDataTexts} from "./saveDataStore";

export interface SaveDataFileSystem {
    existsSync(path: string): boolean;
    mkdirSync(path: string, options: {recursive: true}): unknown;
    readdirSync(path: string): string[];
    readFileSync(path: string, encoding: "utf8"): string;
    writeFileSync(path: string, text: string, encoding: "utf8"): void;
    renameSync(oldPath: string, newPath: string): void;
    rmSync(path: string, options: {force: true}): void;
}

export const SAVE_DATA_FILE_EXTENSION = ".json";

const PENDING_FILE_EXTENSION = ".pending";
const TEXT_ENCODING = "utf8";
const CREATE_PARENTS = {recursive: true} as const;
const IGNORE_MISSING = {force: true} as const;

export class FileSaveDataStore implements SaveDataStore {
    public constructor(private readonly _files: SaveDataFileSystem, public readonly location: string) {
    }

    public async readAll(): Promise<SaveDataTexts> {
        const texts = new Map<string, string>();
        if (!this._files.existsSync(this.location)) return texts;
        for (const name of this._files.readdirSync(this.location)) {
            if (!name.endsWith(SAVE_DATA_FILE_EXTENSION)) continue;
            const key = name.slice(0, -SAVE_DATA_FILE_EXTENSION.length);
            if (isSaveDataKey(key)) texts.set(key, this._files.readFileSync(joinPath(this.location, name), TEXT_ENCODING));
        }
        return texts;
    }

    public async write(key: string, text: string): Promise<void> {
        this._files.mkdirSync(this.location, CREATE_PARENTS);
        const path = this.pathOf(key), pending = path + PENDING_FILE_EXTENSION;
        this._files.writeFileSync(pending, text, TEXT_ENCODING);
        this._files.renameSync(pending, path);
    }

    public async remove(key: string): Promise<void> {
        this._files.rmSync(this.pathOf(key), IGNORE_MISSING);
    }

    private pathOf(key: string): string {
        if (!isSaveDataKey(key)) throw new Error(`"${key}" is not a save data key`);
        return joinPath(this.location, key + SAVE_DATA_FILE_EXTENSION);
    }
}
