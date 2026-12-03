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
const PRIVATE_IPV4_RANGES: readonly RegExp[] = [/^192\.168\./, /^10\./, /^172\.(1[6-9]|2\d|3[01])\./];

function isExternalIpv4(entry: NetworkInterfaceAddress): boolean {
    return !entry.internal && (entry.family === IPV4_FAMILY_NAME || entry.family === IPV4_FAMILY_NUMBER);
}

function isPrivateIpv4(address: string): boolean {
    return PRIVATE_IPV4_RANGES.some(range => range.test(address));
}

export function lanIpv4AddressesOf(interfaces: NetworkInterfaces): string[] {
    const addresses = Object.values(interfaces).flatMap(entries => entries ?? []).filter(isExternalIpv4).map(entry => entry.address);
    return [...addresses.filter(isPrivateIpv4), ...addresses.filter(address => !isPrivateIpv4(address))];
}

export function lanIpv4Addresses(): string[] {
    const os = require("os") as NodeOsNetwork;
    return lanIpv4AddressesOf(os.networkInterfaces());
}
