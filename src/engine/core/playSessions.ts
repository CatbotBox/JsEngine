import {Resource} from "./resource";

export const NO_ENDED_PLAY_SESSIONS = 0;

export class PlaySessions extends Resource {
    private ended = NO_ENDED_PLAY_SESSIONS;

    public get endedCount(): number {
        return this.ended;
    }

    public end(): void {
        this.ended++;
    }
}
