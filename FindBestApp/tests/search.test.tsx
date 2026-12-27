import path from "node:path";
import { render } from "@testing-library/react";
import type { Metadata } from "next";
import { type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import ExamPage, * as examPage from "@/app/[exam]/page";
import RoundPage, * as roundPage from "@/app/[exam]/[year]/page";
import SessionPage, * as sessionPage from "@/app/[exam]/[year]/[session]/page";
import RecordPage, * as recordPage from "@/app/[exam]/record/page";
import * as cbtPage from "@/app/[exam]/[year]/[session]/cbt/page";
import QuestionPage, * as questionPage from "@/app/[exam]/[year]/[session]/[number]/page";
import { Breadcrumb } from "@/app/_components/breadcrumb";
import HomePage, * as homePage from "@/app/page";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { indexedPaths } from "@/lib/exams";
import * as site from "@/lib/site";
import {
  editJson,
  EXAM_ID,
  LOCKED_MARK,
  makeInventedRound,
  makeLockedRound,
  makeTempRoot,
  pageProps,
  removeDir,
  setExamsDir,
} from "./exams/helpers";

// 검색 노출(W-4b): 색인 여부, canonical, sitemap, robots, 위치 표시와 구조화 데이터.
// 잠긴 회차는 지어낸 2025년(글마다 표식이 붙었다)으로 본다. 도메인은 시험용 예약 이름이다.

const U = "https://example.test";

// 스위치만 테스트에서 여닫는다. 나머지는 실제 모듈 그대로다.
const flags = vi.hoisted(() => ({ open: null as boolean | null }));
vi.mock("@/lib/site", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/site")>();
  return {
    ...actual,
    get INDEX_QUESTION_PAGES() {
      return flags.open ?? actual.INDEX_QUESTION_PAGES;
    },
  };
});

let root = "";
let locked = "";

beforeAll(() => {
  root = makeTempRoot("search");
  locked = makeLockedRound(path.join(root, "locked"));
  // 설명에는 지문의 앞부분만 들어가고 80자에서 끊긴다. 새면 보이도록 잠긴 지문의 앞에도 표식을 붙인다.
  for (const name of ["1-1", "2-1", "2-2"]) {
    editJson(locked, `${EXAM_ID}/2025/${name}.json`, (draft) => {
      for (const question of draft.questions) question.stem = `${LOCKED_MARK} ${question.stem}`;
    });
    // 무료 문항의 지문에 적힌 `2025`(사례 속의 날짜)는 잠긴 회차에서 샌 것과 가릴 수 없어 다른 해로 바꿔 둔다.
    editJson(locked, `${EXAM_ID}/2026/${name}.json`, (draft) => {
      for (const question of draft.questions) question.stem = question.stem.replaceAll("2025", "2024");
    });
  }
});

afterAll(() => {
  removeDir(root);
});

beforeEach(() => {
  setExamsDir(locked);
  vi.stubEnv("SITE_URL", U);
});

afterEach(() => {
  flags.open = null;
  vi.unstubAllEnvs();
  setExamsDir(null);
});

const FREE = "/gongin/2026";
const SESSIONS = ["1-1", "2-1", "2-2"].map((segment) => `${FREE}/${segment}`);
/** 검색에 내는 여섯 쪽. */
const SIX = ["/", "/gongin", FREE, ...SESSIONS];
const questionPaths = () =>
  questionPage.generateStaticParams().map(({ exam, year, session, number }) => `/${exam}/${year}/${session}/${number}`);

/** 주소로 그 쪽의 메타데이터와 몸을 낸다. */
function open(address: string): { metadata: Promise<Metadata>; body: () => Promise<ReactNode> } {
  const [exam, year, session, number] = address.split("/").slice(1);
  if (exam === "") return { metadata: Promise.resolve(homePage.generateMetadata()), body: async () => <HomePage /> };
  if (year === undefined) {
    const props = pageProps({ exam });
    return { metadata: examPage.generateMetadata(props), body: () => ExamPage(props) };
  }
  if (year === "record") {
    const props = pageProps({ exam });
    return { metadata: recordPage.generateMetadata(props), body: () => RecordPage(props) };
  }
  if (session === undefined) {
    const props = pageProps({ exam, year });
    return { metadata: roundPage.generateMetadata(props), body: () => RoundPage(props) };
  }
  if (number === undefined) {
    const props = pageProps({ exam, year, session });
    return { metadata: sessionPage.generateMetadata(props), body: () => SessionPage(props) };
  }
  if (number === "cbt") {
    const props = pageProps({ exam, year, session });
    return { metadata: cbtPage.generateMetadata(props), body: () => cbtPage.default(props) };
  }
  const props = pageProps({ exam, year, session, number });
  return { metadata: questionPage.generateMetadata(props), body: () => QuestionPage(props) };
}

