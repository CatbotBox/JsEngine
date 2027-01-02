import type {ItemContainer, ItemRefusal, Items, NeededItem} from "@jsengine/engine/items";

const DONE = undefined;
const ONE = 1;
const ALL_THERE = undefined;

export interface Recipe {
    readonly makes: string;
    readonly count: number;
    readonly needs: readonly NeededItem[];
    readonly work: number;
}

export interface WorkDone {
    readonly done: number;
    readonly isFinished: boolean;
}

export function missingFor({needs}: Pick<Recipe, "needs">, bag: ItemContainer): NeededItem | undefined {
    return needs.find(({kind, count = ONE}) => bag.countOf(kind) < count) ?? ALL_THERE;
}

export function craft(items: Items, bag: ItemContainer, {makes, count, needs}: Recipe): ItemRefusal | undefined {
    return items.together(() => {
        for (const need of needs) {
            const refusal = items.useUp(bag, need);
            if (refusal !== DONE) return refusal;
        }
        return items.make(bag, {kind: makes, count});
    });
}

export function afterBlow(done: number, blow: number, {work}: Pick<Recipe, "work">): WorkDone {
    const next = done + blow, isFinished = next >= work;
    return {done: isFinished ? next - work : next, isFinished};
}

export function repairWith(items: Items, container: ItemContainer, place: number, bag: ItemContainer, needs: readonly NeededItem[]): ItemRefusal | undefined {
    return items.together(() => {
        for (const need of needs) {
            const refusal = items.useUp(bag, need);
            if (refusal !== DONE) return refusal;
        }
        return items.repair(container, place);
    });
}
