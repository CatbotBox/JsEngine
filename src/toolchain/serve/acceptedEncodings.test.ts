import {describe, expect, test} from "../../engine/testing/harness";
import {bestAcceptedCoding, ContentCoding} from "./acceptedEncodings";

describe("the compression a browser accepts", () => {
    test("is brotli before gzip, whatever their order and case", () => {
        for (const header of ["gzip, deflate, br, zstd", "BR", "gzip;q=1.0, br;q=0.1", "br ; Q=0.5"]) expect(bestAcceptedCoding(header)).toBe(ContentCoding.Brotli);
        for (const header of ["gzip", "deflate, GZIP", "br;q=0, gzip", "br; q=0.000, *"]) expect(bestAcceptedCoding(header)).toBe(ContentCoding.Gzip);
    });

    test("is any for a star, except the ones refused by name", () => {
        expect(bestAcceptedCoding("*")).toBe(ContentCoding.Brotli);
        expect(bestAcceptedCoding("*;q=0, gzip")).toBe(ContentCoding.Gzip);
        expect(bestAcceptedCoding("*, br;q=0, gzip;q=0")).toBeUndefined();
    });

    test("is none when nothing known is accepted", () => {
        for (const header of [null, "", "identity", "deflate, zstd", "*;q=0", "br;q=0", "br;q=much", "brotli", "x-br"]) expect(bestAcceptedCoding(header)).toBeUndefined();
    });
});
