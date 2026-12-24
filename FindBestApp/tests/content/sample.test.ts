// @vitest-environment node
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { validateSessionFile } from "@/lib/content";
import type { BoxItem, SessionFile } from "@/lib/content";
import {
  getAt,
  PILOT_PATH,
  pilotTexts,
  readJson,
  ROOT,
  SAMPLE_PATH,
  sampleDraft,
  setAt,
  textSlotPaths,
} from "./helpers";

// 정식 형식 표본 S′가 V-4 표본 P의 구조를 그대로 옮겼고, 글은 P의 글에 치환 여섯(C-2b 수용 기준 2)을
// 적용한 것과 같은지 본다. P는 측정 기록이라 좁은 틈을 띄어 둔 그대로다.

/**
 * 치환 여섯을 차례로 적용한다.
 * ① `(\d) %` → `\1%` ② `(\d) m<sup>` → `\1m<sup>` ③ `</sup> (?=[가-힣])` → `</sup>`
 * ④ `기호 (\d)` → `기호\1` ⑤ ` ~ ` → `~` ⑥ 수식 안에서 `(\d),(?=\d)` → `\1{,}`
 * 표본을 만든 스크립트(저장소 밖)와 따로 썼다. 같은 실수를 베끼지 않았는지는 아래 "손으로 적은 글"이 본다.
 */
function applySixSubstitutions(text: string): string {
  const outsideRules = text
    .replace(/(\d) %/g, (_all, digit: string) => `${digit}%`)
    .replace(/(\d) m<sup>/g, (_all, digit: string) => `${digit}m<sup>`)
    .replace(/<\/sup> (?=[가-힣])/g, "</sup>")
    .replace(/기호 (\d)/g, (_all, digit: string) => `기호${digit}`)
    .replaceAll(" ~ ", "~");
  // P의 글에서 `$`는 수식을 여닫는 데만 쓰이므로, `$`로 가르면 홀수째 토막이 수식 안이다.
  return outsideRules
    .split("$")
    .map((part, i) => (i % 2 === 1 ? part.replace(/(\d),(?=\d)/g, (_all, d: string) => `${d}{,}`) : part))
    .join("$");
}

interface PilotBlock {
  type: "text" | "table";
  text?: string;
  rows?: string[][];
}
interface PilotQuestion {
  number: number;
  page: number;
  stem: string;
  box: PilotBlock[] | null;
  choices: string[];
}

const pilot = readJson(PILOT_PATH) as { questions: PilotQuestion[] };

function loadSample(): SessionFile {
  const result = validateSessionFile(readJson(SAMPLE_PATH));
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}
const sample = loadSample();

