import type {Entity} from "../core/entity";
import type {RadixSorter} from "./bvh/radixSort";

export const ENTITY_HANDLE_BITS = 32;

const INITIAL_CONTACT_CAPACITY = 64;
const GROWTH_FACTOR = 2;
const SINGLE_CONTACT = 1;

export interface ReadonlyContactList {
    readonly count: number;
    readonly subject: Uint32Array;
    readonly other: Uint32Array;

    subjectAt(k: number): Entity;

    otherAt(k: number): Entity;
}

export class ContactList implements ReadonlyContactList {
    public count = 0;
    public subject = new Uint32Array(INITIAL_CONTACT_CAPACITY);
    public other = new Uint32Array(INITIAL_CONTACT_CAPACITY);

    public subjectAt(k: number): Entity {
        return this.subject[k] as Entity;
    }

    public otherAt(k: number): Entity {
        return this.other[k] as Entity;
    }

    public clear(): void {
        this.count = 0;
    }

    public push(subject: number, other: number): void {
        if (this.count === this.subject.length) this.grow();
        this.subject[this.count] = subject;
        this.other[this.count] = other;
        this.count++;
    }

    private grow(): void {
        const capacity = this.subject.length * GROWTH_FACTOR;
        const subject = new Uint32Array(capacity), other = new Uint32Array(capacity);
        subject.set(this.subject);
        other.set(this.other);
        this.subject = subject;
        this.other = other;
    }
}

export function diffSortedContacts(previous: ReadonlyContactList, current: ReadonlyContactList, entered: ContactList, stayed: ContactList, exited: ContactList): void {
    const previousSubject = previous.subject, previousOther = previous.other, currentSubject = current.subject, currentOther = current.other;
    const previousCount = previous.count, currentCount = current.count;
    entered.clear();
    stayed.clear();
    exited.clear();
    let p = 0, c = 0;
    while (p < previousCount && c < currentCount) {
        const before = previousSubject[p], now = currentSubject[c];
        const order = before !== now ? before - now : previousOther[p] - currentOther[c];
        if (order < 0) {
            exited.push(previousSubject[p], previousOther[p]);
            p++;
        } else if (order > 0) {
            entered.push(currentSubject[c], currentOther[c]);
            c++;
        } else {
            stayed.push(currentSubject[c], currentOther[c]);
            p++;
            c++;
        }
    }
    for (; p < previousCount; p++) exited.push(previousSubject[p], previousOther[p]);
    for (; c < currentCount; c++) entered.push(currentSubject[c], currentOther[c]);
}

export function sortContacts(unsorted: ReadonlyContactList, handleSorter: RadixSorter, sorted: ContactList): void {
    const count = unsorted.count, subject = unsorted.subject, other = unsorted.other;
    if (handleSorter.keys.length < count) handleSorter.ensureCapacity(Math.max(count, handleSorter.keys.length * GROWTH_FACTOR));
    let keys = handleSorter.keys, order = handleSorter.values;
    for (let k = 0; k < count; k++) {
        keys[k] = other[k];
        order[k] = k;
    }
    if (count > SINGLE_CONTACT) {
        handleSorter.sort(count);
        keys = handleSorter.keys;
        order = handleSorter.values;
        for (let k = 0; k < count; k++) keys[k] = subject[order[k]];
        handleSorter.sort(count);
        order = handleSorter.values;
    }
    sorted.clear();
    for (let k = 0; k < count; k++) sorted.push(subject[order[k]], other[order[k]]);
}
