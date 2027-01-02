export interface StorageRoom {
    readonly usedBytes: number;
    readonly offeredBytes: number;
    readonly keptByBrowser: boolean;
}

export type StorageRoomReading = () => Promise<StorageRoom>;

export const UNKNOWN_STORAGE_ROOM: StorageRoom = {usedBytes: 0, offeredBytes: 0, keptByBrowser: false};

export function browserStorageRoom(storage: StorageManager | undefined): StorageRoomReading {
    return async () => {
        if (storage === undefined) return UNKNOWN_STORAGE_ROOM;
        const [{usage = 0, quota = 0}, keptByBrowser] = await Promise.all([storage.estimate(), storage.persisted()]);
        return {usedBytes: usage, offeredBytes: quota, keptByBrowser};
    };
}
