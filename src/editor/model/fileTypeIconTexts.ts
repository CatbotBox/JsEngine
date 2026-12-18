import {FOLDER_FILE_TYPE, OTHER_FILE_TYPE} from "./fileTypeIcons";
import {isBuiltInPicture} from "./fileTypePictures";

export const FILE_ICONS_BUTTON_TEXT = "File Icons…";
export const FILE_ICONS_TITLE = "File Icons";
export const FILE_ICONS_NOTE = "The picture and colour the Project panel shows for each file type: a built-in icon tinted by the colour, or an image from the project. A file takes the longest suffix that matches its name, so .scene.json wins over .json.";
export const FILE_TYPE_RESET_TEXT = "Reset";
export const FILE_TYPE_REMOVE_TEXT = "Remove";
export const FILE_TYPES_RESET_ALL_TEXT = "Reset All";
export const FILE_TYPE_ADD_TEXT = "Add file type";
export const FILE_TYPE_ADD_PLACEHOLDER = ".ext";
export const FILE_TYPE_PICTURE_PLACEHOLDER = "Search pictures";
export const BUILT_IN_PICTURES_GROUP = "Icons";
export const PROJECT_IMAGES_GROUP = "Project images";

const PICTURE_NAME_SEPARATOR = /-/g;
const WORD_SPACE = " ";
const FILE_TYPE_LABELS: Readonly<Record<string, string>> = {
    [FOLDER_FILE_TYPE]: "Folders",
    [OTHER_FILE_TYPE]: "Other files",
};

export function fileTypeLabel(fileType: string): string {
    return FILE_TYPE_LABELS[fileType] ?? fileType;
}

export function pictureLabel(picture: string): string {
    return isBuiltInPicture(picture) ? picture.replace(PICTURE_NAME_SEPARATOR, WORD_SPACE) : picture;
}
