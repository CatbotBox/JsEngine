import {describe, expect, test} from "../../engine/testing/harness";
import {FakeAudioContext, settled} from "../../engine/testing/webAudioFakes";
import {claimEarlyAudioContext, closeUnclaimedAudioContext, takeEarlyClick, watchEarlyClick} from "./earlyPageStart";
import {audioContextClassOf, EarlyStartPage} from "./testing/earlyStartPage";

function watchedPage(prepare: (context: FakeAudioContext) => void = () => undefined): {readonly page: EarlyStartPage, readonly contexts: FakeAudioContext[]} {
    const page = new EarlyStartPage(), contexts: FakeAudioContext[] = [];
    page.AudioContext = audioContextClassOf(() => {
        const context = new FakeAudioContext();
        prepare(context);
        contexts.push(context);
        return context;
    });
    watchEarlyClick(page);
    return {page, contexts};
}

describe("a tap on the play button before the page bundle runs", () => {
    test("is remembered, and resumes one audio context inside its handler however often it is repeated", () => {
        const {page, contexts} = watchedPage();
        page.tapPlay();
        expect(contexts.map(({resumes}) => resumes)).toEqual([1]);
        page.tapPlay();
        expect([contexts.length, takeEarlyClick(page), page.clickListeners]).toEqual([1, true, 0]);
    });

    test("is not seen in a tap elsewhere, and nothing listens once the page bundle took over", () => {
        const {page, contexts} = watchedPage();
        page.tapElsewhere();
        expect([page.clickListeners, takeEarlyClick(page), page.clickListeners]).toEqual([1, false, 0]);
        page.tapPlay();
        expect([contexts.length, takeEarlyClick(page), claimEarlyAudioContext(page)]).toEqual([0, false, undefined]);
    });

    test("is not there on a page nobody watched", () => {
        const page = new EarlyStartPage();
        expect([takeEarlyClick(page), claimEarlyAudioContext(page)]).toEqual([false, undefined]);
        closeUnclaimedAudioContext(page);
    });

    test("hands its context over once, and a claimed context stays open", () => {
        const {page, contexts} = watchedPage();
        page.tapPlay();
        expect(claimEarlyAudioContext(page)).toBe(contexts[0]);
        expect(claimEarlyAudioContext(page)).toBeUndefined();
        closeUnclaimedAudioContext(page);
        expect(contexts[0].closes).toBe(0);
    });

    test("has its context closed when nobody claims it, and then hands nothing over", () => {
        const {page, contexts} = watchedPage();
        page.tapPlay();
        closeUnclaimedAudioContext(page);
        closeUnclaimedAudioContext(page);
        expect([contexts[0].closes, claimEarlyAudioContext(page), takeEarlyClick(page)]).toEqual([1, undefined, false]);
    });

    test("counts in a browser without AudioContext, or with one that throws or refuses to resume or close", async () => {
        const silent = new EarlyStartPage(), throwing = new EarlyStartPage();
        throwing.AudioContext = audioContextClassOf(() => {
            throw new Error("no audio device");
        });
        const refusing = watchedPage(context => {
            context.failNextResume = true;
            context.close = () => Promise.reject(new Error("already closed"));
        }).page;
        for (const page of [silent, throwing]) watchEarlyClick(page);
        for (const page of [silent, throwing, refusing]) {
            page.tapPlay();
            expect(takeEarlyClick(page)).toBe(true);
            closeUnclaimedAudioContext(page);
        }
        await settled();
    });
});
