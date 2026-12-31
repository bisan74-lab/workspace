// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { questionId, validateSessionFile } from "@/lib/content";
import type { ContentError, SessionFile } from "@/lib/content";
import {
  type Draft,
  footnote,
  footnoteTable,
  getAt,
  MUTATIONS,
  readJson,
  runScript,
  SAMPLE_PATH,
  sampleDraft,
  setAt,
  textSlotPaths,
} from "./helpers";

function errorsOf(data: unknown): ContentError[] {
  const result = validateSessionFile(data);
  return result.ok ? [] : result.errors;
}

function pathsOf(data: unknown): string[] {
  return errorsOf(data).map((error) => error.path);
}

/** 지어낸 작은 교시 파일(1~2번). 2026년 문제지에 실제 예가 없는 구조를 시험할 때 쓴다. */
function tiny(change?: (draft: Draft) => void): Draft {
  const draft: Draft = {
    kind: "session",
    schemaVersion: 1,
    exam: { id: "sample", name: "지어낸 시험", year: 2026, round: 1, publisher: "지어낸 곳" },
    session: { stage: 1, period: 1, form: null },
    source: {
      artlSeq: 1,
      download: "지어낸.zip",
      sha256: "0".repeat(64),
      pdf: "지어낸.pdf",
      pageCount: 2,
    },
    method: "text",
    complete: true,
    subjects: [{ name: "지어낸 과목", from: 1, to: 2 }],
    questions: [1, 2].map((number) => ({
      number,
      page: number,
      verification: "independent",
      stem: "지어낸 지문",
      blocks: [],
      choices: ["가", "나", "다", "라", "마"],
    })),
  };
  change?.(draft);
  return draft;
}

function cells(...texts: string[]): { text: string }[] {
  return texts.map((text) => ({ text }));
}

/** 지어낸 파일의 1번에 글상자 밖의 표 하나를 넣는다. */
function withTable(table: Draft): Draft {
  return tiny((d) => {
    d.questions[0].blocks = [{ type: "table", headerRows: 0, headerCols: 0, ...table }];
  });
}

/** 지어낸 파일의 1번에 글상자 하나를 넣는다. */
function withBox(items: Draft[]): Draft {
  return tiny((d) => {
    d.questions[0].blocks = [{ type: "box", items }];
  });
}

function text(level: number, value = "글"): Draft {
  return { type: "text", level, text: value };
}

describe("validateSessionFile: 표본 S", () => {
  test("S는 통과하고, ok로 좁히면 SessionFile로 읽힌다", () => {
    const result = validateSessionFile(readJson(SAMPLE_PATH));
    expect(result.ok).toBe(true);
    if (result.ok) {
      const file: SessionFile = result.value;
      const stem: string = result.value.questions[0].stem;
      expect(stem).toBe("토지에 관한 용어이다. ( )에 들어갈 내용으로 옳은 것은?");
      expect(file.questions).toHaveLength(19);
    }
  });

  test("questionId는 S의 머리 값과 40으로 gongin-2026-1-1-40을 만든다", () => {
    const result = validateSessionFile(readJson(SAMPLE_PATH));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(questionId(result.value, 40)).toBe("gongin-2026-1-1-40");
      const { exam, session } = result.value;
      expect(questionId({ exam, session }, 40)).toBe("gongin-2026-1-1-40");
    }
    expect(
      questionId({ exam: { id: "gongin", year: 2026 }, session: { stage: 2, period: 2 } }, 12),
    ).toBe("gongin-2026-2-2-12");
  });
});

