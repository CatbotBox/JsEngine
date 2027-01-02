import type {Job, JobsConfig} from "../../generated/resources";
import {NO_JOB} from "./jobComponents";

const FIRST_JOB = 1;
const NOT_FOUND = -1;

export function jobOf({jobs}: JobsConfig, number: number): Job | undefined {
    return number === NO_JOB ? undefined : jobs[number - FIRST_JOB];
}

export function jobNumberOf({jobs}: JobsConfig, id: string): number {
    const index = jobs.findIndex(job => job.id === id);
    if (index === NOT_FOUND) throw new Error(`assets/jobs.asset.json has no job "${id}", only ${jobs.map(job => job.id).join(", ")}`);
    return index + FIRST_JOB;
}

export function jobWithTool({jobs}: JobsConfig, tags: readonly string[]): number {
    const index = jobs.findIndex(({tool}) => tool !== "" && tags.includes(tool));
    return index === NOT_FOUND ? NO_JOB : index + FIRST_JOB;
}

export function branchesOf({jobs}: JobsConfig, {id}: Job): readonly Job[] {
    return jobs.filter(job => job.comesFrom === id);
}
