const HEAP_ROOT = 0;
const HEAP_CHILD_FACTOR = 2;
const HEAP_LEFT_CHILD_OFFSET = 1;
const HEAP_RIGHT_CHILD_OFFSET = 2;

export type HeapOrdering<T> = (a: T, b: T) => boolean;

export class BinaryHeap<T> {
    private readonly items: T[] = [];

    public constructor(private readonly comesOutBefore: HeapOrdering<T>) {
    }

    public get count(): number {
        return this.items.length;
    }

    public get isEmpty(): boolean {
        return this.items.length === 0;
    }

    public peek(): T {
        if (this.isEmpty) throw new Error("cannot peek an empty binary heap");
        return this.items[HEAP_ROOT];
    }

    public push(item: T): void {
        const items = this.items;
        items.push(item);
        let index = items.length - 1;
        while (index > HEAP_ROOT) {
            const parent = Math.floor((index - HEAP_LEFT_CHILD_OFFSET) / HEAP_CHILD_FACTOR);
            if (!this.comesOutBefore(items[index], items[parent])) break;
            [items[index], items[parent]] = [items[parent], items[index]];
            index = parent;
        }
    }

    public pop(): T {
        if (this.isEmpty) throw new Error("cannot pop an empty binary heap");
        const items = this.items;
        const first = items[HEAP_ROOT];
        const last = items.pop()!;
        if (items.length === 0) return first;
        items[HEAP_ROOT] = last;
        let index = HEAP_ROOT;
        for (;;) {
            const left = index * HEAP_CHILD_FACTOR + HEAP_LEFT_CHILD_OFFSET;
            const right = index * HEAP_CHILD_FACTOR + HEAP_RIGHT_CHILD_OFFSET;
            let earliest = index;
            if (left < items.length && this.comesOutBefore(items[left], items[earliest])) earliest = left;
            if (right < items.length && this.comesOutBefore(items[right], items[earliest])) earliest = right;
            if (earliest === index) return first;
            [items[index], items[earliest]] = [items[earliest], items[index]];
            index = earliest;
        }
    }

    public clear(): void {
        this.items.length = 0;
    }
}
