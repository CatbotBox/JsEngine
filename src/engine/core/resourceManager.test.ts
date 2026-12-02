import {beforeEach, describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "./world";
import {Resource} from "./resource";
import type {ResourceListener} from "./resourceManager";

class Greeting extends Resource {
    constructor(public readonly text: string) {
        super();
    }
}

class Farewell extends Resource {
}

class PresenceRecorder implements ResourceListener {
    public readonly changes: boolean[] = [];

    public onPresenceChanged(present: boolean): void {
        this.changes.push(present);
    }
}

let world: World;

beforeEach(() => {
    world = new World({platform: new MemoryPlatform()});
});

describe("ResourceManager", () => {
    test("insert stores a constructed resource under its class and replaces an earlier one", () => {
        expect(world.resources.tryGet(Greeting)).toBeUndefined();
        const hello = world.resources.insert(new Greeting("hello"));
        expect(world.resources.get(Greeting)).toBe(hello);
        expect(world.resources.getOrCreate(Greeting).text).toBe("hello");
        const bye = new Greeting("bye");
        world.resources.insert(bye);
        expect(world.resources.get(Greeting)).toBe(bye);
    });

    test("remove drops a resource, and removing an absent type does nothing", () => {
        const resources = world.resources;
        resources.remove(Greeting);
        resources.insert(new Greeting("hello"));
        resources.remove(Greeting);
        expect(resources.tryGet(Greeting)).toBeUndefined();
        expect(() => resources.get(Greeting)).toThrow(/Greeting/);
    });

    test("listeners hear only their own type's inserts and removes, not replacements", () => {
        const resources = world.resources;
        const greetings = new PresenceRecorder();
        const others = new PresenceRecorder();
        resources.addListener(Greeting, greetings);
        resources.addListener(Farewell, others);

        resources.insert(new Greeting("hello"));
        resources.insert(new Greeting("again"));
        resources.remove(Greeting);
        resources.remove(Greeting);
        resources.getOrCreate(Farewell);
        resources.getOrCreate(Farewell);
        resources.insert(new Farewell());

        expect(greetings.changes).toEqual([true, false]);
        expect(others.changes).toEqual([true]);
    });

    test("a type nobody watches holds no listener list, and removing the last listener drops it", () => {
        const resources = world.resources;
        const recorder = new PresenceRecorder();
        expect(resources.listenerCount(Greeting)).toBe(0);
        resources.addListener(Greeting, recorder);
        resources.addListener(Greeting, recorder);
        expect(resources.listenerCount(Greeting)).toBe(2);
        resources.removeListener(Greeting, recorder);
        expect(resources.listenerCount(Greeting)).toBe(0);
        resources.insert(new Greeting("unheard"));
        expect(recorder.changes).toEqual([]);
    });
});
