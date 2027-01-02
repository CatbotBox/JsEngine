import {SAVED_COUNT, SAVED_TEXT, savedList, savedOr, savedRecord} from "../saveData/savedShapes";
import {savedCollection} from "../savedWorlds/savedCollection";
import type {SavedWorld} from "../savedWorlds/savedWorld";

export interface KeptStack {
    readonly place: number;
    readonly kind: string;
    readonly tier: number;
    readonly quality: number;
    readonly count: number;
    readonly usesLeft: number;
    readonly id: string;
    readonly maker: string;
}

export interface KeptCounts {
    readonly made: number;
    readonly used: number;
}

export interface ItemStore {
    keys(): readonly string[];
    get(key: string): readonly KeptStack[] | undefined;
    set(key: string, stacks: readonly KeptStack[]): void;
    remove(key: string): void;
    counts(): readonly (readonly [good: string, counts: KeptCounts])[];
    setCounts(good: string, counts: KeptCounts): void;
}

const NONE = 0;
const NO_TEXT = "";
const COUNT_OR_NONE = savedOr(SAVED_COUNT, () => NONE);
const TEXT_OR_NONE = savedOr(SAVED_TEXT, () => NO_TEXT);
const STACKS = savedList(savedRecord({place: SAVED_COUNT, kind: SAVED_TEXT, tier: SAVED_COUNT, quality: COUNT_OR_NONE, count: SAVED_COUNT, usesLeft: COUNT_OR_NONE, id: TEXT_OR_NONE, maker: TEXT_OR_NONE}));

export const ITEM_CONTAINERS = savedCollection("itemContainers", STACKS);
export const ITEM_COUNTS = savedCollection("itemCounts", savedRecord({made: SAVED_COUNT, used: SAVED_COUNT}));
export const ITEM_COLLECTIONS = [ITEM_CONTAINERS, ITEM_COUNTS] as const;

export class SavedItemStore implements ItemStore {
    public constructor(private readonly saved: SavedWorld) {
    }

    public keys(): readonly string[] {
        return this.saved.keys(ITEM_CONTAINERS);
    }

    public get(key: string): readonly KeptStack[] | undefined {
        return this.saved.get(ITEM_CONTAINERS, key);
    }

    public set(key: string, stacks: readonly KeptStack[]): void {
        this.saved.set(ITEM_CONTAINERS, key, [...stacks]);
    }

    public remove(key: string): void {
        this.saved.remove(ITEM_CONTAINERS, key);
    }

    public counts(): readonly (readonly [string, KeptCounts])[] {
        return this.saved.entries(ITEM_COUNTS);
    }

    public setCounts(good: string, counts: KeptCounts): void {
        this.saved.set(ITEM_COUNTS, good, counts);
    }
}

export class MemoryItemStore implements ItemStore {
    private readonly stacksByKey = new Map<string, readonly KeptStack[]>();
    private readonly countsByGood = new Map<string, KeptCounts>();

    public keys(): readonly string[] {
        return [...this.stacksByKey.keys()];
    }

    public get(key: string): readonly KeptStack[] | undefined {
        return this.stacksByKey.get(key);
    }

    public set(key: string, stacks: readonly KeptStack[]): void {
        this.stacksByKey.set(key, stacks);
    }

    public remove(key: string): void {
        this.stacksByKey.delete(key);
    }

    public counts(): readonly (readonly [string, KeptCounts])[] {
        return [...this.countsByGood];
    }

    public setCounts(good: string, counts: KeptCounts): void {
        this.countsByGood.set(good, counts);
    }
}
