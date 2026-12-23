export interface NamedLocks {
    request(name: string, options: {readonly ifAvailable: true}, callback: (lockOrNull: unknown) => Promise<void> | undefined): Promise<unknown>;
}

const HELD = true;
const HELD_ELSEWHERE = false;

export class SaveDataLocks {
    private readonly _releases = new Map<string, () => void>();

    public constructor(private readonly _locksOrNone: NamedLocks | undefined, private readonly _prefix: string) {
    }

    public hold(key: string): Promise<boolean> {
        const locks = this._locksOrNone;
        if (locks === undefined || this._releases.has(key)) return Promise.resolve(HELD);
        return new Promise((resolve, reject) => {
            locks.request(this._prefix + key, {ifAvailable: true}, lockOrNull => {
                if (lockOrNull === null) {
                    resolve(HELD_ELSEWHERE);
                    return undefined;
                }
                return new Promise<void>(release => {
                    this._releases.set(key, release);
                    resolve(HELD);
                });
            }).catch(reject);
        });
    }

    public release(key: string): void {
        this._releases.get(key)?.();
        this._releases.delete(key);
    }
}
