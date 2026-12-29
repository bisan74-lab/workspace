// 브라우저의 `caches`를 흉내 낸 것(W-7b-2). 워커(`lib/offline.ts`)와 받아 두기(`lib/offline-save.ts`)의 테스트가 쓴다.
// 지운 묶음을 쥐고 있던 손잡이에 적는 것은 진짜와 같이 어디에도 남지 않는다.

const ORIGIN = "https://example.test";
const absolute = (key: string | { url: string }) => new URL(typeof key === "string" ? key : key.url, ORIGIN).href;

export class FakeCache {
  readonly entries = new Map<string, Response>();
  /** 넣기 전에 부른다. 던지면 넣지 못한 것이다. */
  private readonly beforePut: (url: string) => void;
  constructor(beforePut: (url: string) => void) {
    this.beforePut = beforePut;
  }
  async put(key: string, response: Response) {
    this.beforePut(absolute(key));
    // 진짜처럼 몸을 읽어 새로 둔다.
    const { headers, status } = response;
    this.entries.set(absolute(key), new Response(await response.arrayBuffer(), { headers, status }));
  }
  match = async (key: string | { url: string }) => this.entries.get(absolute(key))?.clone();
  delete = async (key: string) => this.entries.delete(absolute(key));
  keys = async () => Array.from(this.entries.keys(), (url) => ({ url }));
}

export class FakeCaches {
  readonly all = new Map<string, FakeCache>();
  beforePut: (url: string) => void = () => {};
  has = async (name: string) => this.all.has(name);
  keys = async () => Array.from(this.all.keys());
  delete = async (name: string) => this.all.delete(name);
  async open(name: string) {
    const cache = this.all.get(name) ?? new FakeCache((url) => this.beforePut(url));
    this.all.set(name, cache);
    return cache;
  }
  async match(key: string | { url: string }, options?: { cacheName: string }) {
    for (const [name, cache] of this.all) {
      if (options !== undefined && options.cacheName !== name) continue;
      const found = await cache.match(key);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  /** 묶음마다 주소와 글. 견줄 때 쓴다. */
  async dump(): Promise<Record<string, Record<string, string>>> {
    const all: Record<string, Record<string, string>> = {};
    for (const [name, cache] of this.all) {
      all[name] = {};
      for (const [url, response] of cache.entries) all[name][url.slice(ORIGIN.length)] = await response.clone().text();
    }
    return all;
  }
}