describe("validateSessionFile: 어긋난 사본(수용 기준 19의 표)", () => {
  const original = sampleDraft();

  test.each(MUTATIONS)("$row. $what", (mutation) => {
    const draft = sampleDraft();
    mutation.apply(draft);
    expect(draft).not.toEqual(original);

    const result = validateSessionFile(draft);
    expect(result.ok).toBe(false);
    const errors = result.ok ? [] : result.errors;

    for (const wanted of mutation.paths) {
      const hits = errors.filter((error) =>
        mutation.prefix ? error.path.startsWith(wanted) : error.path === wanted,
      );
      expect(hits, `${wanted} 오류가 없다: ${JSON.stringify(errors)}`).not.toHaveLength(0);
      for (const piece of mutation.includes ?? []) {
        expect(hits.some((error) => error.message.includes(piece))).toBe(true);
      }
    }

    for (const error of errors) {
      // 메시지는 한국어다.
      expect(error.message).toMatch(/[가-힣]/);
      // 문항 안에서 난 오류는 메시지에 그 문항 번호가 들어 있다.
      const inQuestion = /^questions\[(\d+)\]/.exec(error.path);
      if (inQuestion) {
        const number = draft.questions[Number(inQuestion[1])].number;
        expect(error.message).toContain(`${number}번`);
      }
    }
  });

  test("26번째 줄은 오류가 2개 이상이다(첫 오류에서 멈추지 않는다)", () => {
    const draft = sampleDraft();
    MUTATIONS[25].apply(draft);
    expect(errorsOf(draft).length).toBeGreaterThanOrEqual(2);
  });

  test("표는 26줄이고 줄 번호가 1~26이다", () => {
    expect(MUTATIONS.map((mutation) => mutation.row)).toEqual(
      Array.from({ length: 26 }, (_, i) => i + 1),
    );
  });
});

describe("validateSessionFile: 맨 위", () => {
  test("지어낸 작은 파일은 통과한다(complete: true, 모든 번호가 있음)", () => {
    expect(errorsOf(tiny())).toEqual([]);
  });

  test.each([[null], [[]], ["글"], [1]])("객체가 아닌 값 %j", (value) => {
    const result = validateSessionFile(value);
    expect(result.ok).toBe(false);
    expect(pathsOf(value)).toEqual(["(맨 위)"]);
  });

  test("빈 객체는 필요한 키 9개가 모두 없다고 나온다", () => {
    expect(pathsOf({})).toEqual([
      "kind",
      "schemaVersion",
      "exam",
      "session",
      "source",
      "method",
      "complete",
      "subjects",
      "questions",
    ]);
  });

  test("note는 없어도 되고, 있으면 문자열이다", () => {
    expect(errorsOf(tiny((d) => (d.note = "메모")))).toEqual([]);
    expect(pathsOf(tiny((d) => (d.note = 1)))).toEqual(["note"]);
  });

  test.each<[string, (d: Draft) => void, string]>([
    ["kind", (d) => (d.kind = "answers"), "kind"],
    ["exam.id 대문자", (d) => (d.exam.id = "Gongin"), "exam.id"],
    ["exam.id 숫자로 시작", (d) => (d.exam.id = "1a"), "exam.id"],
    ["exam.year 0", (d) => (d.exam.year = 0), "exam.year"],
    ["exam.round 소수", (d) => (d.exam.round = 1.5), "exam.round"],
    ["exam.name 빈 글", (d) => (d.exam.name = ""), "exam.name"],
    ["exam의 모르는 키", (d) => (d.exam.subject = "x"), "exam.subject"],
    ["session.stage 0", (d) => (d.session.stage = 0), "session.stage"],
    ["session.period 문자열", (d) => (d.session.period = "1"), "session.period"],
    ["session.form 없음", (d) => delete d.session.form, "session.form"],
    ["source.artlSeq 문자열", (d) => (d.source.artlSeq = "5281124"), "source.artlSeq"],
    ["source.sha256 대문자", (d) => (d.source.sha256 = "A".repeat(64)), "source.sha256"],
    ["source.pageCount 0", (d) => (d.source.pageCount = 0), "source.pageCount"],
    ["method", (d) => (d.method = "ocr"), "method"],
    ["complete 문자열", (d) => (d.complete = "true"), "complete"],
    ["subjects 빈 배열", (d) => (d.subjects = []), "subjects"],
    ["첫 과목의 from이 2", (d) => (d.subjects[0].from = 2), "subjects[0].from"],
    ["to가 0", (d) => (d.subjects[0].to = 0), "subjects[0].to"],
    [
      "from > to",
      (d) =>
        (d.subjects = [
          { name: "가", from: 1, to: 1 },
          { name: "나", from: 2, to: 1 },
        ]),
      "subjects[1].to",
    ],
    [
      "과목 사이에 번호가 빈다",
      (d) =>
        (d.subjects = [
          { name: "가", from: 1, to: 1 },
          { name: "나", from: 3, to: 3 },
        ]),
      "subjects[1].from",
    ],
    ["questions가 배열이 아님", (d) => (d.questions = {}), "questions"],
  ])("%s", (_name, change, path) => {
    expect(pathsOf(tiny(change))).toContain(path);
  });

  test('form은 "A", "B", null을 받는다', () => {
    expect(errorsOf(tiny((d) => (d.session.form = "A")))).toEqual([]);
    expect(errorsOf(tiny((d) => (d.session.form = "B")))).toEqual([]);
    expect(errorsOf(tiny((d) => (d.session.form = null)))).toEqual([]);
  });
});