/** 검색 엔진이 보는 두 값. */
async function seen(address: string) {
  const { robots, alternates } = await open(address).metadata;
  return { robots, canonical: alternates?.canonical };
}
const INDEXED = (address: string) => ({ robots: undefined, canonical: `${U}${address}` });
const HIDDEN = { robots: { index: false }, canonical: undefined };

const sitemapUrls = () => sitemap().map(({ url }) => url);

interface Entry {
  "@type": string;
  position: number;
  item: { "@id": string; name: string };
}

/** 그려진 쪽의 위치 표시와 구조화 데이터. */
async function trail(address: string) {
  const container = document.createElement("div");
  container.innerHTML = renderToString(await open(address).body());
  const navs = container.querySelectorAll('nav[aria-label="위치"]');
  const items = Array.from(navs[0]?.querySelectorAll("li") ?? []);
  const scripts = Array.from(container.querySelectorAll('script[type="application/ld+json"]'));
  return {
    navs: navs.length,
    shown: items.map((item) => {
      const place = item.firstElementChild;
      return [place?.textContent, place?.getAttribute("href") ?? null];
    }),
    data: scripts.map((script) => JSON.parse(script.textContent ?? "")),
    text: container.innerHTML,
  };
}

describe("SITE_URL", () => {
  test.each([
    ["https://example.test", "https://example.test/a"],
    ["https://example.test/", "https://example.test/a"],
    ["https://www.example.test:8443", "https://www.example.test:8443/a"],
    ["", null],
  ])("%j를 받는다", (given, expected) => {
    vi.stubEnv("SITE_URL", given);
    expect(site.absoluteUrl("/a")).toBe(expected);
  });

  test("없으면 절대 주소도 없다", () => {
    vi.stubEnv("SITE_URL", undefined);
    expect(site.absoluteUrl("/")).toBeNull();
  });

  test.each([
    "http://example.test",
    "example.test",
    "https://",
    "https://example.test/a",
    "https://example.test//",
    "https://example.test?x=1",
    "https://example.test/?",
    "https://example.test#a",
    "https://a:b@example.test",
    "https://Example.test",
    "https://보기.test",
    " https://example.test",
    "https://example.test\n",
  ])("%j는 까닭을 말하며 던진다. 받은 값은 되찍지 않는다", (given) => {
    vi.stubEnv("SITE_URL", given);
    let message = "";
    try {
      homePage.generateMetadata();
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/SITE_URL이 잘못됐습니다. https:\/\/로 시작하고/);
    expect(message).not.toContain("a:b@");
  });
});

describe("색인 여부와 canonical", () => {
  test("스위치의 실제 값은 열림이다", () => {
    expect(site.INDEX_QUESTION_PAGES).toBe(true);
  });

  test("닫힘: 여섯 쪽은 자기 주소가 canonical이고, 문항 쪽·푸는 화면·잠긴 회차 쪽·기록 쪽은 noindex이며 canonical이 없다", async () => {
    flags.open = false;
    for (const address of SIX) expect([address, await seen(address)]).toEqual([address, INDEXED(address)]);
    const questions = questionPaths();
    expect(questions).toHaveLength(200);
    for (const address of [...questions, ...SESSIONS.map((session) => `${session}/cbt`), "/gongin/2025", "/gongin/record"]) {
      expect([address, await seen(address)]).toEqual([address, HIDDEN]);
    }
  });

  test("열림: 문항 쪽도 색인된다. 푸는 화면과 잠긴 회차 쪽과 기록 쪽은 그대로다", async () => {
    flags.open = true;
    for (const address of [...SIX, ...questionPaths()]) {
      expect([address, await seen(address)]).toEqual([address, INDEXED(address)]);
    }
    for (const address of [...SESSIONS.map((session) => `${session}/cbt`), "/gongin/2025", "/gongin/record"]) {
      expect([address, await seen(address)]).toEqual([address, HIDDEN]);
    }
  });

  test.each([false, true])("SITE_URL이 없으면 스위치가 %s여도 모든 쪽이 noindex다", async (switched) => {
    vi.stubEnv("SITE_URL", undefined);
    flags.open = switched;
    for (const address of [...SIX, ...questionPaths(), `${SESSIONS[0]}/cbt`, "/gongin/2025", "/gongin/record"]) {
      expect([address, await seen(address)]).toEqual([address, HIDDEN]);
    }
  });
});

