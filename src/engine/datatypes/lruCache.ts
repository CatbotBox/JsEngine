export type LruEvicted<K, V> = (key: K, value: V) => void;

export class LruCache<K, V> {
    private readonly entries = new Map<K, V>();

    public constructor(public readonly limit: number, private readonly onEvictOrUndefined?: LruEvicted<K, V>) {
    }

    public get size(): number {
        return this.entries.size;
    }

    public has(key: K): boolean {
        return this.entries.has(key);
    }

    public peek(key: K): V | undefined {
        return this.entries.get(key);
    }

    public get(key: K): V | undefined {
        if (!this.entries.has(key)) return undefined;
        const value = this.entries.get(key)!;
        this.entries.delete(key);
        this.entries.set(key, value);
        return value;
    }

    public set(key: K, value: V): void {
        this.entries.delete(key);
        this.entries.set(key, value);
        this.evictPastLimit();
    }

    public delete(key: K): boolean {
        return this.entries.delete(key);
    }

    public clear(): void {
        this.entries.clear();
    }

    private evictPastLimit(): void {
        while (this.entries.size > this.limit) {
            const [oldestKey, oldestValue] = this.entries.entries().next().value!;
            this.entries.delete(oldestKey);
            this.onEvictOrUndefined?.(oldestKey, oldestValue);
        }
    }
}
