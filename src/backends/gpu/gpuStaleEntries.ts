export interface FrameStamped {
    lastUsedFrame: number;
}

export function isStale(entry: FrameStamped, frame: number, maxUnusedFrames: number): boolean {
    return frame - entry.lastUsedFrame > maxUnusedFrames;
}

export function evictStale<K, T extends FrameStamped>(entries: Map<K, T>, frame: number, maxUnusedFrames: number, dispose?: (entry: T) => void): void {
    for (const [key, entry] of entries) {
        if (!isStale(entry, frame, maxUnusedFrames)) continue;
        dispose?.(entry);
        entries.delete(key);
    }
}