describe("validateSessionFile: 문항", () => {
  test("번호가 거꾸로면 뒤 문항의 number가 걸린다", () => {
    const draft = tiny((d) => d.questions.reverse());
    expect(pathsOf(draft)).toEqual(["questions[1].number"]);
  });

  test("complete가 false이면 빠진 번호가 있어도 된다", () => {
    const draft = tiny((d) => {
      d.complete = false;
      d.questions.pop();
    });
    expect(errorsOf(draft)).toEqual([]);
  });

  test("complete가 true이면 빠진 번호의 개수가 나온다", () => {
    const draft = tiny((d) => d.questions.pop());
    const errors = errorsOf(draft);
    expect(errors.map((error) => error.path)).toEqual(["questions"]);
    expect(errors[0].message).toContain("1개");
  });

  test("questions가 비어 있어도 complete가 false이면 통과한다", () => {
    const draft = tiny((d) => {
      d.complete = false;
      d.questions = [];
    });
    expect(errorsOf(draft)).toEqual([]);
  });

  test("지문 머리의 문항 번호는 오류다. 번호로 시작하는 수는 아니다", () => {
    expect(pathsOf(tiny((d) => (d.questions[0].stem = "1. 지어낸 지문")))).toEqual([
      "questions[0].stem",
    ]);
    expect(errorsOf(tiny((d) => (d.questions[0].stem = "1.5배가 되는 것은?")))).toEqual([]);
    expect(errorsOf(tiny((d) => (d.questions[0].stem = "1개 동의 건축물은?")))).toEqual([]);
  });

  test("보기 머리의 보기 표식은 오류다. 글 가운데의 원문자는 아니다", () => {
    expect(pathsOf(tiny((d) => (d.questions[0].choices[2] = "③ 다")))).toEqual([
      "questions[0].choices[2]",
    ]);
    expect(errorsOf(tiny((d) => (d.questions[0].choices[2] = "제1항 ①에 따른다")))).toEqual([]);
  });

  test("보기가 6개여도, 빈 보기가 있어도 오류다", () => {
    expect(pathsOf(tiny((d) => d.questions[0].choices.push("바")))).toEqual(["questions[0].choices"]);
    expect(pathsOf(tiny((d) => (d.questions[0].choices[4] = "")))).toEqual([
      "questions[0].choices[4]",
    ]);
  });

  test("번호를 알 수 없는 문항도 조용히 넘기지 않는다", () => {
    const errors = errorsOf(tiny((d) => (d.questions[0].number = "1")));
    expect(errors.map((error) => error.path)).toContain("questions[0].number");
  });

  test("blocks가 없거나 배열이 아니면 오류다", () => {
    expect(pathsOf(tiny((d) => delete d.questions[0].blocks))).toEqual(["questions[0].blocks"]);
    expect(pathsOf(tiny((d) => (d.questions[0].blocks = null)))).toEqual(["questions[0].blocks"]);
  });

  test("문항 blocks에 글 블록은 없다(2026년에 글 블록이 필요한 구조가 없다)", () => {
    const draft = tiny((d) => (d.questions[0].blocks = [{ type: "text", text: "가" }]));
    expect(pathsOf(draft)).toEqual(["questions[0].blocks[0].type"]);
  });
});

