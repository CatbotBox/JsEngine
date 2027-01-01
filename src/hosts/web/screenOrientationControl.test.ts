import {describe, expect, test} from "../../engine/testing/harness";
import type {GameOrientation} from "../../engine/project/gameOrientation";
import type {FullscreenSwitch} from "./hostWindowPage";
import {ScreenOrientationControl} from "./screenOrientationControl";
import type {HeldOrientation, OrientationLocker, OrientationNoticeOffer, OrientationPage} from "./screenOrientationControl";
import {nextTask} from "./worldWorkerTestFixtures";

class FakeLocker implements OrientationLocker {
    public readonly calls: string[] = [];
    public refusalOrNone: string | undefined = undefined;

    public lock(orientation: GameOrientation): Promise<void> {
        this.calls.push(orientation);
        return this.refusalOrNone === undefined ? Promise.resolve() : Promise.reject(Object.assign(new Error(this.refusalOrNone), {name: this.refusalOrNone}));
    }

    public unlock(): void {
        this.calls.push("unlock");
    }
}

class Listeners {
    private readonly all = new Set<() => void>();

    public add = (listener: () => void): (() => void) => {
        this.all.add(listener);
        return () => this.all.delete(listener);
    };

    public fire(): void {
        for (const listener of this.all) listener();
    }

    public get count(): number {
        return this.all.size;
    }
}

class FakePhone implements OrientationPage {
    public lockerOrNone: FakeLocker | undefined = new FakeLocker();
    public homeScreenApp = false;
    public phone = true;
    public shape: HeldOrientation = "portrait";
    public isFullscreen = false;
    public canGoFullscreen = true;
    public allowsFullscreen = true;
    public offer: OrientationNoticeOffer | undefined = undefined;
    public shownCount = 0;
    public readonly fullscreenChanges = new Listeners();
    public readonly viewChanges = new Listeners();
    public readonly shownAgain = new Listeners();

    public readonly fullscreen: FullscreenSwitch;

    public constructor() {
        const phone = this;
        this.fullscreen = {
            get switchable() {
                return phone.canGoFullscreen;
            },
            needsPlayerAction: true,
            current: () => Promise.resolve(phone.isFullscreen),
            set: fullscreen => {
                if (!phone.allowsFullscreen) return Promise.reject(new TypeError("refused"));
                phone.isFullscreen = fullscreen;
                return Promise.resolve();
            },
            onChange: this.fullscreenChanges.add,
        };
    }

    public isHomeScreenApp(): boolean {
        return this.homeScreenApp;
    }

    public isPhone(): boolean {
        return this.phone;
    }

    public isHeldAgainst(orientation: HeldOrientation): boolean {
        return orientation !== this.shape;
    }

    public showNotice(offer: OrientationNoticeOffer): () => void {
        this.offer = offer;
        this.shownCount++;
        return () => {
            this.offer = undefined;
        };
    }

    public onViewChange(listener: () => void): () => void {
        return this.viewChanges.add(listener);
    }

    public onShownAgain(listener: () => void): () => void {
        return this.shownAgain.add(listener);
    }

    public get calls(): string[] {
        return this.lockerOrNone?.calls ?? [];
    }

    public get notice(): [orientation: HeldOrientation, button: boolean] | undefined {
        return this.offer === undefined ? undefined : [this.offer.orientation, this.offer.goFullscreenOrNone !== undefined];
    }
}

interface Started {
    readonly phone: FakePhone;
    readonly control: ScreenOrientationControl;
    readonly warnings: string[];
}

async function started(orientation: GameOrientation, prepare: (phone: FakePhone) => void = () => {}): Promise<Started> {
    const phone = new FakePhone(), warnings: string[] = [];
    prepare(phone);
    const control = new ScreenOrientationControl(phone, message => warnings.push(message));
    control.useProjectOrientation(orientation);
    await nextTask();
    return {phone, control, warnings};
}

async function fullscreen(phone: FakePhone, isFullscreen: boolean): Promise<void> {
    phone.isFullscreen = isFullscreen;
    phone.fullscreenChanges.fire();
    await nextTask();
}

