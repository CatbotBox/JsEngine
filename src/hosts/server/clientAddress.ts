import {isIP} from "net";
import {IPV6_NETWORK_SUFFIX} from "../../engine/online/onlineAddress";

const FORWARDED_FOR_HEADER = "x-forwarded-for";
const ENTRY_SEPARATOR = ",";
const BRACKETED_ADDRESS = /^\[([^\]]*)\](?::\d{1,5})?$/;
const IPV4_WITH_PORT = /^([\d.]+):\d{1,5}$/;
const IPV4 = 4;
const NO_IP = 0;
const IPV4_LOOPBACK_PREFIX = "127.";
const IPV4_SEPARATOR = ".";
const IPV6_SEPARATOR = ":";
const IPV6_ZERO_RUN = "::";
const IPV6_ZONE_MARK = "%";
const IPV6_GROUPS = 8;
const IPV6_NETWORK_GROUPS = 4;
const MAPPED_IPV4_PREFIX = "0:0:0:0:0:ffff:";
const MAPPED_IPV4_GROUPS = 2;
const IPV6_LOOPBACK = "0:0:0:0:0:0:0:1";
const HEXADECIMAL = 16;
const BITS_PER_BYTE = 8;
const BYTE_MASK = 0xff;

export interface HeaderReader {
    get(name: string): string | null;
}

interface ClientAddress {
    readonly key: string;
    readonly isThisMachine: boolean;
}

function lastTwoGroupsOf(ipv4: string): string {
    const [first, second, third, fourth] = ipv4.split(IPV4_SEPARATOR).map(Number);
    return [first << BITS_PER_BYTE | second, third << BITS_PER_BYTE | fourth].map(group => group.toString(HEXADECIMAL)).join(IPV6_SEPARATOR);
}

function groupsIn(text: string): number[] {
    return text.length === 0 ? [] : text.split(IPV6_SEPARATOR).map(group => Number.parseInt(group, HEXADECIMAL));
}

function ipv6GroupsOf(address: string): readonly number[] {
    const [withoutZone] = address.split(IPV6_ZONE_MARK), lastPart = withoutZone.slice(withoutZone.lastIndexOf(IPV6_SEPARATOR) + IPV6_SEPARATOR.length);
    const text = lastPart.includes(IPV4_SEPARATOR) ? withoutZone.slice(0, -lastPart.length) + lastTwoGroupsOf(lastPart) : withoutZone;
    const [start, end = ""] = text.split(IPV6_ZERO_RUN), before = groupsIn(start), after = groupsIn(end);
    return [...before, ...Array.from({length: IPV6_GROUPS - before.length - after.length}, () => 0), ...after];
}

function ipv4ClientAddress(address: string): ClientAddress {
    return {key: address, isThisMachine: address.startsWith(IPV4_LOOPBACK_PREFIX)};
}

function mappedIpv4Of(groups: readonly number[]): string {
    return groups.slice(-MAPPED_IPV4_GROUPS).flatMap(group => [group >> BITS_PER_BYTE, group & BYTE_MASK]).join(IPV4_SEPARATOR);
}

function clientAddressOf(address: string): ClientAddress | undefined {
    const version = isIP(address);
    if (version === NO_IP) return undefined;
    if (version === IPV4) return ipv4ClientAddress(address);
    const groups = ipv6GroupsOf(address), names = groups.map(group => group.toString(HEXADECIMAL)), text = names.join(IPV6_SEPARATOR);
    if (text.startsWith(MAPPED_IPV4_PREFIX)) return ipv4ClientAddress(mappedIpv4Of(groups));
    return {key: names.slice(0, IPV6_NETWORK_GROUPS).join(IPV6_SEPARATOR) + IPV6_NETWORK_SUFFIX, isThisMachine: text === IPV6_LOOPBACK};
}

function lastForwardedAddress(headers: HeaderReader): string {
    const entries = headers.get(FORWARDED_FOR_HEADER) ?? "", entry = entries.slice(entries.lastIndexOf(ENTRY_SEPARATOR) + ENTRY_SEPARATOR.length).trim();
    return BRACKETED_ADDRESS.exec(entry)?.[1] ?? IPV4_WITH_PORT.exec(entry)?.[1] ?? entry;
}

export function forwardedForHeaders(clientKeyOrNone: string | undefined): Readonly<Record<string, string>> {
    return clientKeyOrNone === undefined ? {} : {[FORWARDED_FOR_HEADER]: clientKeyOrNone.replace(IPV6_NETWORK_SUFFIX, IPV6_ZERO_RUN)};
}

export function clientKeyOf(peerAddress: string | undefined, headers: HeaderReader): string | undefined {
    const peer = peerAddress === undefined ? undefined : clientAddressOf(peerAddress);
    const client = peer?.isThisMachine === true ? clientAddressOf(lastForwardedAddress(headers)) : peer;
    return client?.isThisMachine === true ? undefined : client?.key;
}
