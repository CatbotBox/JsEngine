import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {World} from "../../engine/core/world";
import {DevicePixelRatio, ONE_DEVICE_PIXEL_PER_CSS_PIXEL} from "../../engine/rendering/devicePixelRatio";
import {installDevicePixelRatio} from "./pageDevicePixelRatio";
import {FakeScope, INIT, nextTask, openConnection, PIXEL_INIT, PIXEL_SURFACE} from "./worldWorkerTestFixtures";

const STARTING_RATIO = 1.5;
const MOVED_RATIO = 2;
const NOT_A_RATIO = -1;
const RESIZED_WIDTH_PX = 96;

function newWorld(): World {
    return new World({platform: new MemoryPlatform()});
}

describe("installDevicePixelRatio", () => {
    test("follows the device pixel ratio a pixel page sends with its surface, at start and on every resize", async () => {
        const scope = new FakeScope();
        const page = await openConnection(scope, undefined, {...PIXEL_INIT, surface: {...PIXEL_SURFACE, devicePixelRatio: STARTING_RATIO}});
        const world = newWorld();
        installDevicePixelRatio(world, page);
        expect(world.resources.get(DevicePixelRatio).ratio).toBe(STARTING_RATIO);
        expect(page.pixelPresenter().size().devicePixelRatio).toBe(STARTING_RATIO);
        scope.send({type: "resize", surface: {...PIXEL_SURFACE, widthPx: RESIZED_WIDTH_PX, devicePixelRatio: MOVED_RATIO}});
        await nextTask();
        expect(world.resources.get(DevicePixelRatio).ratio).toBe(MOVED_RATIO);
    });

    test("a page that sends no usable ratio counts as one device pixel per CSS pixel, and a cells page installs nothing", async () => {
        const world = newWorld();
        installDevicePixelRatio(world, await openConnection(new FakeScope(), undefined, {...PIXEL_INIT, surface: {...PIXEL_SURFACE, devicePixelRatio: NOT_A_RATIO}}));
        expect(world.resources.get(DevicePixelRatio).ratio).toBe(ONE_DEVICE_PIXEL_PER_CSS_PIXEL);
        const cells = newWorld();
        installDevicePixelRatio(cells, await openConnection(new FakeScope(), undefined, INIT));
        expect(cells.resources.tryGet(DevicePixelRatio)).toBeUndefined();
    });
});