describe("ScreenOrientationControl", () => {
    test("in a tab it locks only once the page is fullscreen, and again after each time it was left", async () => {
        const {phone} = await started("landscape");
        expect(phone.calls).toEqual([]);
        await fullscreen(phone, true);
        await fullscreen(phone, false);
        await fullscreen(phone, true);
        expect(phone.calls).toEqual(["landscape", "landscape"]);
    });

    test("a home screen app locks at the start and when it is shown again, without going fullscreen", async () => {
        const {phone} = await started("portrait", page => page.homeScreenApp = true);
        phone.shownAgain.fire();
        await nextTask();
        expect([phone.calls, phone.isFullscreen]).toEqual([["portrait", "portrait"], false]);
    });

    test("any unlocks, and in a home screen app also overrides the orientation of its manifest", async () => {
        const tab = await started("landscape");
        tab.control.setWanted("any");
        const app = await started("landscape", page => page.homeScreenApp = true);
        app.control.setWanted("any");
        await nextTask();
        expect([tab.phone.calls, app.phone.calls]).toEqual([["unlock"], ["landscape", "unlock", "any"]]);
    });

    test("a game that states no orientation never touches the screen", async () => {
        const {phone} = await started("any", page => page.homeScreenApp = true);
        await fullscreen(phone, true);
        expect([phone.calls, phone.notice]).toEqual([[], undefined]);
    });

    test("a phone held the wrong way is offered fullscreen with the lock, in either orientation", async () => {
        const landscape = await started("landscape");
        const portrait = await started("portrait", page => page.shape = "landscape");
        expect([landscape.phone.notice, portrait.phone.notice]).toEqual([["landscape", true], ["portrait", true]]);
        landscape.phone.offer?.goFullscreenOrNone?.();
        await nextTask();
        expect([landscape.phone.isFullscreen, landscape.phone.calls]).toEqual([true, ["landscape"]]);
    });

    test("without a lock or without fullscreen the notice has no button", async () => {
        const noLock = await started("landscape", page => page.lockerOrNone = undefined);
        const noFullscreen = await started("landscape", page => page.canGoFullscreen = false);
        expect([noLock.phone.notice, noFullscreen.phone.notice]).toEqual([["landscape", false], ["landscape", false]]);
        await fullscreen(noLock.phone, true);
        expect(noLock.warnings).toEqual([]);
    });

    test("the notice follows the way the phone is held, and stays away once dismissed until the game asks for another way", async () => {
        const {phone, control} = await started("landscape");
        phone.shape = "landscape";
        phone.viewChanges.fire();
        expect(phone.notice).toEqual(undefined);
        phone.shape = "portrait";
        phone.viewChanges.fire();
        phone.viewChanges.fire();
        expect(phone.shownCount).toBe(2);
        phone.offer?.dismiss();
        phone.viewChanges.fire();
        expect(phone.notice).toEqual(undefined);
        phone.shape = "landscape";
        control.setWanted("portrait");
        expect(phone.notice).toEqual(["portrait", true]);
    });

    test("a desktop sees no notice", async () => {
        const {phone} = await started("landscape", page => page.phone = false);
        expect(phone.notice).toEqual(undefined);
    });

    test("a browser that does not support the lock warns once, drops the button and is not asked again", async () => {
        const {phone, warnings} = await started("landscape", page => page.lockerOrNone!.refusalOrNone = "NotSupportedError");
        await fullscreen(phone, true);
        await fullscreen(phone, false);
        await fullscreen(phone, true);
        expect([phone.calls, warnings.length, phone.notice]).toEqual([["landscape"], 1, ["landscape", false]]);
    });

    test("other refusals warn once, an aborted lock not at all", async () => {
        const refused = await started("landscape", page => page.lockerOrNone!.refusalOrNone = "SecurityError");
        const aborted = await started("landscape", page => page.lockerOrNone!.refusalOrNone = "AbortError");
        for (const {phone} of [refused, aborted]) {
            await fullscreen(phone, true);
            await fullscreen(phone, true);
        }
        expect([refused.warnings.length, aborted.warnings.length, refused.phone.calls.length]).toEqual([1, 0, 2]);
    });

    test("a refused fullscreen request keeps the notice and warns once", async () => {
        const {phone, warnings} = await started("landscape", page => page.allowsFullscreen = false);
        phone.offer?.goFullscreenOrNone?.();
        phone.offer?.goFullscreenOrNone?.();
        await nextTask();
        expect([warnings.length, phone.notice, phone.calls]).toEqual([1, ["landscape", true], []]);
    });

    test("uninstalling unlocks, removes the notice and stops listening", async () => {
        const {phone, control} = await started("landscape");
        control.uninstall();
        await fullscreen(phone, true);
        control.setWanted("portrait");
        expect([phone.calls, phone.notice, phone.fullscreenChanges.count + phone.viewChanges.count + phone.shownAgain.count]).toEqual([["unlock"], undefined, 0]);
    });
});
