export const ONLINE_FOLDER = "__online";
export const JSON_CONTENT_TYPE = "application/json";
export const IPV6_NETWORK_SUFFIX = "::/64";

const PATH_SEPARATOR = "/";
const IPV6_WIDE_NETWORK_SUFFIX = "::/48";
const IPV6_WIDE_NETWORK_GROUPS = 3;
const IPV6_GROUP_SEPARATOR = ":";

export function widerNetworkKeyOf(networkKeyOrNone: string | undefined): string | undefined {
    if (networkKeyOrNone === undefined || !networkKeyOrNone.endsWith(IPV6_NETWORK_SUFFIX)) return undefined;
    const groups = networkKeyOrNone.slice(0, -IPV6_NETWORK_SUFFIX.length).split(IPV6_GROUP_SEPARATOR);
    return groups.slice(0, IPV6_WIDE_NETWORK_GROUPS).join(IPV6_GROUP_SEPARATOR) + IPV6_WIDE_NETWORK_SUFFIX;
}

export function onlinePath(game: string, ...segments: readonly string[]): string {
    return [ONLINE_FOLDER, game, ...segments].join(PATH_SEPARATOR);
}
