export {SAVE_DATA_OPEN_TIMEOUT_MS, SaveData} from "./saveData";
export type {SaveDataStore, SaveDataTexts} from "./saveDataStore";
export {MemorySaveDataStore} from "./memorySaveDataStore";
export {FileSaveDataStore, SAVE_DATA_FILE_EXTENSION} from "./fileSaveDataStore";
export type {SaveDataFileSystem} from "./fileSaveDataStore";
export {isSaveDataKey, requireSaveDataKey} from "./saveDataKeys";
export {isSaveDocumentVersion, SAVE_DOCUMENT_FORMAT, saveDocumentText, savedEnvelopeOf} from "./saveDocument";
export type {SaveDocument, SavedEnvelope} from "./saveDocument";
export {saveFolderNameOf} from "./saveFolderName";
export {
    DESKTOP_APP_PROTOCOL,
    DESKTOP_SAVE_DATA_PATH,
    desktopSaveDataRouteOf,
    desktopSaveDataUrl,
    isDesktopSaveDataListing,
    isDesktopSaveDataPath,
} from "./desktopSaveDataRoutes";
export type {DesktopSaveDataListing, DesktopSaveDataRoute} from "./desktopSaveDataRoutes";