function sha256(file: string): string {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

test("content/pilot의 두 파일은 바뀌지 않았다", () => {
  expect(sha256(path.join(ROOT, "content", "pilot", "gongin-2024-s1.json"))).toBe(
    "c23a2568bb32d0ed26ac1031a4f9e71ad471c7852dda6e8961334d3620850497",
  );
  expect(sha256(PILOT_PATH)).toBe(
    "1464534bba11bb8c3551623ef68d1d39a74b3ddf42e2c88848a1518df2b9777c",
  );
});

test("S의 머리 값", () => {
  const { questions, note, ...head } = sample;
  expect(questions.length).toBeGreaterThan(0);
  expect(head).toEqual({
    kind: "session",
    schemaVersion: 1,
    exam: { id: "gongin", name: "공인중개사", year: 2026, round: 37, publisher: "한국산업인력공단" },
    session: { stage: 1, period: 1, form: null },
    source: {
      artlSeq: 5281124,
      download: "2026년 제37회 공인중개사 시험문제지.zip",
      sha256: "0d7239f615045e20481cb97af2671d1285cf9e99b5cbf7793fca17b8805da841",
      pdf: "2026년 제37회 공인중개사 1차 1교시 문제지.pdf",
      pageCount: 12,
    },
    method: "image",
    complete: false,
    subjects: [
      { name: "부동산학개론", from: 1, to: 40 },
      { name: "민법 및 민사특별법 중 부동산 중개에 관련되는 규정", from: 41, to: 80 },
    ],
  });
  expect(note).toContain("콘텐츠가 아니다");
});

test("S의 문항은 19개이고 번호는 1~9, 31~40이다", () => {
  expect(sample.questions.map((question) => question.number)).toEqual([
    1, 2, 3, 4, 5, 6, 7, 8, 9, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40,
  ]);
  expect(pilot.questions).toHaveLength(19);
});

describe.each(sample.questions.map((question, index) => ({ question, index })))(
  "S의 $question.number번",
  ({ question, index }) => {
    const source = pilot.questions[index];

    test("number·page가 P와 같고 verification은 none이다", () => {
      expect(question.number).toBe(source.number);
      expect(question.page).toBe(source.page);
      expect(question.verification).toBe("none");
    });

    test("stem·choices가 P에 치환 여섯을 적용한 것과 문자열까지 같다", () => {
      expect(question.stem).toBe(applySixSubstitutions(source.stem));
      expect(question.choices).toEqual(source.choices.map(applySixSubstitutions));
    });

    test("blocks가 P의 box와 개수·순서가 같고, 글은 P에 치환 여섯을 적용한 것과 같다", () => {
      if (source.box === null) {
        expect(question.blocks).toEqual([]);
        return;
      }
      expect(question.blocks).toHaveLength(1);
      const box = question.blocks[0];
      expect(box.type).toBe("box");
      if (box.type !== "box") return;
      expect(box.items).toHaveLength(source.box.length);
      box.items.forEach((item, i) => {
        const from = source.box![i];
        expect(item.type).toBe(from.type);
        if (item.type === "text") {
          expect(item.text).toBe(applySixSubstitutions(from.text!));
        } else {
          expect(item.rows.map((row) => row.map((cell) => cell.text))).toEqual(
            from.rows!.map((row) => row.map(applySixSubstitutions)),
          );
        }
      });
    });
  },
);

describe("S′의 글 자리 175개와 P의 글 175개", () => {
  const draft = sampleDraft();
  const paths = textSlotPaths(draft);
  const after = paths.map((path) => getAt(draft, path) as string);
  const before = pilotTexts();

  function count(text: string, needle: string): number {
    return text.split(needle).length - 1;
  }

  test("둘 다 175개이고, 읽는 순서대로 P에 치환 여섯을 적용한 것과 모두 같다", () => {
    expect(paths).toHaveLength(175);
    expect(before).toHaveLength(175);
    expect(after).toEqual(before.map(applySixSubstitutions));
  });

  test("바뀐 글은 23개이고 자리는 아래와 같다", () => {
    const changed = paths.filter((_path, i) => after[i] !== before[i]);
    expect(changed).toEqual([
      "questions[2].blocks[0].items[1].text",
      "questions[9].stem",
      "questions[9].blocks[0].items[1].text",
      "questions[9].blocks[0].items[2].text",
      "questions[10].stem",
      "questions[10].blocks[0].items[0].text",
      "questions[10].blocks[0].items[1].text",
      "questions[11].stem",
      "questions[11].choices[0]",
      "questions[11].choices[1]",
      "questions[11].choices[2]",
      "questions[11].choices[3]",
      "questions[11].choices[4]",
      "questions[17].blocks[0].items[1].text",
      "questions[17].blocks[0].items[2].text",
      "questions[17].blocks[0].items[3].text",
      "questions[18].blocks[0].items[4].text",
      "questions[18].blocks[0].items[8].text",
      "questions[18].blocks[0].items[9].text",
      "questions[18].blocks[0].items[10].text",
      "questions[18].blocks[0].items[11].text",
      "questions[18].blocks[0].items[12].text",
      "questions[18].blocks[0].items[13].text",
    ]);
  });

  test("공백(U+0020)이 28개 줄었고 {,}가 10곳 생겼다. 그 밖의 글자는 그대로다", () => {
    const spaces = (texts: string[]) => texts.reduce((sum, text) => sum + count(text, " "), 0);
    const commas = (texts: string[]) => texts.reduce((sum, text) => sum + count(text, "{,}"), 0);
    expect(spaces(before) - spaces(after)).toBe(28);
    expect(commas(before)).toBe(0);
    expect(commas(after)).toBe(10);
    // 공백을 모두 빼고 {,}를 맨 쉼표로 되돌리면 P와 같다(글자를 바꾸거나 빠뜨린 곳이 없다).
    const strip = (text: string) => text.replaceAll("{,}", ",").replaceAll(" ", "");
    expect(after.map(strip)).toEqual(before.map(strip));
  });

  // 치환을 거치지 않고 손으로 적은 기대값. 위 테스트의 치환과 표본을 만든 스크립트가 같은 실수를 했다면 여기서 걸린다.
  test.each([
    [
      "questions[2].blocks[0].items[1].text",
      "○ 2층부터 4층까지의 3개 층을 주택으로 쓰며, 주택으로 쓰는 바닥면적의 합계는 660m<sup>2</sup>임",
    ],
    ["questions[9].blocks[0].items[2].text", "○ 영업비용: 유효총소득의 30%"],
    [
      "questions[10].stem",
      "전년도에 A회사는 임대면적 1,200m<sup>2</sup>의 매장을 비율임대차(percentage lease)방식으로 임차하였다. 계약 내용에 따르면, 매출액이 손익분기점 매출액 이하인 경우 기본임대료만 지급하고, 이를 초과하는 매출액에 대해서는 5%의 요율을 적용한 추가임대료를 기본임대료에 가산하도록 하였다. 전년도 연임대료로 총 18,000만원을 지급하였다면, 위 계약 내용에 따른 손익분기점 매출액은 임대면적 m<sup>2</sup>당 얼마인가?(단, 연간 기준이며, 주어진 조건에 한함)",
    ],
    ["questions[10].blocks[0].items[1].text", "○ 전년도 기본임대료: 임대면적 m<sup>2</sup>당 10만원"],
    [
      "questions[11].choices[1]",
      "$\\frac{0.05/12}{(1+0.05/12)^{12\\times 10}-1}\\times \\frac{100{,}000{,}000}{1+0.05/12}$",
    ],
    [
      "questions[11].choices[4]",
      "$\\frac{1}{(1+0.05/12)^{12\\times 10}}\\times 100{,}000{,}000$",
    ],
    ["questions[17].blocks[0].items[3].text", "○ 환원율: 9%"],
    ["questions[18].blocks[0].items[4].text", "- 이용상황, 지목, 면적: 상업용, 대, 240m<sup>2</sup>"],
    ["questions[18].blocks[0].items[10].text", "- 거래시점(기호1, 2): 2026.06.01."],
    [
      "questions[18].blocks[0].items[11].text",
      "○ 지가변동률(A시 B구, 2026.06.01.~2026.10.31.): 상업지역 6% 상승, 주거지역 5% 상승",
    ],
    [
      "questions[18].blocks[0].items[13].text",
      "○ 개별요인: 대상토지는 거래사례 기호1에 비해 8% 우세하며, 거래사례 기호2에 비해 5% 우세함",
    ],
  ])("손으로 적은 글: %s", (path, expected) => {
    expect(getAt(draft, path)).toBe(expected);
  });

  test("바뀌지 않은 글의 예: 글 사이의 쉼표, 진짜 띄어쓰기, 표 칸의 숫자는 그대로다", () => {
    // 32번 지문의 `18,000만원`은 수식 밖이라 맨 쉼표다(위 손으로 적은 글). 40번 표 칸도 수식이 아니다.
    expect(getAt(draft, "questions[18].blocks[0].items[7].rows[1][4].text")).toBe("500,000,000");
    expect(getAt(draft, "questions[18].blocks[0].items[7].rows[0][3].text")).toBe(
      "면적(m<sup>2</sup>)",
    );
    expect(getAt(draft, "questions[9].stem")).toContain("차이(ㄱ - ㄴ)는 얼마인가?(단, ");
  });
});

// 글 자리와 note를 비운 S′의 뼈대. C-2b는 글과 note만 고쳤으므로, C-2a가 커밋한 S(커밋 3d721f4)에서
// 같은 방법으로 낸 값과 같아야 한다. 아래 값은 그 커밋의 파일에서 낸 것이다.
test("글 자리와 note 말고는 C-2a의 S와 값이 같다(뼈대의 SHA-256)", () => {
  const draft = sampleDraft();
  delete draft.note;
  for (const path of textSlotPaths(draft)) setAt(draft, path, "");
  expect(createHash("sha256").update(JSON.stringify(draft)).digest("hex")).toBe(
    "b184a68f035279426d87334315df5f6194d678a7504faab05a235ad8f6121668",
  );
});

test("P에서 box가 없는 문항과 있는 문항, 항목 수", () => {
  const withoutBox = pilot.questions.filter((q) => q.box === null).map((q) => q.number);
  expect(withoutBox).toEqual([5, 7, 8, 9, 33, 36, 37, 38]);
  const counts = Object.fromEntries(
    sample.questions
      .filter((question) => question.blocks.length > 0)
      .map((question) => {
        const box = question.blocks[0];
        return [question.number, box.type === "box" ? box.items.length : -1];
      }),
  );
  expect(counts).toEqual({ 1: 2, 2: 5, 3: 3, 4: 2, 6: 4, 31: 5, 32: 2, 34: 4, 35: 1, 39: 4, 40: 15 });
});

function boxItems(number: number): BoxItem[] {
  const question = sample.questions.find((candidate) => candidate.number === number);
  const box = question?.blocks[0];
  if (box?.type !== "box") throw new Error(`${number}번에 글상자가 없다`);
  return box.items;
}

test("40번 글상자의 level과 표", () => {
  const items = boxItems(40);
  expect(items.map((item) => item.level)).toEqual([0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0]);
  expect(items.map((item) => item.type).indexOf("table")).toBe(7);

  const table = items[7];
  if (table.type !== "table") throw new Error("items[7]이 표가 아니다");
  expect(table.headerRows).toBe(1);
  expect(table.headerCols).toBe(0);
  expect(table.rows).toHaveLength(3);
  for (const row of table.rows) {
    expect(row).toHaveLength(5);
    for (const cell of row) expect(Object.keys(cell)).toEqual(["text"]);
  }
});

test("40번이 아닌 문항의 글상자 항목은 level이 모두 0이다", () => {
  for (const question of sample.questions) {
    if (question.number === 40) continue;
    for (const block of question.blocks) {
      if (block.type !== "box") throw new Error(`${question.number}번에 글상자가 아닌 블록이 있다`);
      for (const item of block.items) expect(item.level).toBe(0);
    }
  }
});
