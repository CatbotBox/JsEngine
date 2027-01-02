import {NO_ITEM_ID} from "./itemStack";
import type {ReadonlyItemStack} from "./itemStack";

type CountedStack = Pick<ReadonlyItemStack, "kind" | "tier" | "count" | "id">;

const NONE = 0;
const ONE = 1;
const TIER_MARK = "@";

export function goodOf({kind, tier}: Pick<ReadonlyItemStack, "kind" | "tier">): string {
    return kind + TIER_MARK + tier;
}

function changedBy(counts: Map<string, number>, key: string, change: number): void {
    const sum = (counts.get(key) ?? NONE) + change;
    if (sum === NONE) counts.delete(key);
    else counts.set(key, sum);
}

export class ItemTally {
    private readonly countByGood = new Map<string, number>();
    private readonly countById = new Map<string, number>();
    private readonly twice = new Set<string>();

    public get goods(): Iterable<string> {
        return this.countByGood.keys();
    }

    public of(good: string): number {
        return this.countByGood.get(good) ?? NONE;
    }

    public get idsFoundTwice(): readonly string[] {
        return [...this.twice];
    }

    public addAll(stacks: readonly CountedStack[], sign: number): void {
        for (const stack of stacks) {
            if (stack.count === NONE) continue;
            changedBy(this.countByGood, goodOf(stack), stack.count * sign);
            if (stack.id === NO_ITEM_ID) continue;
            changedBy(this.countById, stack.id, sign);
            if ((this.countById.get(stack.id) ?? NONE) > ONE) this.twice.add(stack.id);
            else this.twice.delete(stack.id);
        }
    }

    public idsAlsoIn(other: ItemTally): readonly string[] {
        return [...this.countById.keys()].filter(id => other.countById.has(id));
    }
}
