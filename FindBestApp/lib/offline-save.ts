// 무료 교시를 끊긴 채 풀게 이 브라우저에 받아 두는 일(W-7b-2). 교시마다 캐시 묶음 하나(`saved:<푸는 화면의 주소>`)다.
// 사이트의 코드에서 캐시에 넣는 곳은 `saveSession` 하나다. 꺼내는 일과 닫힌 회차를 지우는 일은 워커(`lib/offline.ts`)가 한다.

/** 저장했다 / 자리가 모자란다 / 받지 못했거나 저장하지 않을 응답이다. */
export type SaveResult = "saved" | "full" | "failed";

/**
 * 푸는 화면의 HTML과 그 HTML이 부르는 `/_next/static/` 조각을 한 묶음에 둔다. `renew`면 이미 받아 둔 교시만 새것으로 바꾼다.
 *
 * **잠긴 회차의 글과 정답이 남지 않게 셋이 저마다 막는다.** 이용권이 있는 사람이 어느 주소를 넣어 불러도 같다.
 * ㉮ 쿠키를 보내지 않는다 ㉯ 200이 아니거나 다른 주소로 넘어간 응답을 버린다 ㉰ `private`이나 `no-store`인 응답을 버린다.
 *
 * 시험이 브라우저 안에서 이 함수를 그대로 부르므로 바깥의 이름을 쓰지 않는다.
 */
export async function saveSession(path: string, renew = false): Promise<SaveResult> {
  const name = `saved:${path}`;
  const hasWorker = async () => (await navigator.serviceWorker.getRegistration()) !== undefined;
  const receive = async (url: string, cache: RequestCache) => {
    const response = await fetch(url, { credentials: "omit", cache });
    if (response.status !== 200 || response.redirected) throw new Error("다른 응답이 왔다");
    if (/private|no-store/i.test(response.headers.get("Cache-Control") ?? "")) throw new Error("저장하지 말라는 응답이다");
    return response;
  };
  try {
    // 먼저 열어 둔다. 받는 사이에 지워지면 이 묶음에 적는 것은 남지 않아, 지운 것이 되살아나지 않는다.
    const kept = (await caches.has(name)) ? await caches.open(name) : null;
    if (renew && (await kept?.match(path)) === undefined) return "failed";
    // 오프라인을 끈 뒤에도 열려 있던 탭이, 지울 워커가 없는 묶음을 남기지 않게 한다. 다 넣은 뒤에 한 번 더 본다.
    if (!(await hasWorker())) return "failed";
    const html = await (await receive(path, "no-cache")).text();
    const urls = Array.from(new Set(html.match(/\/_next\/static\/[\w.~/-]+/g)));
    const held = kept === null ? [] : (await kept.keys()).map(({ url }) => new URL(url).pathname);
    // 조각의 이름은 내용에서 나온다. 이미 있는 것은 다시 받지 않는다.
    const fresh = urls.filter((url) => !held.includes(url));
    const pieces = await Promise.all(fresh.map((url) => receive(url, "default")));

    const cache = kept ?? (await caches.open(name));
    try {
      for (const [index, piece] of pieces.entries()) await cache.put(fresh[index], piece);
      // HTML을 마지막에 바꾼다. 그 앞에서 멈추면 앞의 HTML과 그 조각이 그대로 열린다.
      const title = /<h1[^>]*>(.*?)<\/h1>/.exec(html)?.[1].replace(/<[^>]*>/g, "") ?? path;
      const headers = {
        "Content-Type": "text/html; charset=utf-8",
        // 쪽이 이 머리글로 자기가 받아 둔 것에서 열렸는지 안다.
        "Server-Timing": "saved",
        "X-Saved-At": String(Date.now()),
        "X-Saved-Title": encodeURIComponent(title),
      };
      await cache.put(path, new Response(html, { headers }));
    } catch (error) {
      // 반쯤 찬 묶음을 남기지 않는다. 앞의 묶음이 있었으면 새로 넣은 조각만 뺀다.
      if (kept === null) await caches.delete(name);
      else for (const url of fresh) await cache.delete(url);
      throw error;
    }
    for (const url of held) if (url !== path && !urls.includes(url)) await cache.delete(url);
    if (await hasWorker()) return "saved";
    await caches.delete(name);
    return "failed";
  } catch (error) {
    return (error as Error).name === "QuotaExceededError" ? "full" : "failed";
  }
}

/** 받은 때. 받아 둔 것이 없으면 null이다. 브라우저가 스스로 지울 수 있어 늘 캐시를 보고 말한다. */
export async function savedAt(path: string): Promise<number | null> {
  const response = await caches.match(path, { cacheName: `saved:${path}` });
  return response === undefined ? null : Number(response.headers.get("X-Saved-At"));
}

/** 받아 둔 교시 하나를 지운다. 고른 답과 기록은 `localStorage`에 있어 그대로다. */
export async function forgetSession(path: string): Promise<void> {
  await caches.delete(`saved:${path}`);
}
