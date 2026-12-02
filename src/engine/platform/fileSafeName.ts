const FILE_NAME_UNSAFE_CHARACTERS = /[<>:"/\\|?*\u0000-\u001f]/g;
const FILE_NAME_TRAILING_DOTS_AND_SPACES = /[. ]+$/;
const FILE_NAME_REPLACEMENT = "-";

export function fileSafeNameOf(title: string): string {
    return title.replace(FILE_NAME_UNSAFE_CHARACTERS, FILE_NAME_REPLACEMENT).replace(FILE_NAME_TRAILING_DOTS_AND_SPACES, "");
}
