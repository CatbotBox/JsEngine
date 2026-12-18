import {FOLDER_FILE_TYPE, OTHER_FILE_TYPE} from "./fileTypeIcons";

export const FILE_ICONS_BUTTON_TEXT = "File Icons…";
export const FILE_ICONS_TITLE = "File Icons";
export const FILE_ICONS_NOTE = "The badge the Project panel shows for each file type. A file takes the longest suffix that matches its name, so .scene.json wins over .json.";
export const FILE_TYPE_RESET_TEXT = "Reset";
export const FILE_TYPE_REMOVE_TEXT = "Remove";
export const FILE_TYPES_RESET_ALL_TEXT = "Reset All";
export const FILE_TYPE_ADD_TEXT = "Add file type";
export const FILE_TYPE_ADD_PLACEHOLDER = ".ext";
export const FILE_TYPE_TEXT_PLACEHOLDER = "TEXT";

const FILE_TYPE_LABELS: Readonly<Record<string, string>> = {
    [FOLDER_FILE_TYPE]: "Folders",
    [OTHER_FILE_TYPE]: "Other files",
};

export function fileTypeLabel(fileType: string): string {
    return FILE_TYPE_LABELS[fileType] ?? fileType;
}
