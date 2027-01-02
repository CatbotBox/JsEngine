import type {Job, JobsConfig, ScreensConfig} from "../../generated/resources";
import {branchesOf} from "../jobs/jobList";

const NO_TEXT = "";
const LINE_BREAK = "\n";

export interface JobPageTexts {
    readonly name: string;
    readonly does: string;
    readonly branches: string;
}

export function jobPageTextsOf(config: JobsConfig, job: Job | undefined, texts: ScreensConfig["jobPage"]): JobPageTexts {
    if (job === undefined) return {name: NO_TEXT, does: texts.noJob, branches: NO_TEXT};
    const branches = branchesOf(config, job).map(({name, does}) => `${name}: ${does}`);
    return {name: job.name, does: job.does, branches: branches.length === 0 ? texts.noneLater : [texts.later, ...branches].join(LINE_BREAK)};
}
