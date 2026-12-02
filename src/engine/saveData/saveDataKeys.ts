const SAVE_DATA_KEY = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

export function isSaveDataKey(key: string): boolean {
    return SAVE_DATA_KEY.test(key);
}

export function requireSaveDataKey(key: string): string {
    if (isSaveDataKey(key)) return key;
    throw new Error(`"${key}" is not a save data key: use 1-64 letters, digits, "_" or "-", starting with a letter or digit`);
}
