import {createSystems, World} from "../../core";
import type {Entity} from "../../core";
import {HostCommands} from "../../hostCommands/hostCommands";
import {HOST_WINDOW_SYSTEMS} from "../../hostWindow/hostWindowSystems";
import {Input} from "../../input/input";
import {describe, expect, test} from "../../testing/harness";
import {MemoryHostCommandPlayer} from "../../testing/memoryHostCommandPlayer";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {QuitOffer} from "./quitOffer";
import {QUIT_OFFER_SYSTEMS} from "./quitOfferSystem";

const DESKTOP_WINDOW = false;
const BROWSER_PAGE = true;
const WITH_QUIT = [true, false];
const WITHOUT_QUIT = [false, true];

function shownAfterStep(world: World, offers: readonly Entity[]): boolean[] {
    world.step();
    return offers.map(offer => world.entityManager.isEnabled(offer));
}

describe("QuitOfferSystem", () => {
    test("a host that plays commands offers quitting only once it reports a window that isn't a browser's page", () => {
        for (const [fullscreenNeedsPlayerAction, shown] of [[DESKTOP_WINDOW, WITH_QUIT], [BROWSER_PAGE, WITHOUT_QUIT]] as const) {
            const world = new World({platform: new MemoryPlatform()}), {entityManager, resources} = world;
            resources.getOrCreate(HostCommands).player = new MemoryHostCommandPlayer();
            createSystems(world, [...HOST_WINDOW_SYSTEMS, ...QUIT_OFFER_SYSTEMS]);
            const offers = [entityManager.createEntity("quit", [new QuitOffer()]), entityManager.createEntity("hintWithoutQuit", [Object.assign(new QuitOffer(), {shownWhereOffered: false})])];
            expect(shownAfterStep(world, offers)).toEqual(WITHOUT_QUIT);
            resources.getOrCreate(Input).enqueue({type: "windowState", fullscreen: false, fullscreenSwitchable: false, fullscreenNeedsPlayerAction});
            expect(shownAfterStep(world, offers)).toEqual(shown);
        }
    });
});
