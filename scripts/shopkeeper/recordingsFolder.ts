const RECORDINGS_FOLDER_VARIABLE = "SOUND_RECORDINGS";

export function recordingsFolder(): string {
    const folder = process.env[RECORDINGS_FOLDER_VARIABLE];
    if (folder === undefined) throw new Error(`set ${RECORDINGS_FOLDER_VARIABLE} to a folder and fill it with bun scripts/fetchRecordings.ts`);
    return folder;
}
