import {networkInterfaces} from "os";
import type {NetworkInterfaceInfo} from "os";
import {HTTP_SCHEME} from "./projectShareListener";

const ALL_IPV4_INTERFACES = "0.0.0.0";
const ALL_IPV6_INTERFACES = "::";
const IPV4_FAMILY = "IPv4";
const IPV6_SEPARATOR = ":";

function hostInUrl(host: string): string {
    return host.includes(IPV6_SEPARATOR) ? `[${host}]` : host;
}

export function shareBaseUrls(host: string, port: number, interfaces: NodeJS.Dict<NetworkInterfaceInfo[]> = networkInterfaces(), scheme: string = HTTP_SCHEME): string[] {
    if (host !== ALL_IPV4_INTERFACES && host !== ALL_IPV6_INTERFACES) return [`${scheme}://${hostInUrl(host)}:${port}`];
    const addresses = Object.values(interfaces).flatMap(entries => entries ?? []).filter(entry => entry.family === IPV4_FAMILY && !entry.internal).map(entry => entry.address);
    return addresses.length === 0 ? [`${scheme}://localhost:${port}`] : addresses.map(address => `${scheme}://${address}:${port}`);
}
