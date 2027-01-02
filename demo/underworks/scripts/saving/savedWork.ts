import type {World} from "@jsengine/engine/core";
import {JobsConfig} from "../../generated/resources";
import {NO_JOB} from "../jobs/jobComponents";
import type {Gathered, Worker} from "../jobs/jobComponents";
import {jobOf} from "../jobs/jobList";

const FIRST_JOB = 1;
const NO_JOB_ID = "";

export interface SavedWork {
    readonly job: string;
    readonly scrap: number;
    readonly pipePieces: number;
}

export function workToSave(world: World, {job}: Readonly<Worker>, {scrap, pipePieces}: Readonly<Gathered>): SavedWork {
    return {job: jobOf(world.resources.get(JobsConfig), job)?.id ?? NO_JOB_ID, scrap, pipePieces};
}

export function takeUpWork(world: World, {job, scrap, pipePieces}: SavedWork, worker: Worker, gathered: Gathered): void {
    worker.job = world.resources.get(JobsConfig).jobs.findIndex(({id}) => id === job) + FIRST_JOB || NO_JOB;
    gathered.scrap = scrap;
    gathered.pipePieces = pipePieces;
}
