import {describe, expect, test} from "../../engine/testing/harness";
import {lanIpv4Addresses, lanIpv4AddressesOf} from "./lanAddresses";
import type {NetworkInterfaces} from "./lanAddresses";

const NOT_INTERNAL = false;
const INTERNAL = true;
const IPV4_FAMILY_NUMBER = 4;

const INTERFACES: NetworkInterfaces = {
    loopback: [{address: "127.0.0.1", family: "IPv4", internal: INTERNAL}, {address: "::1", family: "IPv6", internal: INTERNAL}],
    vpn: [{address: "100.105.203.98", family: "IPv4", internal: NOT_INTERNAL}, {address: "fd7a::1", family: "IPv6", internal: NOT_INTERNAL}],
    ethernet: [{address: "fe80::1", family: "IPv6", internal: NOT_INTERNAL}, {address: "192.168.1.100", family: "IPv4", internal: NOT_INTERNAL}],
    office: [{address: "172.20.0.4", family: IPV4_FAMILY_NUMBER, internal: NOT_INTERNAL}],
    down: undefined,
};

describe("lanIpv4AddressesOf", () => {
    test("lists external IPv4 addresses, private LAN ranges first, skipping loopback and IPv6", () => {
        expect(lanIpv4AddressesOf(INTERFACES)).toEqual(["192.168.1.100", "172.20.0.4", "100.105.203.98"]);
    });

    test("an offline machine has none", () => {
        expect(lanIpv4AddressesOf({loopback: INTERFACES.loopback})).toEqual([]);
    });

    test("reads this machine's interfaces without throwing", () => {
        expect(lanIpv4Addresses().every(address => !address.startsWith("127."))).toBe(true);
    });
});
