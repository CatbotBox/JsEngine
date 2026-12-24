import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {World} from "../../engine/core/world";
import {LaunchKey} from "../../engine/project/launchKey";
import {installLaunchParameters} from "./pageLaunchParameters";
import {takeLaunchKey} from "./pageLaunchKey";
import type {LaunchKeyDocument, LaunchKeyElement} from "./pageLaunchKey";

const KEY = "a-key";
const NO_QUERY = "";

class PageWithKey implements LaunchKeyDocument, LaunchKeyElement {
    private present = true;

    public querySelector(selector: string): LaunchKeyElement | null {
        return this.present && selector === `meta[name="jsengine-launch-key"]` ? this : null;
    }

    public getAttribute(name: string): string | null {
        return name === "content" ? KEY : null;
    }

    public remove(): void {
        this.present = false;
    }
}

describe("the key a server puts into the page it opens", () => {
    test("is taken out of the page when it is read, so it is there once", () => {
        const page = new PageWithKey();
        expect([takeLaunchKey(page), takeLaunchKey(page)]).toEqual([KEY, undefined]);
    });

    test("reaches the page's own world as a resource, and a world without one has none", () => {
        const withKey = new World({platform: new MemoryPlatform()}), without = new World({platform: new MemoryPlatform()});
        installLaunchParameters(withKey, {query: NO_QUERY, launchKeyOrNone: KEY});
        installLaunchParameters(without, {query: NO_QUERY});
        expect([withKey.resources.tryGet(LaunchKey)?.valueOrNone, without.resources.tryGet(LaunchKey)]).toEqual([KEY, undefined]);
    });
});
