import {describe, expect, test} from "../../engine/testing/harness";
import {PAGE_AUTOSTARTS, startsByItself} from "../../engine/project/pageAutostart";
import {pageStartedByItsWindow} from "./windowStartedPage";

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

    test("still starts by itself when its address asks for it", () => {
        expect(startsByItself(searchOf(pageStartedByItsWindow("app/?autostart=1")), PAGE_AUTOSTARTS)).toBe(true);
    });
});
