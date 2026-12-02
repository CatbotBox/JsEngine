import type {NetworkClient} from "./networkClient";

export const JOIN_QUERY_PARAMETER = "join";

const SERVER_URL_PROTOCOLS: readonly string[] = ["ws:", "wss:"];

function protocolOf(url: string): string | undefined {
    try {
        return new URL(url).protocol;
    } catch {
        return undefined;
    }
}

export function joinUrlProblem(url: string): string | undefined {
    const protocol = protocolOf(url);
    if (protocol !== undefined && SERVER_URL_PROTOCOLS.includes(protocol)) return undefined;
    return `cannot join ${JSON.stringify(url)}: a game server URL starts with ws:// or wss://, like ws://host:port`;
}

export function joinServer(client: NetworkClient, url: string, reportProblem: (problem: string) => void): void {
    const problem = joinUrlProblem(url);
    if (problem === undefined) client.connect(url);
    else reportProblem(problem);
}