describe("validateSessionFile: 글상자", () => {
  test("level은 한 번에 한 단씩만 깊어지고, 얕아지는 것은 몇 단이든 된다", () => {
    expect(errorsOf(withBox([text(0), text(1), text(2), text(2), text(0), text(1)]))).toEqual([]);
  });

  test("글상자가 level 1 이상인 항목으로 끝나도 된다", () => {
    expect(errorsOf(withBox([text(0), text(1), text(2)]))).toEqual([]);
  });

  test("level이 두 단을 건너뛰면 그 항목이 걸린다", () => {
    expect(pathsOf(withBox([text(0), text(2), text(3)]))).toEqual([
      "questions[0].blocks[0].items[1].level",
    ]);
  });

  test("level은 0 이상 정수다", () => {
    expect(pathsOf(withBox([text(0), text(-1)]))).toEqual(["questions[0].blocks[0].items[1].level"]);
    expect(pathsOf(withBox([text(0), text(0.5)]))).toEqual([
      "questions[0].blocks[0].items[1].level",
    ]);
  });

  test("글 항목의 글은 비어 있으면 안 된다", () => {
    expect(pathsOf(withBox([text(0, "")]))).toEqual(["questions[0].blocks[0].items[0].text"]);
  });

  test("글 항목 안의 글 문법도 본다", () => {
    expect(pathsOf(withBox([text(0, "면적 m<sup>2")]))).toEqual([
      "questions[0].blocks[0].items[0].text",
    ]);
  });

  test("항목의 type이 다르거나 없으면 오류다", () => {
    expect(pathsOf(withBox([{ type: "box", items: [] }]))).toEqual([
      "questions[0].blocks[0].items[0].type",
    ]);
    expect(pathsOf(withBox([{ level: 0, text: "글" }]))).toEqual([
      "questions[0].blocks[0].items[0].type",
    ]);
  });

  test("글상자의 첫 항목이 표여도 된다. 표 항목에도 level이 있어야 한다", () => {
    const table = { type: "table", headerRows: 1, headerCols: 1, rows: [cells("", "가"), cells("나", "다")] };
    expect(errorsOf(withBox([{ ...table, level: 0 }, text(0)]))).toEqual([]);
    expect(pathsOf(withBox([table, text(0)]))).toEqual(["questions[0].blocks[0].items[0].level"]);
  });
});

