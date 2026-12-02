import {describe, expect, test} from "../testing/harness";
import {LruCache} from "./lruCache";

const LIMIT = 3;

function evictionRecorder(): {readonly evicted: string[], readonly cache: LruCache<string, number>} {
    const evicted: string[] = [];
    const cache = new LruCache<string, number>(LIMIT, (key, value) => evicted.push(`${key}=${value}`));
    return {evicted, cache};
}

function filled(cache: LruCache<string, number>): void {
    cache.set("a", 1);
    cache.set("b", 2);
    cache.set("c", 3);
}

describe("LruCache", () => {
    test("evicts the least recently used entry past the limit", () => {
        const {evicted, cache} = evictionRecorder();
        filled(cache);
        cache.set("d", 4);
        cache.set("e", 5);

        expect(cache.limit).toBe(LIMIT);
        expect(cache.size).toBe(LIMIT);
        expect(evicted).toEqual(["a=1", "b=2"]);
        expect(cache.has("a")).toBe(false);
        expect(cache.has("e")).toBe(true);
    });

    test("get bumps recency so the entry survives the next eviction", () => {
        const {evicted, cache} = evictionRecorder();
        filled(cache);

        expect(cache.get("a")).toBe(1);
        cache.set("d", 4);

        expect(evicted).toEqual(["b=2"]);
        expect(cache.has("a")).toBe(true);
    });

    test("peek reads without bumping recency", () => {
        const {evicted, cache} = evictionRecorder();
        filled(cache);

        expect(cache.peek("a")).toBe(1);
        cache.set("d", 4);

        expect(evicted).toEqual(["a=1"]);
        expect(cache.peek("a")).toBeUndefined();
    });

    test("set on an existing key replaces the value and bumps it without evicting", () => {
        const {evicted, cache} = evictionRecorder();
        filled(cache);
        cache.set("a", 10);

        expect(cache.size).toBe(LIMIT);
        expect(evicted).toEqual([]);
        expect(cache.peek("a")).toBe(10);

        cache.set("d", 4);
        expect(evicted).toEqual(["b=2"]);
    });

    test("delete removes an entry without reporting an eviction", () => {
        const {evicted, cache} = evictionRecorder();
        filled(cache);

        expect(cache.delete("b")).toBe(true);
        expect(cache.delete("b")).toBe(false);
        cache.set("d", 4);

        expect(cache.size).toBe(LIMIT);
        expect(evicted).toEqual([]);
        expect(cache.get("b")).toBeUndefined();
    });

    test("clear empties the cache", () => {
        const {evicted, cache} = evictionRecorder();
        filled(cache);
        cache.clear();

        expect(cache.size).toBe(0);
        expect(cache.has("a")).toBe(false);
        expect(evicted).toEqual([]);
    });
});
