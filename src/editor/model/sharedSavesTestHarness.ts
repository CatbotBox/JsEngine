import {MemorySaveDataStore} from "../../engine/saveData/memorySaveDataStore";
import {SaveData} from "../../engine/saveData/saveData";
import type {SaveDataStore, SaveDataTexts} from "../../engine/saveData/saveDataStore";

class ProgramSaves implements SaveDataStore {
    public readonly location = "shared memory";
    public ended = false;
    public writes = 0;

    public constructor(private readonly texts: MemorySaveDataStore, private readonly holders: Map<string, ProgramSaves>) {
    }

    public readAll(): Promise<SaveDataTexts> {
        return this.texts.readAll();
    }

    public write(key: string, text: string): Promise<void> {
        this.writes++;
        return this.texts.write(key, text);
    }

    public remove(key: string): Promise<void> {
        this.holders.delete(key);
        return this.texts.remove(key);
    }

    public async hold(key: string): Promise<boolean> {
        const holder = this.holders.get(key);
        if (holder !== undefined && holder !== this && !holder.ended) return false;
        this.holders.set(key, this);
        return true;
    }
}

export interface OpenedSaves {
    readonly program: ProgramSaves;
    readonly saveData: SaveData;
}

export class SharedSaves {
    public readonly texts = new MemorySaveDataStore();
    private readonly holders = new Map<string, ProgramSaves>();

    public async opened(): Promise<OpenedSaves> {
        const program = new ProgramSaves(this.texts, this.holders);
        return {program, saveData: await SaveData.open(program)};
    }
}
