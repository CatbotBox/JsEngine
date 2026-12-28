const ORIGIN_HEADER = "origin";
const HOST_HEADER = "host";
const FORWARDED_HOST_HEADER = "x-forwarded-host";
const ENTRY_SEPARATOR = ",";
const PAGE_SCHEMES: readonly string[] = ["http:", "https:"];
const HOST_AND_PORT = /^[^\s/\\?#@]+$/;

function hostOn(scheme: string, hostAndPort: string): string | undefined {
    const address = `${scheme}//${hostAndPort}`;
    return HOST_AND_PORT.test(hostAndPort) && URL.canParse(address) ? new URL(address).host : undefined;
}

function siteHostsIn(headers: Headers): readonly string[] {
    const forwarded = headers.get(FORWARDED_HOST_HEADER) ?? "";
    return [headers.get(HOST_HEADER) ?? "", ...forwarded.split(ENTRY_SEPARATOR).map(entry => entry.trim())];
}

export function isFromOwnPage(headers: Headers): boolean {
    const written = headers.get(ORIGIN_HEADER);
    if (written === null || !URL.canParse(written)) return false;
    const {origin, protocol, host} = new URL(written);
    return origin === written && PAGE_SCHEMES.includes(protocol) && siteHostsIn(headers).some(siteHost => hostOn(protocol, siteHost) === host);
}
