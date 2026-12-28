import {describe, expect, test} from "../../engine/testing/harness";
import {PAGE_AUTOSTARTS, startsByItself} from "../../engine/project/pageAutostart";
import {startPageOnEveryLoad, pageStartedByItsWindow} from "./windowStartedPage";

function searchOf(page: string): string {
    return new URL(page, "https://example.test/").search;
}

describe("a page its desktop window starts", () => {
    test("waits for the window, even one that starts by itself in a browser, and keeps its own query", () => {
        for (const page of ["app/", "app/?backend=gpu&project=demo%2F2d"]) {
            expect(startsByItself(searchOf(page), PAGE_AUTOSTARTS)).toBe(true);
            expect(startsByItself(searchOf(pageStartedByItsWindow(page)), PAGE_AUTOSTARTS)).toBe(false);
        }
        expect(pageStartedByItsWindow("app/?backend=gpu").startsWith("app/?backend=gpu&")).toBe(true);
    });

    test("is started after every load, so a reload does not leave it waiting", async () => {
        const loads: (() => void)[] = [], starting: (() => void)[] = [];
        let firstStarted = false;
        const first = startPageOnEveryLoad({on: (_event, listener) => loads.push(listener)}, () => new Promise(started => starting.push(started))).then(() => {
            firstStarted = true;
        });
        for (const load of loads) load();
        await Promise.resolve();
        expect([starting.length, firstStarted]).toEqual([1, false]);
        starting[0]();
        await first;
        for (const load of loads) load();
        expect([starting.length, firstStarted]).toEqual([2, true]);
    });

    test("still starts by itself when its address asks for it", () => {
        expect(startsByItself(searchOf(pageStartedByItsWindow("app/?autostart=1")), PAGE_AUTOSTARTS)).toBe(true);
    });
});
