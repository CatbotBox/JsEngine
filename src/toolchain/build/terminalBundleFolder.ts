const BUNDLE_FOLDER_NAME = "JSENGINE_BUNDLE_FOLDER";

export const TERMINAL_BUNDLE_BANNER = `var ${BUNDLE_FOLDER_NAME}=import.meta.dirname;`;
export const TERMINAL_BUNDLE_DEFINES: Readonly<Record<string, string>> = {__dirname: BUNDLE_FOLDER_NAME};
