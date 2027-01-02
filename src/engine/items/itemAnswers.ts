import {Resource} from "../core/resource";
import type {ItemRefusal} from "./itemRefusal";

const NOT_ASKED = 0;
const NEXT = 1;

export class ItemAnswers extends Resource {
    public refusal: ItemRefusal | undefined;
    public answered = NOT_ASKED;
    public asked = NOT_ASKED;

    public get isWaiting(): boolean {
        return this.asked > this.answered;
    }

    public get nextRequest(): number {
        return this.asked + NEXT;
    }

    public take(request: number, refusal: ItemRefusal | undefined): void {
        this.answered = Math.max(this.answered, request);
        this.refusal = refusal;
    }
}
