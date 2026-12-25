import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createProgressStore } from "@/lib/cbt/store";

// 풀이 저장소(W-2b-1 수용 기준 7·8). 화면 없이 본다. 탭 둘은 같은 `localStorage`를 쓰는 저장소 둘로 본다.

const KEY = "cbt:made-2026-1-1";
const open = (key = KEY) => createProgressStore(key, 80);
const view = (store: ReturnType<typeof open>) => {
  const { answers, current, saved } = store.getSnapshot();
  return { answers, current, saved };
};
const blocked = () => {
  throw new DOMException("막음", "SecurityError");
};

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("저장", () => {
  test("고르고 옮기고 지운 것이 다시 열어도 그대로다", () => {
    const store = open();
    store.choose(1, 4);
    store.choose(2, 5);
    store.choose(1, 3);
    store.choose(7, 1);
    store.clear(2);
    store.move(20);
    const expected = { answers: { 1: 3, 7: 1 }, current: 20, saved: true };
    expect(view(store)).toEqual(expected);
    expect(view(open())).toEqual(expected);
  });

  test("다른 교시의 풀이와 섞이지 않고, 처음부터는 그 교시의 저장만 지운다", () => {
    const [first, second] = [open(), open("cbt:made-2026-2-1")];
    first.choose(1, 4);
    expect(view(second).answers).toEqual({});
    second.choose(1, 2);
    first.reset();
    expect(view(first)).toEqual({ answers: {}, current: 1, saved: true });
    expect(window.localStorage.getItem(KEY)).toBeNull();
    expect(view(open("cbt:made-2026-2-1")).answers).toEqual({ 1: 2 });
  });

  test("어긋난 저장 값은 버리고 처음 상태로 연 뒤 새 답부터 저장한다", () => {
    window.localStorage.setItem(KEY, '{"v":1,"answers":{"1":6,"2":3},"current":9}');
    const store = open();
    expect(view(store)).toEqual({ answers: {}, current: 1, saved: true });
    store.choose(3, 2);
    expect(view(open()).answers).toEqual({ 3: 2 });
  });

  test("붙기 전에 고른 답을 받되 저장에 있는 답이 이긴다", () => {
    open().choose(1, 2);
    const store = open();
    store.adopt({ 1: 4, 3: 5 });
    expect(view(open()).answers).toEqual({ 1: 2, 3: 5 });
  });

  test("받을 답이 없으면 아무것도 쓰지 않는다", () => {
    const write = vi.spyOn(Storage.prototype, "setItem");
    open().adopt({});
    expect(write).not.toHaveBeenCalled();
  });
});

describe("화면에 알리기", () => {
  test("바뀌지 않으면 같은 값을 돌려준다(새 값이면 React가 끝없이 다시 그린다)", () => {
    const store = open();
    const before = store.getSnapshot();
    expect(store.getSnapshot()).toBe(before);
    expect(store.getServerSnapshot()).toBe(open().getServerSnapshot());
    expect(store.getServerSnapshot()).toMatchObject({ answers: {}, current: 1, ready: false });
  });

  test("듣는 것을 그만두면 창의 이벤트도 놓는다", () => {
    const store = open();
    const listener = vi.fn();
    const stop = store.subscribe(listener);
    store.choose(1, 1);
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
    store.choose(1, 2);
    window.dispatchEvent(new StorageEvent("storage", { key: KEY }));
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe("탭 둘", () => {
  test("서로 다른 문항에 답하면 두 답이 다 남는다", () => {
    const [a, b] = [open(), open()];
    a.getSnapshot();
    b.getSnapshot();
    a.choose(1, 4);
    b.choose(2, 5);
    expect(view(open()).answers).toEqual({ 1: 4, 2: 5 });
  });

  test("다른 탭의 답은 받지만 보던 문항은 따라가지 않는다", () => {
    const [a, b] = [open(), open()];
    const stop = a.subscribe(() => {});
    a.move(5);
    b.choose(2, 5);
    b.move(30);
    window.dispatchEvent(new StorageEvent("storage", { key: KEY }));
    expect(view(a)).toEqual({ answers: { 2: 5 }, current: 5, saved: true });
    stop();
  });

  test("뒤로 가기 캐시에서 나오면 저장을 다시 읽는다", () => {
    const [a, b] = [open(), open()];
    const stop = a.subscribe(() => {});
    a.choose(1, 4);
    b.reset();
    const event = (persisted: boolean) => Object.assign(new Event("pageshow"), { persisted });
    window.dispatchEvent(event(false));
    expect(view(a).answers).toEqual({ 1: 4 });
    window.dispatchEvent(event(true));
    expect(view(a).answers).toEqual({});
    stop();
  });
});

describe("저장소가 막힌 때", () => {
  function expectMemoryOnly(store: ReturnType<typeof open>) {
    store.choose(1, 4);
    store.choose(2, 5);
    store.clear(1);
    store.move(3);
    expect(view(store)).toEqual({ answers: { 2: 5 }, current: 3, saved: false });
    store.reset();
    expect(view(store)).toEqual({ answers: {}, current: 1, saved: false });
  }

  test("메서드가 던진다", () => {
    for (const name of ["getItem", "setItem", "removeItem"] as const) {
      vi.spyOn(Storage.prototype, name).mockImplementation(blocked);
    }
    const store = open();
    expect(view(store).saved).toBe(false);
    expectMemoryOnly(store);
  });

  test("`window.localStorage`를 읽는 것만으로 던진다", () => {
    vi.spyOn(window, "localStorage", "get").mockImplementation(blocked);
    const store = open();
    expect(view(store).saved).toBe(false);
    expectMemoryOnly(store);
  });

  test("쓰기만 던지면(자리가 모자람) 그때까지의 답을 들고 메모리로 옮긴다", () => {
    const store = open();
    store.choose(1, 4);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
    store.choose(2, 5);
    store.choose(3, 1);
    expect(view(store)).toEqual({ answers: { 1: 4, 2: 5, 3: 1 }, current: 1, saved: false });
    // 저장에 남은 옛 답도 "처음부터"로 지워진다.
    store.reset();
    expect(window.localStorage.getItem(KEY)).toBeNull();
  });
});
