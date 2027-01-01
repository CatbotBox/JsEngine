import {WebsiteStep} from "../project/websiteExportApi";

const LINE_BREAK = "\n";

export const WEBSITE_BEING_MADE = "The website is being made; wait until it is done";
export const WEBSITE_NEEDS_CODE = "A website runs the project's code. Run it here first: File > Run This Project's Code…";
export const WEBSITE_ONLY_ON_WEBSITES = "Here, jsengine build --target web --prod makes the website of a game";
export const WEBSITE_SAVED_FILES_ONLY = "The website holds the game as it was last saved; your unsaved changes are not in it.";

export function websiteStepText(step: WebsiteStep, projectName: string): string {
    return step === WebsiteStep.Code ? `Building ${projectName} as a website...` : `Packing the files of ${projectName}...`;
}

export function websiteDoneText(projectName: string, zipName: string): string {
    return `Exported ${projectName} as ${zipName}. Unpack it on a web host, or upload it as it is to itch.io.`;
}

export function websiteFailedText(projectName: string, errors: readonly string[]): string {
    return `Could not export ${projectName} as a website:${LINE_BREAK}${errors.join(LINE_BREAK)}`;
}
