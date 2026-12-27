import {afterEach, describe, expect, test} from "../../src/engine/testing/harness";
import {Color} from "../../src/engine/rendering";
import {WorldAction} from "../../docs/scripts/live/components";
import {stopExampleWorlds} from "./exampleRun";
import {runReader} from "./testing/readerRun";
import {WorldRun} from "./testing/worldRun";

afterEach(stopExampleWorlds);

const RUN_TIMEOUT_MS = 90_000;
const SCREEN = {columns: 110, rows: 45};
const TICKS_TO_ANSWER = 10;
const TEAL = Color.hex("#35d0a5");
const PINK = Color.hex("#ff6fa8");
const TALLER = 1.5;
const HOUSES = 5;
const STREET = 0;
const PAGES: readonly (readonly [address: string, worlds: number])[] = [
    ["ideas/scenes-and-prefabs", 3],
    ["guides/input", 1],
    ["guides/sprites-and-animation", 3],
    ["guides/3d-light-and-materials", 3],
];

async function openPage(address: string): Promise<WorldRun> {
    return new WorldRun(await runReader("pixels", {...SCREEN, query: `page=${address}`}));
}

describe("the pages with examples", () => {
    for (const [address, worlds] of PAGES) {
        test(`every value of ${address} belongs to something in its running example`, async () => {
            const run = await openPage(address);
            for (let index = 0; index < worlds; index++) await run.seeWorld(index);
            const values = [...run.reading.shown.built.keys.values()].flatMap(({role}) => role.kind === "value" ? [role.value] : []);
            expect(run.live.worlds.length).toBe(worlds);
            expect(values.length).toBeGreaterThan(0);
            expect(values.filter(({field}) => field === undefined).map(({name}) => name)).toEqual([]);
        }, RUN_TIMEOUT_MS);
    }

    test("the houses follow their prefab, and the pink one keeps its colour", async () => {
        const run = await openPage("ideas/scenes-and-prefabs");
        await run.seeWorld(STREET);
        const change = (name: string, value: number): void => {
            const [{role}] = run.keys(name);
            if (role.kind === "value") role.value.change(value);
        };
        const coloursOfHouses = (): readonly unknown[] => run.valuesOf(STREET, "RenderMesh", "color").slice(0, HOUSES);
        const before = coloursOfHouses();
        expect(before.filter(colour => colour === PINK).length).toBe(1);
        change("RenderMesh.color", TEAL);
        change("LocalScale.xyz.1", TALLER);
        await run.run(TICKS_TO_ANSWER);
        expect(coloursOfHouses()).toEqual(before.map(colour => colour === PINK ? PINK : TEAL));
        expect(run.valuesOf(STREET, "LocalScale", "y")).toEqual(new Array(HOUSES).fill(TALLER));
        await run.pressButton(STREET, WorldAction.Reset);
        await run.until("the street starts anew", () => run.world(STREET).run?.isLive === true && run.count(STREET, "Builder") === 1);
        await run.run(TICKS_TO_ANSWER);
        expect(coloursOfHouses()).toEqual(before.map(colour => colour === PINK ? PINK : TEAL));
    }, RUN_TIMEOUT_MS);
});
