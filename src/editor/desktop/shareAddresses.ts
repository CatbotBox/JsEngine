import {isIPv6} from "net";
import {networkInterfaces} from "os";
import type {NetworkInterfaceInfo} from "os";
import {ShareReach} from "../project/sharingApi";
import type {ShareAddress} from "../project/sharingApi";
import {HTTP_SCHEME} from "./projectShareListener";

type NetworkInterfaces = NodeJS.Dict<NetworkInterfaceInfo[]>;

const ALL_IPV4_INTERFACES = "0.0.0.0";
const ALL_IPV6_INTERFACES = "::";
const IPV4_FAMILY = "IPv4";
const IPV6_LOOPBACK = "::1";
const LOCAL_NAME = "localhost";
const LOOPBACK_BLOCKS: readonly RegExp[] = [/^127\./];
const PRIVATE_BLOCKS: readonly RegExp[] = [/^10\./, /^192\.168\./, /^172\.(1[6-9]|2\d|3[01])\./, /^169\.254\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./, /^f[cd][0-9a-f]{2}:/i, /^fe[89ab][0-9a-f]:/i];
const IPV6_LINK_LOCAL = /^fe[89ab][0-9a-f]:/i;

function hostInUrl(host: string): string {
    return isIPv6(host) ? `[${host}]` : host;
}

export function shareReachOf(host: string): ShareReach {
    if (host === LOCAL_NAME || host === IPV6_LOOPBACK || LOOPBACK_BLOCKS.some(block => block.test(host))) return ShareReach.ThisComputer;
    return PRIVATE_BLOCKS.some(block => block.test(host)) ? ShareReach.PrivateNetwork : ShareReach.Internet;
}

function listensOn({family, address, internal}: NetworkInterfaceInfo, host: string): boolean {
    if (internal) return false;
    return family === IPV4_FAMILY || (host === ALL_IPV6_INTERFACES && !IPV6_LINK_LOCAL.test(address));
}

export function shareAddresses(host: string, interfaces: NetworkInterfaces = networkInterfaces()): readonly ShareAddress[] {
    if (host !== ALL_IPV4_INTERFACES && host !== ALL_IPV6_INTERFACES) return [{host, interfaceNameOrNull: null, reach: shareReachOf(host)}];
    const addresses = Object.entries(interfaces).flatMap(([interfaceNameOrNull, entries]) =>
        (entries ?? []).filter(entry => listensOn(entry, host)).map(({address}) => ({host: address, interfaceNameOrNull, reach: shareReachOf(address)})));
    return addresses.length === 0 ? [{host: LOCAL_NAME, interfaceNameOrNull: null, reach: ShareReach.ThisComputer}] : addresses;
}

export function shareBaseUrls(host: string, port: number, interfaces: NetworkInterfaces = networkInterfaces(), scheme: string = HTTP_SCHEME): string[] {
    return shareAddresses(host, interfaces).map(address => `${scheme}://${hostInUrl(address.host)}:${port}`);
}
