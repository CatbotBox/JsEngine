import type {EditorMode, EditorNetworkStats} from "../editorProtocol";
import type {EditorPlaySession, EditorPlaySessions} from "./editorSession";

export const FAKE_SERVER_STATS: EditorNetworkStats = {
    roundTripMs: 12, bytesSentPerSecond: 2048, bytesReceivedPerSecond: 512, lastSnapshotBytes: 300, ghostCount: 9, deferredGhostCount: 0,
    connectionCount: 1, inputMarginTicks: 2, lateInputCount: 0, earlyInputCount: 0, mispredictionCount: 0, resimulatedTickCount: 0, predictedSpawnMissCount: 0,
};

export class FakePlaySessions implements EditorPlaySessions {
    public sessions: readonly EditorPlaySession[] = [];
    public statsRequests = 0;
    private readonly listeners = new Set<() => void>();

    public start(): void {
        this.sessions = [
            {label: "Server", role: "server", networkStats: () => this.stats(FAKE_SERVER_STATS)},
            {label: "Client 1", role: "client", networkStats: () => this.stats(null)},
        ];
        this.changed();
    }

    public stop(): void {
        this.sessions = [];
        this.changed();
    }

    public onChange(listener: () => void): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    public async leavingPlay(): Promise<void> {
    }

    public async modeApplied(_mode: EditorMode): Promise<void> {
    }

    public async stepped(): Promise<void> {
    }

    private async stats(stats: EditorNetworkStats | null): Promise<EditorNetworkStats | null> {
        this.statsRequests++;
        return stats;
    }

    private changed(): void {
        for (const listener of [...this.listeners]) listener();
    }
}
