import {describe, expect, test} from "../../../engine/testing/harness";
import {isFromOwnPage} from "./pageOrigin";

function accepts(origin: string | undefined, host: string | undefined, forwardedHost?: string, publicAddresses?: readonly string[]): boolean {
    const headers = new Headers();
    for (const [name, value] of [["Origin", origin], ["Host", host], ["X-Forwarded-Host", forwardedHost]] as const) if (value !== undefined) headers.set(name, value);
    return isFromOwnPage(headers, publicAddresses);
}

describe("a request of the site's own page", () => {
    test("names the host and port it was opened with, over any scheme", () => {
        for (const [origin, host] of [
            ["http://localhost:8080", "localhost:8080"], ["https://games.example", "games.example"], ["https://games.example:8443", "games.example:8443"], ["http://192.168.1.20:8080", "192.168.1.20:8080"],
            ["http://[::1]:8080", "[::1]:8080"], ["https://games.example", "GAMES.example"], ["https://games.example", "games.example:443"], ["http://games.example", "games.example:80"],
        ]) expect([origin, host, accepts(origin, host)]).toEqual([origin, host, true]);
    });

    test("may come through a tunnel that sends the public host along", () => {
        expect(accepts("https://games.example", "localhost:8080", "games.example")).toBe(true);
        expect(accepts("https://games.example", "localhost:8080", "games.example, inner.example:9000")).toBe(true);
        expect(accepts("https://games.example", "games.example", "inner.example")).toBe(true);
        expect(accepts("https://games.example", "localhost:8080")).toBe(false);
        expect(accepts("https://elsewhere.example", "localhost:8080", "games.example")).toBe(false);
    });

    test("may come from the configured address, which ends the trust in what a tunnel sends along", () => {
        const configured = ["https://games.example"];
        expect(accepts("https://games.example", "127.0.0.1:8093", undefined, configured)).toBe(true);
        expect(accepts("http://127.0.0.1:8093", "127.0.0.1:8093", undefined, configured)).toBe(true);
        expect(accepts("http://games.example", "127.0.0.1:8093", undefined, configured)).toBe(false);
        expect(accepts("https://elsewhere.example", "127.0.0.1:8093", "elsewhere.example", configured)).toBe(false);
    });

    test("is not one without an Origin or without a usable one", () => {
        for (const origin of [undefined, "", "null", "games.example", "//games.example", "https://", "file://games.example", "chrome-extension://games.example", "https://games.example/", "https://games.example/page", "https://user@games.example", "https://games.example, https://games.example"]) {
            expect([origin, accepts(origin, "games.example")]).toEqual([origin, false]);
        }
    });

    test("is not one of another host, port or lookalike", () => {
        for (const origin of ["https://elsewhere.example", "https://games.example.evil.example", "https://evilgames.example", "https://games.example:8443", "http://localhost:8080", "https://xn--gmes-0wa.example"]) expect([origin, accepts(origin, "games.example")]).toEqual([origin, false]);
        expect(accepts("http://games.example", "games.example:443")).toBe(false);
    });

    test("is not one when the host is missing or odd", () => {
        for (const host of [undefined, "", " ", "elsewhere.example/games.example", "x@games.example", "games.example/", "games.example?", "games.example#", "games.example\\", "games.example:99999", "games.example, elsewhere.example"]) {
            expect([host, accepts("https://games.example", host)]).toEqual([host, false]);
        }
    });
});
