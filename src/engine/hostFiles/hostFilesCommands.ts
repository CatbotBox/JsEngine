export const HOST_FILES_CHANNEL_NAME = "hostFiles";
export const HOST_FILES_OPCODES = {pick: 1, save: 2, keepStorage: 3} as const;
export const HOST_FILES_REPLY_OPCODES = {picked: 1, nothingPicked: 2, saved: 3, storageAnswer: 4, failed: 5} as const;
export const PICK_FIELDS = {request: 0, endings: 1} as const;
export const SAVE_FIELDS = {request: 0, name: 1, bytes: 2} as const;
export const KEEP_STORAGE_FIELDS = {request: 0} as const;
export const STORAGE_ANSWER_FIELDS = {request: 0, kept: 1} as const;