describe("validateSessionFile: 표(병합 칸과 글상자 밖의 표는 2026년에 실제 예가 없어 지어낸 자료다)", () => {
  const T = "questions[0].blocks[0]";

  test("글상자 밖의 표", () => {
    expect(
      errorsOf(withTable({ headerRows: 1, headerCols: 1, rows: [cells("", "가"), cells("나", "다")] })),
    ).toEqual([]);
  });

  test("글상자 밖의 표에는 level이 없다", () => {
    expect(pathsOf(withTable({ level: 0, rows: [cells("가")] }))).toEqual([`${T}.level`]);
  });

  test("가로로 합친 칸", () => {
    const rows = [[{ text: "머리", colSpan: 2 }], cells("가", "나")];
    expect(errorsOf(withTable({ rows }))).toEqual([]);
  });

  test("세로로 합친 칸: 아래 행은 그만큼 칸이 적다", () => {
    const rows = [[{ text: "이름", rowSpan: 2 }, { text: "가" }], cells("나")];
    expect(errorsOf(withTable({ rows }))).toEqual([]);
  });

  test("가로·세로로 함께 합친 칸", () => {
    const rows = [
      [{ text: "모서리", colSpan: 2, rowSpan: 2 }, { text: "가" }],
      cells("나"),
      cells("다", "라", "마"),
    ];
    expect(errorsOf(withTable({ rows, headerRows: 2, headerCols: 3 }))).toEqual([]);
  });

  test("세로로 합쳤는데 아래 행의 칸을 줄이지 않으면 너비가 어긋난다", () => {
    const rows = [[{ text: "이름", rowSpan: 2 }, { text: "가" }], cells("나", "다")];
    const errors = errorsOf(withTable({ rows }));
    expect(errors.map((error) => error.path)).toEqual([`${T}.rows`]);
    expect(errors[0].message).toContain("2, 3");
  });

  test("표의 끝을 넘는 rowSpan", () => {
    const rows = [cells("가", "나"), [{ text: "다", rowSpan: 2 }, { text: "라" }]];
    expect(pathsOf(withTable({ rows }))).toEqual([`${T}.rows[1][0].rowSpan`]);
  });

  test("colSpan·rowSpan은 2 이상 정수다", () => {
    expect(pathsOf(withTable({ rows: [[{ text: "가", colSpan: 1 }]] }))).toEqual([
      `${T}.rows[0][0].colSpan`,
    ]);
    expect(pathsOf(withTable({ rows: [[{ text: "가", rowSpan: "2" }]] }))).toEqual([
      `${T}.rows[0][0].rowSpan`,
    ]);
  });

  test("colSpan이 아주 커도 검사가 끝난다", () => {
    const rows = [[{ text: "가", colSpan: 9_000_000_000_000 }], cells("나")];
    expect(pathsOf(withTable({ rows }))).toEqual([`${T}.rows`]);
  });

  test("칸에는 text가 있어야 하고 모르는 키는 오류다", () => {
    expect(pathsOf(withTable({ rows: [[{}]] }))).toEqual([`${T}.rows[0][0].text`]);
    expect(pathsOf(withTable({ rows: [[{ text: "가", align: "center" }]] }))).toEqual([
      `${T}.rows[0][0].align`,
    ]);
    expect(pathsOf(withTable({ rows: [["가"]] }))).toEqual([`${T}.rows[0][0]`]);
  });

  test("칸의 글은 비어도 되지만 글 문법은 본다", () => {
    expect(errorsOf(withTable({ rows: [cells("", "")] }))).toEqual([]);
    expect(pathsOf(withTable({ rows: [cells("$x")] }))).toEqual([`${T}.rows[0][0].text`]);
  });

  test("rows는 1행 이상, 행마다 1칸 이상이다", () => {
    expect(pathsOf(withTable({ rows: [] }))).toEqual([`${T}.rows`]);
    expect(pathsOf(withTable({ rows: [cells("가"), []] }))).toEqual([`${T}.rows[1]`]);
  });

  test("headerRows는 0 ~ 행 수, headerCols는 0 ~ 열 수다", () => {
    const rows = [cells("가", "나", "다"), cells("라", "마", "바")];
    expect(errorsOf(withTable({ rows, headerRows: 2, headerCols: 3 }))).toEqual([]);
    expect(pathsOf(withTable({ rows, headerRows: 3 }))).toEqual([`${T}.headerRows`]);
    expect(pathsOf(withTable({ rows, headerCols: 4 }))).toEqual([`${T}.headerCols`]);
    expect(pathsOf(withTable({ rows, headerRows: -1 }))).toEqual([`${T}.headerRows`]);
  });

  test("headerRows·headerCols는 생략하지 못한다", () => {
    const draft = tiny((d) => (d.questions[0].blocks = [{ type: "table", rows: [cells("가")] }]));
    expect(pathsOf(draft)).toEqual([`${T}.headerRows`, `${T}.headerCols`]);
  });
});

describe("validateSessionFile: 과목 안내(subjects[i].notice)", () => {
  const withNotice = (notice: unknown) => tiny((d) => (d.subjects[0].notice = notice));

  test("없어도 있어도 통과한다. 머리의 ※와 태그를 그대로 둔다", () => {
    expect(pathsOf(tiny())).toEqual([]);
    expect(pathsOf(withNotice("※ 창고는 모두 <u>비어 있고</u> 값은 원 단위다."))).toEqual([]);
  });

  test.each<[string, unknown, RegExp]>([
    ["빈 글", "", /비어 있으면 안 됩니다/],
    ["글이 아닌 값(null)", null, /글\(문자열\)이어야 합니다/],
    ["글이 아닌 값(배열)", ["※ 창고"], /글\(문자열\)이어야 합니다/],
    ["글 규칙: 줄바꿈", "※ 창고는\n비어 있다", /글 규칙에 어긋납니다: 공백은/],
    ["글 규칙: 끝의 공백", "※ 창고는 비어 있다 ", /글 규칙에 어긋납니다/],
    ["글 규칙: 가운뎃점", "※ 창고ㆍ가게", /글 규칙에 어긋납니다: 가운뎃점/],
    ["글 문법", "※ <u>창고", /글 문법에 어긋납니다/],
  ])("%s: subjects[0].notice와 함께 오류다", (_name, notice, message) => {
    const result = validateSessionFile(withNotice(notice));
    if (result.ok) throw new Error("통과했다");
    expect(result.errors.map(({ path }) => path)).toEqual(["subjects[0].notice"]);
    expect(result.errors[0].message).toMatch(message);
  });
});

