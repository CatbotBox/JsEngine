export type SaveDataTexts = ReadonlyMap<string, string>;

export interface SaveDataStore {
    readonly location: string;

    readAll(): Promise<SaveDataTexts>;

    write(key: string, text: string): Promise<void>;

    remove(key: string): Promise<void>;

    hold(key: string): Promise<boolean>;
}
