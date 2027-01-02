import {describe, expect, test} from "../../engine/testing/harness";
import {clientKeyOf, forwardedForHeaders} from "./clientAddress";

const THIS_MACHINE = "127.0.0.1";
const NO_HEADERS = new Headers();
const PLAYER = "203.0.113.7";

function keyBehindProxy(forwardedFor: string, peer = THIS_MACHINE): string | undefined {
    return clientKeyOf(peer, new Headers({"X-Forwarded-For": forwardedFor}));
}

describe("the address passed on to a server behind this one", () => {
    test("gives that server the same key", () => {
        for (const address of [PLAYER, "192.168.1.20", "2001:db8:0:1::1", "::ffff:203.0.113.7"]) {
            const key = clientKeyOf(address, NO_HEADERS)!;
            expect([address, clientKeyOf(THIS_MACHINE, new Headers(forwardedForHeaders(key)))]).toEqual([address, key]);
        }
        expect(forwardedForHeaders(undefined)).toEqual({});
    });
});

describe("the key of a client", () => {
    test("is its own address when it connects from elsewhere, whatever its headers say", () => {
        expect(keyBehindProxy("198.51.100.1", PLAYER)).toBe(PLAYER);
        expect(clientKeyOf("192.168.1.20", new Headers())).toBe("192.168.1.20");
        expect(keyBehindProxy(PLAYER, "::ffff:192.168.1.20")).toBe("192.168.1.20");
        expect(keyBehindProxy(PLAYER, "126.0.0.1")).toBe("126.0.0.1");
    });

    test("is the last forwarded address when a proxy on this machine connects", () => {
        for (const peer of [THIS_MACHINE, "127.8.9.10", "::1", "0:0:0:0:0:0:0:1", "::ffff:127.0.0.1", "::ffff:7f00:1"]) expect([peer, keyBehindProxy(PLAYER, peer)]).toEqual([peer, PLAYER]);
    });

    test("ignores the entries a client wrote before the proxy's own, also over several proxies", () => {
        expect(keyBehindProxy(`1.1.1.1, 2.2.2.2,${PLAYER}`)).toBe(PLAYER);
        expect(keyBehindProxy(`${PLAYER}, 198.51.100.9`)).toBe("198.51.100.9");
        const headers = new Headers({"X-Forwarded-For": "1.1.1.1"});
        headers.append("X-Forwarded-For", PLAYER);
        expect(clientKeyOf(THIS_MACHINE, headers)).toBe(PLAYER);
    });

    test("may be written with spaces, brackets and a port", () => {
        for (const written of [`  ${PLAYER}  `, `${PLAYER}:50123`]) expect([written, keyBehindProxy(written)]).toEqual([written, PLAYER]);
        for (const written of ["[2001:db8:1:2::9]:443", "[2001:db8:1:2::9]", " 2001:db8:1:2::9 "]) expect([written, keyBehindProxy(written)]).toEqual([written, "2001:db8:1:2::/64"]);
    });

    test("is unknown when the proxy names nobody or writes no address", () => {
        expect(clientKeyOf(THIS_MACHINE, new Headers())).toBeUndefined();
        expect(clientKeyOf(undefined, new Headers({"X-Forwarded-For": PLAYER}))).toBeUndefined();
        for (const junk of ["", "unknown", "_hidden", `${PLAYER},`, `${PLAYER}, unknown`, "1.2.3", "1.2.3.4.5", "256.1.1.1", `${PLAYER}:port`, "[::1", "::1]:80", "2001:db8::1::2", "a".repeat(5000)]) {
            expect([junk, keyBehindProxy(junk)]).toEqual([junk, undefined]);
        }
    });

    test("is unknown when a second proxy on this machine stands before the first", () => {
        for (const written of [`${PLAYER}, 127.0.0.1`, "::1", "::ffff:127.0.0.1"]) expect([written, keyBehindProxy(written)]).toEqual([written, undefined]);
    });

    test("is the /64 network of an IPv6 address, however it is written", () => {
        const network = "2001:db8:0:1::/64";
        for (const written of ["2001:db8:0:1::1", "2001:0DB8:0000:0001:ffff:ffff:ffff:ffff", "2001:db8:0:1:0:0:0:0", "2001:db8:0:1::", "2001:db8:0:1::1.2.3.4", "2001:db8:0:1::1%eth0"]) expect([written, keyBehindProxy(written)]).toEqual([written, network]);
        expect(keyBehindProxy("2001:db8:0:2::1")).toBe("2001:db8:0:2::/64");
        expect(keyBehindProxy("2001:db8::1")).toBe("2001:db8:0:0::/64");
        expect(keyBehindProxy("::")).toBe("0:0:0:0::/64");
        expect(keyBehindProxy("fe80::1%eth0", "fe80::2%eth0")).toBe("fe80:0:0:0::/64");
    });

    test("is the IPv4 address of a mapped one, so those clients stay apart", () => {
        for (const written of ["::ffff:203.0.113.7", "::FFFF:cb00:7107", "0:0:0:0:0:ffff:203.0.113.7"]) expect([written, keyBehindProxy(written)]).toEqual([written, PLAYER]);
    });
});
