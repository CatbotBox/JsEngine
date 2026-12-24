import {expect, test} from "../../engine/testing/harness";
import {forgetQueryParameter} from "./pageAddress";

const STATE = {scroll: 4};

function replacedAddresses(href: string, name: string): unknown[] {
    const replaced: unknown[] = [];
    forgetQueryParameter({location: {href}, history: {state: STATE, replaceState: (state, _title, address) => void replaced.push([state, address])}}, name);
    return replaced;
}

test("a forgotten query parameter leaves the page's address, in the same history entry, and the rest stays", () => {
    expect(replacedAddresses("http://host:8090/app/?backend=pixels&code=AB2C&x=1#top", "code")).toEqual([[STATE, "http://host:8090/app/?backend=pixels&x=1#top"]]);
    expect(replacedAddresses("http://host:8090/app/?backend=pixels", "code")).toEqual([]);
});