describe("공유할 때의 글(og:)", () => {
  const OTHERS = [...SESSIONS.map((session) => `${session}/cbt`), "/gongin/2025", "/gongin/record"];

  /** 쪽의 제목. 사이트 이름을 붙이는 꼴(`%s | 이름`)을 쓰기 전의 것이다. */
  const ownTitle = ({ title }: Metadata) => (title as { absolute?: string }).absolute ?? title;

  test("모든 쪽에 제목·설명·사이트 이름·꼴·언어가 있고, 주소는 canonical이 있는 쪽에만 같은 글자로 있다. 그림은 없다", async () => {
    flags.open = true;
    let withUrl = 0;
    for (const address of [...SIX, ...questionPaths(), ...OTHERS]) {
      const metadata = await open(address).metadata;
      const { title, ...rest } = metadata.openGraph as Record<string, unknown>;
      expect([address, (title as { absolute?: string }).absolute ?? title]).toEqual([address, ownTitle(metadata)]);
      const canonical = metadata.alternates?.canonical;
      expect([address, rest]).toEqual([
        address,
        {
          description: metadata.description,
          siteName: site.SITE_NAME,
          type: "website",
          locale: "ko_KR",
          ...(canonical !== undefined && { url: canonical }),
        },
      ]);
      if ("url" in rest) withUrl += 1;
      // 홈의 제목은 사이트 이름 그대로다. 다른 쪽의 제목에는 이름을 붙이지 않는다.
      if (address !== "/") expect(JSON.stringify(title)).not.toContain(site.SITE_NAME);
    }
    expect(withUrl).toBe(206);
  });

  test("SITE_URL이 없으면 주소만 없다", async () => {
    vi.stubEnv("SITE_URL", undefined);
    for (const address of [...SIX, ...OTHERS]) {
      const { openGraph, description } = await open(address).metadata;
      expect([address, openGraph]).toMatchObject([address, { description, siteName: site.SITE_NAME }]);
      expect([address, "url" in (openGraph ?? {})]).toEqual([address, false]);
    }
  });
});

describe("sitemap과 robots", () => {
  test("닫힘: 여섯 주소뿐이고 canonical과 글자까지 같다. 주소 말고는 적지 않는다", async () => {
    flags.open = false;
    expect(sitemap()).toEqual(SIX.map((address) => ({ url: `${U}${address}` })));
    for (const address of SIX) expect(sitemapUrls()).toContain((await seen(address)).canonical);
  });

  test("열림: 206개이고 겹치지 않으며 잠긴 회차가 없다", () => {
    flags.open = true;
    const urls = sitemapUrls();
    expect(new Set(urls).size).toBe(206);
    expect(urls).toHaveLength(206);
    expect(new Set(urls)).toEqual(new Set([...SIX, ...questionPaths()].map((address) => `${U}${address}`)));
    expect(urls.join()).not.toContain("2025");
  });

  test("robots는 아무것도 막지 않고 sitemap의 주소를 알린다", () => {
    expect(robots()).toEqual({ rules: { userAgent: "*", allow: "/" }, sitemap: `${U}/sitemap.xml` });
  });

  test("SITE_URL이 없으면 sitemap은 비고 robots에 sitemap이 없다", () => {
    vi.stubEnv("SITE_URL", undefined);
    flags.open = true;
    expect(sitemap()).toEqual([]);
    expect(robots()).toEqual({ rules: { userAgent: "*", allow: "/" }, sitemap: undefined });
  });
});

