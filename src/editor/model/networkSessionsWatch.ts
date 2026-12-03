import type {EditorPlaySession, EditorPlaySessions, EditorSession} from "./editorSession";
import {IntervalPoll} from "./intervalPoll";
import {NETWORK_STATS_POLL_INTERVAL_MS, networkSessionLine} from "./networkSessionLines";
import type {NetworkSessionLine} from "./networkSessionLines";

export interface NetworkSessionsSource {
    readonly session: Pick<EditorSession, "playSessions">;
    readonly closed: boolean;

    on(topic: "state", listener: () => void): () => void;
}

const NO_SESSIONS: readonly EditorPlaySession[] = [];
const NO_LINES: readonly NetworkSessionLine[] = [];

export class NetworkSessionsWatch {
    public lines: readonly NetworkSessionLine[] = NO_LINES;
    private readonly statsPoll = new IntervalPoll(NETWORK_STATS_POLL_INTERVAL_MS, () => void this.poll());
    private readonly listeners = new Set<() => void>();
    private readonly stopFollowingState: () => void;
    private followed: EditorPlaySessions | undefined;
    private unfollow: (() => void) | undefined;
    private visible = false;
    private pollInFlight = false;
    private disposed = false;

    public constructor(private readonly source: NetworkSessionsSource) {
        this.stopFollowingState = source.on("state", () => this.follow());
        this.follow();
    }

    public get running(): boolean {
        return this.sessions().length > 0;
    }

    public onChange(listener: () => void): () => void {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }

    public setVisible(visible: boolean): void {
        this.visible = visible;
        this.update();
    }

    public dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.stopFollowingState();
        this.unfollow?.();
        this.unfollow = undefined;
        this.followed = undefined;
        this.statsPoll.stop();
        this.listeners.clear();
    }

    private sessions(): readonly EditorPlaySession[] {
        return this.followed?.sessions ?? NO_SESSIONS;
    }

    private follow(): void {
        const sessions = this.source.session.playSessions;
        if (sessions === this.followed) return;
        this.unfollow?.();
        this.followed = sessions;
        this.unfollow = sessions?.onChange(() => this.update());
        this.update();
    }

    private update(): void {
        if (this.disposed) return;
        const running = this.running;
        if (!running) this.lines = NO_LINES;
        if (running && this.visible && !this.source.closed) this.statsPoll.start();
        else this.statsPoll.stop();
        this.changed();
    }

    private async poll(): Promise<void> {
        if (this.pollInFlight) return;
        this.pollInFlight = true;
        try {
            const sessions = this.sessions();
            const stats = await Promise.all(sessions.map(session => session.networkStats().catch(() => null)));
            if (this.disposed || sessions !== this.sessions() || sessions.length === 0) return;
            this.lines = sessions.map((session, index) => networkSessionLine(session, stats[index]));
            this.changed();
        } finally {
            this.pollInFlight = false;
        }
    }

    private changed(): void {
        for (const listener of [...this.listeners]) listener();
    }
}
