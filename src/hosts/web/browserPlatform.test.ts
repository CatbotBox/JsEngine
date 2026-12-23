import {describe, expect, test} from "../../engine/testing/harness";
import {browserPlatform} from "./browserPlatform";
import {MemoryFileSource} from "../../engine/testing/memoryPlatform";

type Listeners = Map<string, Set<() => void>>;

function withPageEvents(body: (listeners: Listeners) => void): void {
    const host = globalThis as {addEventListener?: unknown, removeEventListener?: unknown};
    const saved = {add: host.addEventListener, remove: host.removeEventListener};
    const listeners: Listeners = new Map();
    host.addEventListener = (type: string, listener: () => void) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(listener);
    };
    host.removeEventListener = (type: string, listener: () => void) => listeners.get(type)?.delete(listener);
    try {
        body(listeners);
    } finally {
        host.addEventListener = saved.add;
        host.removeEventListener = saved.remove;
    }
}

function fire(listeners: Listeners, type: string): void {
    for (const listener of [...(listeners.get(type) ?? [])]) listener();
}

describe("browserPlatform", () => {
    test("onExit runs once on pagehide or beforeunload, and cancels", () => {
        const platform = browserPlatform(new MemoryFileSource());
        withPageEvents(listeners => {
            let exits = 0;
            platform.onExit(() => exits++);
            fire(listeners, "pagehide");
            fire(listeners, "beforeunload");
            expect(exits).toBe(1);

            const cancel = platform.onExit(() => exits++);
            cancel();
            fire(listeners, "beforeunload");
            expect(exits).toBe(1);
            expect(listeners.get("pagehide")!.size + listeners.get("beforeunload")!.size).toBe(0);
        });
    });

    test("quit closes the page", () => {
        const host = globalThis as {close?: unknown};
        const saved = host.close;
        let closes = 0;
        host.close = () => closes++;
        try {
            browserPlatform(new MemoryFileSource()).quit();
        } finally {
            host.close = saved;
        }
        expect(closes).toBe(1);
    });
});
