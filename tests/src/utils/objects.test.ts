import { describe, test, expect } from "bun:test";
import { deepMerge } from "@utils/objects";

describe("deepMerge", () => {
  test("merges flat objects, source wins", () => {
    expect(deepMerge({ a: 1, b: 2 }, { b: 3 })).toEqual({ a: 1, b: 3 });
  });

  test("merges nested objects recursively", () => {
    const target = { a: { x: 1, y: 2 }, b: 1 };
    const source = { a: { y: 3 } };
    expect(deepMerge(target, source)).toEqual({ a: { x: 1, y: 3 }, b: 1 });
  });

  test("arrays are replaced wholesale, not merged element-wise", () => {
    const target = { list: [1, 2, 3] };
    const source = { list: [9] };
    expect(deepMerge(target, source)).toEqual({ list: [9] });
  });

  test("array source is not deep-merged into an array target's indices", () => {
    // Guards against a regression where Array.isArray(targetValue) &&
    // Array.isArray(sourceValue) stops being checked before the generic
    // isObject/isObject recursive-merge branch (arrays are typeof "object").
    const target = { list: ["a", "b", "c"] };
    const source = { list: ["z"] };
    const result = deepMerge(target, source);
    expect(result.list).toEqual(["z"]);
    expect(result.list.length).toBe(1);
  });

  test("does not mutate the target object", () => {
    const target = { a: { x: 1 } };
    const source = { a: { x: 2 } };
    deepMerge(target, source);
    expect(target).toEqual({ a: { x: 1 } });
  });

  test("does not mutate the source object", () => {
    const target = { a: { x: 1 } };
    const source = { a: { x: 2 } };
    const before = structuredClone(source);
    deepMerge(target, source);
    expect(source).toEqual(before);
  });

  test("undefined source returns target unchanged", () => {
    const target = { a: 1 };
    expect(deepMerge(target, undefined as any)).toBe(target);
  });

  test("non-object, non-undefined source replaces target entirely", () => {
    expect(deepMerge({ a: 1 }, "oops" as any) as unknown).toBe("oops");
  });

  test("null source is treated as a non-object replacement value", () => {
    expect(deepMerge({ a: 1 }, null as any) as unknown).toBe(null);
  });

  test("empty object source leaves target untouched (all keys preserved)", () => {
    const target = { a: 1, b: { c: 2 } };
    expect(deepMerge(target, {})).toEqual(target);
  });

  test("source key absent from target is still added", () => {
    const target: Record<string, number> = { a: 1 };
    const source = { b: 2 };
    expect(deepMerge(target, source)).toEqual({ a: 1, b: 2 });
  });

  test("source value of undefined for an existing key overwrites with undefined", () => {
    // Object.keys(source) includes "a" here since it's an own enumerable
    // key even though its value is undefined — deepMerge doesn't special
    // case this, so the key really does get overwritten.
    const target = { a: 1 };
    const source = { a: undefined };
    expect(deepMerge(target, source) as unknown).toEqual({ a: undefined });
  });

  test("deeply nested 3-level merge (mirrors the real Config shape)", () => {
    const target = {
      dev: { server: { port: 3000, host: "localhost" }, hmr: { enabled: true } },
    };
    const source = { dev: { server: { port: 8080 } } };
    expect(deepMerge(target, source)).toEqual({
      dev: { server: { port: 8080, host: "localhost" }, hmr: { enabled: true } },
    });
  });

  test("replacing an object field with a primitive drops the nested object entirely", () => {
    const target = { build: { outDir: "./dist" } };
    const source = { build: "oops" as any };
    expect(deepMerge(target, source) as unknown).toEqual({ build: "oops" });
  });

  test("replacing a primitive field with an object adopts the object", () => {
    const target = { value: 5 };
    const source = { value: { nested: true } as any };
    expect(deepMerge(target, source) as unknown).toEqual({ value: { nested: true } });
  });
});
