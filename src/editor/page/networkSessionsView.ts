import {formatNetworkStats, NetworkStats} from "../../engine/network/networkStats";
import type {EditorNetworkStats} from "../editorProtocol";
import {NETWORK_CONNECTED_HOOK, NETWORK_SESSION_HOOK} from "../project/editorUiHooks";
import {createElement} from "./dom";
import type {EditorPlaySession, EditorPlaySessionRole, EditorPlaySessions} from "../model/editorSession";
import type {EditorWorkspace} from "../model/editorWorkspace";

export interface NetworkSessionLine {
    readonly role: EditorPlaySessionRole;
    readonly connected: boolean;
    readonly text: string;
}

export const NETWORK_STATS_POLL_INTERVAL_MS = 500;
export const NO_MULTIPLAYER_TEXT = "No multiplayer session runs. Set Clients on the Network tab of Project Settings, then press Play.";

const SERVER_ROLE: EditorPlaySessionRole = "server";
const STARTING_TEXT = "starting…";
const CONNECTED_TEXT = "connected";
const NOT_CONNECTED_TEXT = "not connected";
const NO_CONNECTIONS = 0;
const ONE_CONNECTION = 1;
const SEPARATOR = "  ";

export function networkStatsOf(plain: EditorNetworkStats): NetworkStats {
    const stats = new NetworkStats();
    stats.roundTripMs = plain.roundTripMs;
    stats.bytesSentPerSecond = plain.bytesSentPerSecond;
    stats.bytesReceivedPerSecond = plain.bytesReceivedPerSecond;
    stats.lastSnapshotBytes = plain.lastSnapshotBytes;
    stats.ghostCount = plain.ghostCount;
    stats.deferredGhostCount = plain.deferredGhostCount;
    stats.connectionCount = plain.connectionCount;
    stats.inputMarginTicks = plain.inputMarginTicks;
    stats.lateInputCount = plain.lateInputCount;
    stats.earlyInputCount = plain.earlyInputCount;
    stats.mispredictionCount = plain.mispredictionCount;
    stats.resimulatedTickCount = plain.resimulatedTickCount;
    stats.predictedSpawnMissCount = plain.predictedSpawnMissCount;
    return stats;
}

function connectionText(role: EditorPlaySessionRole, connectionCount: number): string {
    if (role !== SERVER_ROLE) return connectionCount > NO_CONNECTIONS ? CONNECTED_TEXT : NOT_CONNECTED_TEXT;
    return `${connectionCount} ${connectionCount === ONE_CONNECTION ? "client" : "clients"}`;
}

export function networkSessionLine(session: Pick<EditorPlaySession, "label" | "role">, stats: EditorNetworkStats | null): NetworkSessionLine {
    if (stats === null) return {role: session.role, connected: false, text: [session.label, STARTING_TEXT].join(SEPARATOR)};
    return {
        role: session.role,
        connected: stats.connectionCount > NO_CONNECTIONS,
        text: [session.label, connectionText(session.role, stats.connectionCount), formatNetworkStats(networkStatsOf(stats))].join(SEPARATOR),
    };
}

export class NetworkSessionsView {
    private readonly empty: HTMLElement;
    private readonly list: HTMLElement;
    private followed: EditorPlaySessions | undefined;
    private unfollow: (() => void) | undefined;
    private timer: ReturnType<typeof setInterval> | undefined;
    private visible = false;
    private polling = false;

    public constructor(private readonly element: HTMLElement, private readonly workspace: EditorWorkspace) {
        const document = element.ownerDocument;
        this.empty = createElement(document, "p", "panel-placeholder", NO_MULTIPLAYER_TEXT);
        this.list = createElement(document, "div", "network-sessions");
        element.replaceChildren(this.empty, this.list);
        workspace.on("state", () => this.follow());
        this.follow();
    }

    public setVisible(visible: boolean): void {
        this.visible = visible;
        this.update();
    }

    private sessions(): readonly EditorPlaySession[] {
        return this.followed?.sessions ?? [];
    }

    private follow(): void {
        const sessions = this.workspace.session.playSessions;
        if (sessions === this.followed) return;
        this.unfollow?.();
        this.followed = sessions;
        this.unfollow = sessions?.onChange(() => this.update());
        this.update();
    }

    private update(): void {
        const running = this.sessions().length > 0;
        this.empty.hidden = running;
        this.list.hidden = !running;
        if (!running) this.list.replaceChildren();
        if (running && this.visible && !this.workspace.closed) this.start();
        else this.stop();
    }

    private start(): void {
        if (this.timer !== undefined) return;
        this.timer = setInterval(() => void this.poll(), NETWORK_STATS_POLL_INTERVAL_MS);
        void this.poll();
    }

    private stop(): void {
        if (this.timer === undefined) return;
        clearInterval(this.timer);
        this.timer = undefined;
    }

    private async poll(): Promise<void> {
        if (this.polling) return;
        this.polling = true;
        try {
            const sessions = this.sessions();
            const stats = await Promise.all(sessions.map(session => session.networkStats().catch(() => null)));
            if (sessions === this.sessions() && sessions.length > 0) this.render(sessions.map((session, index) => networkSessionLine(session, stats[index])));
        } finally {
            this.polling = false;
        }
    }

    private render(lines: readonly NetworkSessionLine[]): void {
        const document = this.element.ownerDocument;
        this.list.replaceChildren(...lines.map(line => {
            const row = createElement(document, "p", "network-session", line.text);
            row.setAttribute(NETWORK_SESSION_HOOK, line.role);
            row.setAttribute(NETWORK_CONNECTED_HOOK, String(line.connected));
            return row;
        }));
    }
}
