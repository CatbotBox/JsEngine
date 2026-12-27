import {MatchRefusal} from "./matchProtocol";
import type {MatchAnswer} from "./matchRequests";

export class MatchSearch {
    private _answer: MatchAnswer | undefined;

    public constructor(asked: Promise<MatchAnswer>) {
        void asked.catch(() => MatchRefusal.Failed).then(answer => {
            this._answer = answer;
        });
    }

    public get answer(): MatchAnswer | undefined {
        return this._answer;
    }
}