describe("validateSessionFile: 글 규칙을 끄는 옵션(두 옮김을 견줄 때 쓴다)", () => {
  const violating = () => {
    const draft = sampleDraft();
    draft.questions[0].stem = "60 %를 사용ㆍ수익";
    draft.questions[0].blocks[0].items[0].text = "ㅇ 동그라미를 한글로 적음";
    draft.questions[18].blocks[0].items[7].rows[1][1].text = "C동  320번지";
    draft.subjects[0].name = "부동산학개론 ";
    return draft;
  };

  test("기본은 글 규칙을 본다", () => {
    expect(new Set(pathsOf(violating()))).toEqual(
      new Set([
        "questions[0].stem",
        "questions[0].blocks[0].items[0].text",
        "questions[18].blocks[0].items[7].rows[1][1].text",
        "subjects[0].name",
      ]),
    );
  });

  test("textRules: false이면 글 규칙에만 어긋난 파일이 통과한다", () => {
    const draft = violating();
    const result = validateSessionFile(draft, { textRules: false });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(draft);
  });

  test("textRules: false여도 구조와 글 문법은 본다", () => {
    const draft = violating();
    draft.questions[0].choices.pop();
    draft.questions[1].stem = "짝이 없는 $";
    draft.questions[2].stem = "① 보기 표식이 아닌 지문";
    draft.questions[2].choices[0] = "① 보기 표식";
    const result = validateSessionFile(draft, { textRules: false });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.map((error) => error.path)).toEqual([
        "questions[0].choices",
        "questions[1].stem",
        "questions[2].choices[0]",
      ]);
    }
  });
});

describe("표 아래의 각주(C-2g 수용 기준 1·2)", () => {
  const T = footnoteTable;
  const F = footnote;
  const box = () => ({ type: "box", items: [text(0)] });
  /** 표본 5번의 `blocks`를 바꾼 것의 오류. */
  const errorsWith = (blocks: Draft[]) => {
    const draft = sampleDraft();
    draft.questions[4].blocks = blocks;
    return errorsOf(draft);
  };

  test.each([
    ["[T, F]", [T(), F()]],
    ["[T, F, F]", [T(), F(), F("※ 둘째 각주")]],
    ["[T, F, T, F]", [T(), F(), T(), F("* 별표로 시작하는 각주")]],
    ["[box, T, F]", [box(), T(), F()]],
    ["[box, F, F]", [box(), F(), F("※ 둘째 글")]],
    ["[T, box, F]", [T(), box(), F()]],
  ])("%s는 통과한다", (_, blocks) => {
    expect(errorsWith(blocks)).toEqual([]);
  });

  const cases: { what: string; blocks: Draft[]; path: string; message: string }[] = [
    { what: "맨 앞", blocks: [F()], path: "[0]", message: "바로 뒤에만" },
    { what: "빈 글(글상자 뒤)", blocks: [box(), F("")], path: "[1].text", message: "비어 있으면 안 됩니다" },
    { what: "빈 글", blocks: [T(), F("")], path: "[1].text", message: "비어 있으면 안 됩니다" },
    { what: "text 없음", blocks: [T(), { type: "footnote" }], path: "[1].text", message: "필요한 키가 없습니다" },
    { what: "모르는 키", blocks: [T(), { ...F(), level: 0 }], path: "[1].level", message: "모르는 키입니다" },
    { what: "글이 아님", blocks: [T(), { ...F(), text: 1 }], path: "[1].text", message: "글(문자열)이어야 합니다" },
    { what: "짝 없는 $", blocks: [T(), F("1) 값은 $x")], path: "[1].text", message: "글 문법에 어긋납니다" },
    { what: "글 규칙", blocks: [T(), F("1) 70 m<sup>2</sup>")], path: "[1].text", message: "글 규칙에 어긋납니다" },
    { what: "text 블록", blocks: [T(), { type: "text", text: "가" }], path: "[1].type", message: '"footnote"' },
    { what: "note 블록", blocks: [T(), { type: "note", text: "가" }], path: "[1].type", message: '"footnote"' },
  ];
  test.each(cases)("$what: 그 자리에서 걸린다", ({ blocks, path, message }) => {
    const errors = errorsWith(blocks);
    expect(errors.map((error) => error.path)).toEqual([`questions[4].blocks${path}`]);
    expect(errors[0].message.startsWith("5번: ")).toBe(true);
    expect(errors[0].message).toContain(message);
  });
});

