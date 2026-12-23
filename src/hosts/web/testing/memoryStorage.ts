import type {NoticeStorage} from "../gpuDeviceLostReload";

export function memoryStorage(items: Map<string, string>): NoticeStorage {
    return {getItem: key => items.get(key) ?? null, setItem: (key, value) => void items.set(key, value), removeItem: key => void items.delete(key)};
}
