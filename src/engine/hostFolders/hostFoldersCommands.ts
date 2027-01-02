export const HOST_FOLDERS_CHANNEL_NAME = "hostFolders";
export const HOST_FOLDERS_OPCODES = {offered: 1, pick: 2, allow: 3} as const;
export const HOST_FOLDERS_REPLY_OPCODES = {offeredAnswer: 1, picked: 2, nothingPicked: 3, allowAnswer: 4, failed: 5} as const;
export const ALLOW_FIELDS = {request: 0, folder: 1} as const;
export const OFFERED_ANSWER_FIELDS = {request: 0, offered: 1} as const;
export const PICKED_FIELDS = {request: 0, folder: 1} as const;
export const ALLOW_ANSWER_FIELDS = {request: 0, allowed: 1} as const;
