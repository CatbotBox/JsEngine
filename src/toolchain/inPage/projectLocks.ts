export type ReleaseProject = () => void;

export interface ProjectLocks {
    holdOrNone(projectId: string): Promise<ReleaseProject | undefined>;
}

const LOCK_PREFIX = "jsengine-project/";
const EARLIER_PAGE_LEAVES_WITHIN_MS = 1500;

export class BrowserProjectLocks implements ProjectLocks {
    public constructor(private readonly locks: LockManager) {
    }

    public holdOrNone(projectId: string): Promise<ReleaseProject | undefined> {
        return new Promise((resolve, reject) => {
            const waiting = new AbortController(), giveUp = setTimeout(() => waiting.abort(), EARLIER_PAGE_LEAVES_WITHIN_MS);
            this.locks.request(LOCK_PREFIX + projectId, {signal: waiting.signal}, () => {
                clearTimeout(giveUp);
                return new Promise<void>(release => resolve(release));
            }).catch((error: unknown) => {
                if (waiting.signal.aborted) resolve(undefined);
                else reject(error);
            });
        });
    }
}

export class MemoryProjectLocks implements ProjectLocks {
    private readonly held = new Set<string>();

    public async holdOrNone(projectId: string): Promise<ReleaseProject | undefined> {
        if (this.held.has(projectId)) return undefined;
        this.held.add(projectId);
        return () => this.held.delete(projectId);
    }
}