describe("위치 표시와 구조화 데이터", () => {
  const FULL = [
    [site.SITE_NAME, "/"],
    ["공인중개사", "/gongin"],
    ["2026년 제37회", FREE],
    ["1차 1교시", SESSIONS[0]],
    ["12번", `${SESSIONS[0]}/12`],
  ];

  test.each([2, 3, 4, 5])("칸이 %i개인 쪽: 보이는 이름·순서·주소와 같은 BreadcrumbList가 하나 있다", async (length) => {
    flags.open = true;
    const expected = FULL.slice(0, length);
    const found = await trail(expected[length - 1][1]);
    expect(found.navs).toBe(1);
    // 마지막 칸은 지금 보는 쪽이라 링크가 아니다.
    expect(found.shown).toEqual(expected.map(([name, address], i) => [name, i === length - 1 ? null : address]));
    expect(found.data).toEqual([
      {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: expected.map(
          ([name, address], i): Entry => ({
            "@type": "ListItem",
            position: i + 1,
            item: { "@id": `${U}${address}`, name },
          }),
        ),
      },
    ]);
  });

  test("홈에는 위치 표시도 구조화 데이터도 없다", async () => {
    expect(await trail("/")).toMatchObject({ navs: 0, data: [] });
  });

  test("색인되지 않는 쪽에는 위치 표시만 있다", async () => {
    flags.open = false;
    for (const address of [`${SESSIONS[0]}/12`, "/gongin/2025", "/gongin/record"]) {
      expect([address, await trail(address)]).toMatchObject([address, { navs: 1, data: [] }]);
    }
    vi.stubEnv("SITE_URL", undefined);
    for (const address of SIX.slice(1)) {
      expect([address, await trail(address)]).toMatchObject([address, { navs: 1, data: [] }]);
    }
  });

  test("잠긴 회차의 글과 주소가 색인되는 쪽의 구조화 데이터와 메타데이터, sitemap에 없다", async () => {
    flags.open = true;
    const addresses = [...SIX, ...questionPaths()];
    expect(addresses).toHaveLength(206);
    expect(new Set(addresses)).toEqual(new Set(indexedPaths()));
    const leaked = new RegExp(`2025|${LOCKED_MARK}`);
    expect(JSON.stringify(sitemap())).not.toMatch(leaked);
    for (const address of addresses) {
      const { data } = await trail(address);
      expect([address, data.length]).toEqual([address, address === "/" ? 0 : 1]);
      expect(JSON.stringify([address, await open(address).metadata, data])).not.toMatch(leaked);
    }
  });

  test("이름에 `</script>`가 들어도 태그가 닫히지 않고, 읽으면 원래 이름이다", () => {
    const name = '</script><script>alert("1")</script>';
    const crumbs = [{ name, path: "/" }, { name: "공인중개사", path: "/gongin" }];
    const { container } = render(<Breadcrumb trail={crumbs} />);
    expect(container.querySelectorAll("script")).toHaveLength(1);
    const html = renderToString(<Breadcrumb trail={crumbs} />);
    expect(html.match(/<\/?script/g)).toEqual(["<script", "</script"]);
    const json = /<script[^>]*>(.*)<\/script>/.exec(html)?.[1] ?? "";
    expect(json).not.toContain("<");
    expect(json).toContain("\\u003c/script>");
    expect(JSON.parse(json).itemListElement[0].item.name).toBe(name);
  });
});

test("제목과 설명: 색인되는 여섯 쪽과 문항 쪽 200개가 저마다 하나뿐이고 설명은 80자 이하다", async () => {
  const all = await Promise.all([...SIX, ...questionPaths()].map((address) => open(address).metadata));
  expect(all).toHaveLength(206);
  expect(new Set(all.map(({ title }) => JSON.stringify(title))).size).toBe(206);
  expect(new Set(all.map(({ description }) => description)).size).toBe(206);
  for (const { description } of all) {
    expect(description).toMatch(/[가-힣]/);
    expect(description?.length).toBeLessThanOrEqual(80);
  }
  expect((await open("/").metadata).description).not.toMatch(/해설|기록|오답노트|이용권|준비 중|예정/);
});

test("교시 이름을 쓰지 않는 해: 주소가 다섯이고 위치 표시와 구조화 데이터에 `1교시`가 없다", async () => {
  flags.open = false;
  setExamsDir(makeInventedRound(path.join(root, "2016")));
  const paths = ["/", `/${EXAM_ID}`, "/gongin/2016", "/gongin/2016/1-1", "/gongin/2016/2-1"];
  expect(indexedPaths()).toEqual(paths);
  expect(sitemapUrls()).toEqual(paths.map((address) => `${U}${address}`));
  for (const [address, name] of [[paths[3], "1차"], [paths[4], "2차"]]) {
    const { shown, data, text } = await trail(address);
    expect(shown.at(-1)).toEqual([name, null]);
    expect(data[0].itemListElement.at(-1).item).toEqual({ "@id": `${U}${address}`, name });
    expect(text).not.toContain("1교시");
  }
});
