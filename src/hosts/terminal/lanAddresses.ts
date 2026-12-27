export interface NetworkInterfaceAddress {
    readonly address: string;
    readonly family: string | number;
    readonly internal: boolean;
}

export type NetworkInterfaces = Readonly<Record<string, readonly NetworkInterfaceAddress[] | undefined>>;

interface NodeOsNetwork {
    networkInterfaces(): NetworkInterfaces;
}

const IPV4_FAMILY_NAME = "IPv4";
const IPV4_FAMILY_NUMBER = 4;
const NOT_FOUND = -1;
const LIKELY_HOME_RANGES_FIRST: readonly RegExp[] = [/^192\.168\./, /^10\./, /^172\.(1[6-9]|2\d|3[01])\./];

function isExternalIpv4(entry: NetworkInterfaceAddress): boolean {
    return !entry.internal && (entry.family === IPV4_FAMILY_NAME || entry.family === IPV4_FAMILY_NUMBER);
}

function homeRangeRank(address: string): number {
    const rank = LIKELY_HOME_RANGES_FIRST.findIndex(range => range.test(address));
    return rank === NOT_FOUND ? LIKELY_HOME_RANGES_FIRST.length : rank;
}

export function lanIpv4AddressesOf(interfaces: NetworkInterfaces): string[] {
    const addresses = Object.values(interfaces).flatMap(entries => entries ?? []).filter(isExternalIpv4).map(entry => entry.address);
    return addresses.sort((one, other) => homeRangeRank(one) - homeRangeRank(other));
}

export function lanIpv4Addresses(): string[] {
    const os = require("os") as NodeOsNetwork;
    return lanIpv4AddressesOf(os.networkInterfaces());
}
