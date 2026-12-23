import {joinUrlProblem} from "../network/joinServer";

export interface JoinTarget {
    readonly url: string;
    readonly address: string;
    readonly port: number;
}

export interface JoinAddressCheck {
    readonly target: JoinTarget | undefined;
    readonly problem: string;
}

interface HostAndPort {
    readonly host: string;
    readonly portText: string | undefined;
}

const SCHEME = /^([a-z][a-z0-9+.-]*):\/\//i;
const PATH_START = /[/?#]/;
const WHITESPACE = /\s/;
const DIGITS = /^\d+$/;
const PLAIN_PROTOCOL = "ws:";
const SECURE_PROTOCOL = "wss:";
const PORT_SEPARATOR = ":";
const BRACKET_OPEN = "[";
const BRACKET_CLOSE = "]";
const NOT_FOUND = -1;
const ONE_CHARACTER = 1;
const MIN_PORT = 1;
const MAX_PORT = 65535;
const NO_PROBLEM = "";
const EXAMPLE_HOST = "192.168.1.20";
const SPACES = "an address has no spaces";
const NO_HOST = "the address needs a host name or IP address before the port";
const BAD_BRACKETS = "write an IPv6 address as [address] or [address]:port";

function problem(text: string): JoinAddressCheck {
    return {target: undefined, problem: text};
}

function bracketedHostAndPortOf(authority: string): HostAndPort | undefined {
    const close = authority.indexOf(BRACKET_CLOSE);
    if (close === NOT_FOUND) return undefined;
    const host = authority.slice(0, close + ONE_CHARACTER), after = authority.slice(close + ONE_CHARACTER);
    if (after === "") return {host, portText: undefined};
    return after.startsWith(PORT_SEPARATOR) ? {host, portText: after.slice(ONE_CHARACTER)} : undefined;
}

function hostAndPortOf(authority: string): HostAndPort | undefined {
    if (authority.startsWith(BRACKET_OPEN)) return bracketedHostAndPortOf(authority);
    const colon = authority.lastIndexOf(PORT_SEPARATOR);
    if (colon === NOT_FOUND) return {host: authority, portText: undefined};
    if (authority.indexOf(PORT_SEPARATOR) !== colon) return {host: `${BRACKET_OPEN}${authority}${BRACKET_CLOSE}`, portText: undefined};
    return {host: authority.slice(0, colon), portText: authority.slice(colon + ONE_CHARACTER)};
}

function portOf(portText: string | undefined, defaultPort: number): number {
    if (portText === undefined) return defaultPort;
    const port = DIGITS.test(portText) ? Number(portText) : Number.NaN;
    return port >= MIN_PORT && port <= MAX_PORT ? port : Number.NaN;
}

function parsesAsUrl(url: string): boolean {
    try {
        return new URL(url).hostname !== "";
    } catch {
        return false;
    }
}

export function joinTargetOf(text: string, defaultPort: number): JoinAddressCheck {
    const trimmed = text.trim();
    if (trimmed === "") return problem(`type the host's address, like ${EXAMPLE_HOST} or ${EXAMPLE_HOST}:${defaultPort}`);
    if (WHITESPACE.test(trimmed)) return problem(SPACES);
    const scheme = SCHEME.exec(trimmed);
    const protocol = scheme === null ? PLAIN_PROTOCOL : `${scheme[1].toLowerCase()}:`;
    if (protocol !== PLAIN_PROTOCOL && protocol !== SECURE_PROTOCOL) return problem(joinUrlProblem(trimmed) ?? NO_PROBLEM);
    const rest = scheme === null ? trimmed : trimmed.slice(scheme[0].length);
    const pathStart = rest.search(PATH_START);
    const authority = pathStart === NOT_FOUND ? rest : rest.slice(0, pathStart);
    const tail = pathStart === NOT_FOUND ? "" : rest.slice(pathStart);
    const parts = hostAndPortOf(authority);
    if (parts === undefined) return problem(BAD_BRACKETS);
    if (parts.host === "") return problem(NO_HOST);
    const port = portOf(parts.portText, defaultPort);
    if (Number.isNaN(port)) return problem(`the port must be a number from ${MIN_PORT} to ${MAX_PORT}, not "${parts.portText}"`);
    const url = `${protocol}//${parts.host}:${port}${tail}`;
    if (!parsesAsUrl(url)) return problem(`"${parts.host}" is not a host name or IP address`);
    const urlProblem = joinUrlProblem(url);
    if (urlProblem !== undefined) return problem(urlProblem);
    const address = protocol === PLAIN_PROTOCOL && tail === "" ? `${parts.host}:${port}` : url;
    return {target: {url, address, port}, problem: NO_PROBLEM};
}
