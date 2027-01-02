export {SAVE_DATA_OPEN_TIMEOUT_MS, SaveData, saveDataOf} from "./saveData";
export type {SaveDataStore, SaveDataTexts} from "./saveDataStore";
export {MemorySaveDataStore} from "./memorySaveDataStore";
export {FileSaveDataStore, SAVE_DATA_FILE_EXTENSION} from "./fileSaveDataStore";
export type {SaveDataFileSystem} from "./fileSaveDataStore";
export {saveDataProcessesOf} from "./saveDataProcesses";
export type {SaveDataProcesses} from "./saveDataProcesses";
export {isSaveDataKey, requireSaveDataKey} from "./saveDataKeys";
export {isSaveDocumentVersion, SAVE_DOCUMENT_FORMAT, saveDocumentText, savedDocument, savedEnvelopeOf} from "./saveDocument";
export type {SaveDocument, SavedEnvelope} from "./saveDocument";
export {SAVED_AMOUNT, SAVED_COUNT, SAVED_FLAG, SAVED_NUMBER, SAVED_TEXT, savedAs, savedChoice, savedGuard, savedList, savedMap, savedOptional, savedOr, savedRecord, savedSet} from "./savedShapes";
export type {SavedIn, SavedShape} from "./savedShapes";
export {insertRanked, NOT_RANKED} from "./rankedList";
export {FixedCalendarDate, todayText} from "./calendarDate";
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