describe("글자 $가 든 부분 파일을 검사하고 견주고 합친다(S-7a-4 수용 기준 5)", () => {
  let dir = "";
  const at = (name: string) => path.join(dir, name);
  const [PART, RECHECK, OUT] = ["part-p01-01.json", "recheck-p01-01.json", "1-1.json"];
  /** 표본의 1쪽 문항에서 빈 칸이 아닌 글마다 끝에 `\$`를 붙이고, 각주·열 머리글·과목 안내를 더한 것. 구조의 수는 그대로다. */
  const made = (): Draft => {
    const draft = sampleDraft();
    delete draft.note;
    draft.questions = draft.questions.filter((question: Draft) => question.page === 1);
    const boxed = draft.questions.find((question: Draft) => question.blocks.length > 0);
    boxed.blocks.push(footnote("위 자료의 값은?"));
    for (const slot of textSlotPaths(draft)) {
      const text = getAt(draft, slot) as string;
      if (text !== "") setAt(draft, slot, `${text} \\$70은 \\$1,000`);
    }
    draft.subjects[0].notice = "모든 값은 \\$70이다";
    const last = draft.questions.at(-1);
    last.choiceHeaders = ["사과(\\$)", "배"];
    last.choices = last.choices.map((choice: string, i: number) => [choice, `US\\$${i + 1}`]);
    return draft;
  };
  const write = (name: string, draft: Draft) => writeFileSync(at(name), `${JSON.stringify(draft, null, 2)}\n`);
  const diff = () => runScript("content:diff", [at(PART), at(RECHECK)]);

  beforeAll(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), "content-dollar-"));
    write(PART, made());
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  test("같게 적으면 오류와 불일치가 0건이고, 합친 파일의 글이 바이트까지 같다", () => {
    write(RECHECK, made());
    const check = runScript("content:check", [at(PART), at(RECHECK)]);
    expect(check).toMatchObject({ status: 0 });
    expect(diff()).toMatchObject({ status: 0, stdout: expect.stringContaining("불일치 0건") });
    expect(runScript("content:merge", [at(PART), "--out", at(OUT)])).toMatchObject({ status: 0 });

    const merged = readJson(at(OUT)) as Draft;
    const slots = textSlotPaths(made());
    expect(slots.length).toBeGreaterThan(50);
    for (const slot of slots) expect(getAt(merged, slot)).toEqual(getAt(made(), slot));
    expect(merged.subjects).toEqual(made().subjects);
    expect(merged.questions.at(-1).choiceHeaders).toEqual(made().questions.at(-1).choiceHeaders);
    const escapes = (name: string) => readFileSync(at(name), "utf8").split("\\\\$").length;
    expect(escapes(OUT)).toBe(escapes(PART));
    expect(escapes(OUT)).toBeGreaterThan(100);
  });

  test.each([
    ["하나를 `$`로", "\\$70이다", "$70이다", { check: 1, diff: 2 }],
    ["둘을 `$`로", "\\$7+\\$9이다", "$7+$9이다", { check: 0, diff: 1 }],
    ["`달러`로", "\\$70이다", "70달러이다", { check: 0, diff: 1 }],
  ])("한쪽만 %s 적으면 걸린다", (_what, right, wrong, status) => {
    const withStem = (stem: string) => {
      const draft = made();
      const plain = draft.questions.find((question: Draft) => !question.stem.includes("<u>"));
      plain.stem = stem;
      return draft;
    };
    write(PART, withStem(right));
    write(RECHECK, withStem(wrong));
    expect(runScript("content:check", [at(PART)]).status).toBe(0);
    expect(runScript("content:check", [at(RECHECK)]).status).toBe(status.check);
    expect(diff().status).toBe(status.diff);
    expect(runScript("content:merge", [at(PART), "--out", at("없음.json")]).status).toBe(1);
  });
});
