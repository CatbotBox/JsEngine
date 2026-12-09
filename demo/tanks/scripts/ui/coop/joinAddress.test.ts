import {describe, expect, test} from "@jsengine/engine/testing";
import {joinTargetOf} from "./joinAddress";

const DEFAULT_PORT = 7790;

function urlOf(text: string): string | undefined {
    return joinTargetOf(text, DEFAULT_PORT).target?.url;
}

function addressOf(text: string): string | undefined {
    return joinTargetOf(text, DEFAULT_PORT).target?.address;
}

function problemOf(text: string): string {
    return joinTargetOf(text, DEFAULT_PORT).problem;
}

describe("joinTargetOf", () => {
    test("adds ws:// and the default port to a bare host or IP, keeping a typed port", () => {
        expect([urlOf("192.168.1.20"), addressOf("192.168.1.20")]).toEqual(["ws://192.168.1.20:7790", "192.168.1.20:7790"]);
        expect([urlOf("192.168.1.20:9000"), addressOf("192.168.1.20:9000")]).toEqual(["ws://192.168.1.20:9000", "192.168.1.20:9000"]);
        expect([urlOf("  gamebox  "), addressOf("gamebox")]).toEqual(["ws://gamebox:7790", "gamebox:7790"]);
        expect(urlOf("localhost:80")).toBe("ws://localhost:80");
        expect(joinTargetOf("host:9000", DEFAULT_PORT).target?.port).toBe(9000);
    });

    test("accepts pasted ws:// and wss:// URLs, adding the default port when they name none", () => {
        expect([urlOf("ws://gamebox:9000"), addressOf("ws://gamebox:9000")]).toEqual(["ws://gamebox:9000", "gamebox:9000"]);
        expect([urlOf("WSS://example.com"), addressOf("wss://example.com")]).toEqual(["wss://example.com:7790", "wss://example.com:7790"]);
        expect([urlOf("ws://gamebox/tanks"), addressOf("ws://gamebox/tanks")]).toEqual(["ws://gamebox:7790/tanks", "ws://gamebox:7790/tanks"]);
    });

    test("brackets IPv6 addresses", () => {
        expect([urlOf("::1"), addressOf("::1")]).toEqual(["ws://[::1]:7790", "[::1]:7790"]);
        expect(urlOf("[fe80::1]:9000")).toBe("ws://[fe80::1]:9000");
        expect(urlOf("[::1]")).toBe("ws://[::1]:7790");
    });

    test("explains what is wrong with an address it cannot join", () => {
        expect(problemOf("   ")).toBe("type the host's address, like 192.168.1.20 or 192.168.1.20:7790");
        expect(problemOf("my host")).toBe("an address has no spaces");
        expect(problemOf(":7790")).toBe("the address needs a host name or IP address before the port");
        expect(problemOf("gamebox:abc")).toBe(`the port must be a number from 1 to 65535, not "abc"`);
        expect(problemOf("gamebox:0")).toBe(`the port must be a number from 1 to 65535, not "0"`);
        expect(problemOf("gamebox:70000")).toBe(`the port must be a number from 1 to 65535, not "70000"`);
        expect(problemOf("[::1")).toBe("write an IPv6 address as [address] or [address]:port");
        expect(problemOf("[::1]x")).toBe("write an IPv6 address as [address] or [address]:port");
        expect(problemOf("192.168.1.300")).toBe(`"192.168.1.300" is not a host name or IP address`);
        expect(problemOf("http://gamebox:7790").startsWith("cannot join \"http://gamebox:7790\": a game server URL starts with ws:// or wss://")).toBe(true);
    });

    test("a valid address has no problem", () => {
        expect(problemOf("192.168.1.20")).toBe("");
    });
});
