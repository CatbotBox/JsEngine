import {HALF} from "../../engine/math/units";
import type {TouchOverlayElement, TouchOverlayPage, TouchPointerEvent} from "./touchControlsDom";
import {TOUCH_CONTROLS_CLASSES} from "./touchControlsStyle";
import type {StickDeflection} from "./touchStick";

export const LEVER_TRAVEL_FRACTION = 0.3;

const NO_POINTER = undefined;
const NO_PUSH = 0;
const FULL_PUSH = 1;
const NO_TRANSFORM = "none";
const NO_LABEL = "";

export interface TrackLeversListener {
    leverTouched(event: TouchPointerEvent): void;
    leversMoved(drive: StickDeflection): void;
    leverFingerMoved(event: TouchPointerEvent): void;
    leverReleased(event: TouchPointerEvent): void;
}

interface LeverSide {
    readonly leverClass: string;
    readonly zoneClass: string;
}

const LEFT_SIDE: LeverSide = {leverClass: TOUCH_CONTROLS_CLASSES.leftLever, zoneClass: TOUCH_CONTROLS_CLASSES.leftStickZone};
const RIGHT_SIDE: LeverSide = {leverClass: TOUCH_CONTROLS_CLASSES.rightLever, zoneClass: TOUCH_CONTROLS_CLASSES.rightStickZone};

class Lever<E extends TouchOverlayElement> {
    public pointerId: number | undefined = NO_POINTER;
    public push = NO_PUSH;
    public centerY = 0;
    public travelPx = 0;

    public constructor(public readonly zone: E, public readonly track: E, public readonly knob: E) {
    }
}

export function leverPush(centerY: number, fingerY: number, travelPx: number): number {
    if (!(travelPx > 0) || !Number.isFinite(fingerY)) return NO_PUSH;
    return Math.min(FULL_PUSH, Math.max(-FULL_PUSH, (centerY - fingerY) / travelPx));
}

export function trackDriveInto(leftPush: number, rightPush: number, into: StickDeflection): StickDeflection {
    into.x = (leftPush - rightPush) * HALF;
    into.y = (NO_PUSH - leftPush - rightPush) * HALF;
    return into;
}

export class TouchTrackLevers<E extends TouchOverlayElement> {
    private readonly drive: StickDeflection = {x: NO_PUSH, y: NO_PUSH};
    private readonly left: Lever<E>;
    private readonly right: Lever<E>;
    private readonly listenerRemovers: (() => void)[] = [];

    public constructor(private readonly page: TouchOverlayPage<E>, root: E, leftLabel: string, rightLabel: string, private readonly listener: TrackLeversListener) {
        this.left = this.builtLever(root, LEFT_SIDE, leftLabel);
        this.right = this.builtLever(root, RIGHT_SIDE, rightLabel);
    }

    public get zones(): readonly E[] {
        return [this.left.zone, this.right.zone];
    }

    public held(): boolean {
        return this.left.pointerId !== NO_POINTER || this.right.pointerId !== NO_POINTER;
    }

    public dispose(): void {
        for (const lever of [this.left, this.right]) this.center(lever);
        this.sendDrive();
        for (const remove of this.listenerRemovers) remove();
        this.listenerRemovers.length = 0;
    }

    private builtLever(root: E, side: LeverSide, label: string): Lever<E> {
        const page = this.page, zone = page.createElement(), track = page.createElement(), knob = page.createElement();
        zone.className = `${TOUCH_CONTROLS_CLASSES.stickZone} ${TOUCH_CONTROLS_CLASSES.leverZone} ${side.zoneClass}`;
        track.className = `${TOUCH_CONTROLS_CLASSES.lever} ${side.leverClass}`;
        knob.className = TOUCH_CONTROLS_CLASSES.knob;
        if (label !== NO_LABEL) {
            const caption = page.createElement();
            caption.className = TOUCH_CONTROLS_CLASSES.stickLabel;
            caption.textContent = label;
            page.append(track, caption);
        }
        page.append(track, knob);
        page.append(root, zone);
        page.append(root, track);
        const lever = new Lever(zone, track, knob);
        const end = (event: TouchPointerEvent): void => this.onEnd(lever, event);
        this.listen(zone, "pointerdown", event => this.onDown(lever, event));
        this.listen(zone, "pointermove", event => this.onMove(lever, event));
        this.listen(zone, "pointerup", end);
        this.listen(zone, "pointercancel", end);
        this.listen(zone, "lostpointercapture", end);
        return lever;
    }

    private listen(zone: E, type: "pointerdown" | "pointermove" | "pointerup" | "pointercancel" | "lostpointercapture", listener: (event: TouchPointerEvent) => void): void {
        zone.addEventListener(type, listener);
        this.listenerRemovers.push(() => zone.removeEventListener(type, listener));
    }

    private onDown(lever: Lever<E>, event: TouchPointerEvent): void {
        this.listener.leverTouched(event);
        if (lever.pointerId !== NO_POINTER) return;
        lever.pointerId = event.pointerId;
        lever.zone.setPointerCapture?.(event.pointerId);
        const rect = lever.track.getBoundingClientRect();
        lever.centerY = rect.top + rect.height * HALF;
        lever.travelPx = rect.height * LEVER_TRAVEL_FRACTION;
        this.pushTo(lever, event);
    }

    private onMove(lever: Lever<E>, event: TouchPointerEvent): void {
        if (event.pointerId !== lever.pointerId) return;
        this.pushTo(lever, event);
        this.listener.leverFingerMoved(event);
    }

    private onEnd(lever: Lever<E>, event: TouchPointerEvent): void {
        if (event.pointerId !== lever.pointerId) return;
        this.center(lever);
        this.sendDrive();
        this.listener.leverReleased(event);
    }

    private pushTo(lever: Lever<E>, event: TouchPointerEvent): void {
        lever.push = leverPush(lever.centerY, event.clientY, lever.travelPx);
        lever.knob.style.setProperty("transform", `translateY(${-lever.push * lever.travelPx}px)`);
        this.sendDrive();
    }

    private center(lever: Lever<E>): void {
        lever.pointerId = NO_POINTER;
        lever.push = NO_PUSH;
        lever.knob.style.setProperty("transform", NO_TRANSFORM);
    }

    private sendDrive(): void {
        this.listener.leversMoved(trackDriveInto(this.left.push, this.right.push, this.drive));
    }
}
