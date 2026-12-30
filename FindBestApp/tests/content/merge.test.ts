// @vitest-environment node
import { describe, expect, test } from "vitest";
import { validateSessionFile } from "@/lib/content";
import {
  bundleId,
  formatMergeProblem,
  formatMergeSummary,
  type MergeBundle,
  type MergeResult,
  mergeParts,
  overwriteProblem,
  type PageRange,
  parsePartName,
  partFileName,
  recheckFileName,
  serializeSessionFile,
  type StructureFinder,
} from "@/lib/content/merge";
import { type StructurePdf, validateStructureFile } from "@/lib/content/structure";
import { findStructure } from "@/scripts/content-files";
import { type Draft, footnote, footnoteTable, questionIndex, readJson, sampleDraft, STRUCTURE_PATH } from "./helpers";

// 부분 파일을 합치는 일(C-4e 수용 기준 1~3·5)을 파일 없이 본다. 명령을 실제로 돌리는 시험은 merge-cli.test.ts다.
// 입력은 표본 S를 쪽으로 가른 것이고, 견주는 구조 요약은 커밋된 것(content/structure/)이다.
// complete가 true가 되는 길은 표본(19문항)만으로는 갈 수 없어, 표본의 3쪽을 "3쪽짜리 교시"로 번호만 다시 매긴 것으로 본다.

/** S에서 그 쪽들의 문항만 남기고 note를 뺀 부분 파일. */
function partOf(pages: number[], change: (draft: Draft) => void = () => {}): Draft {
  const draft = sampleDraft();
  delete draft.note;
  draft.questions = draft.questions.filter((q: Draft) => pages.includes(q.page));
  change(draft);
  return draft;
}

function clone(draft: Draft): Draft {
  return JSON.parse(JSON.stringify(draft));
}

function range(first: number, last: number): PageRange {
  return { first, last };
}

/** part와 recheck에 같은 내용을 넣은 묶음. `changeRecheck`로 recheck만 바꿀 수 있다. */
function bundle(
  first: number,
  last: number,
  part: Draft,
  changeRecheck: (draft: Draft) => void = () => {},
): MergeBundle {
  const recheck = clone(part);
  changeRecheck(recheck);
  return { range: range(first, last), part, recheck };
}

function question(draft: Draft, number: number): Draft {
  return draft.questions[questionIndex(draft, number)];
}

const P1 = () => bundle(1, 1, partOf([1]));
const P56 = () => bundle(5, 6, partOf([5, 6]));

function lines(result: MergeResult): string[] {
  if (result.ok) throw new Error("합쳐졌다(어긋나야 한다)");
  return result.problems.map(formatMergeProblem);
}

function merged(result: MergeResult): Extract<MergeResult, { ok: true }> {
  if (!result.ok) throw new Error(`합쳐지지 않았다:\n${result.problems.map(formatMergeProblem).join("\n")}`);
  return result;
}

describe("파일 이름", () => {
  test.each([
    ["part-p01-03.json", { first: 1, last: 3 }],
    ["part-p05-05.json", { first: 5, last: 5 }],
    ["part-p10-12.json", { first: 10, last: 12 }],
  ])("%s → 쪽 범위", (name, expected) => {
    expect(parsePartName(name)).toEqual(expected);
  });

  test.each([
    "part-p1-3.json",
    "part-p001-003.json",
    "part-p03-01.json",
    "part-p00-02.json",
    "part-01-03.json",
    "part-p01-03.JSON",
    "part-p01-03.json.bak",
    "recheck-p01-03.json",
    "xpart-p01-03.json",
    "1-1.json",
  ])("%s는 꼴이 아니다", (name) => {
    expect(parsePartName(name)).toBeNull();
  });

  test("묶음 이름과 두 파일 이름은 두 자리 쪽 번호로 적는다", () => {
    expect(bundleId(range(1, 3))).toBe("p01-03");
    expect(partFileName(range(5, 6))).toBe("part-p05-06.json");
    expect(recheckFileName(range(10, 12))).toBe("recheck-p10-12.json");
  });
});

describe("표본을 가른 두 묶음(1쪽, 5·6쪽)", () => {
  test("합친다: 19문항, 빠진 번호 61개, complete는 false", () => {
    const result = merged(mergeParts([P1(), P56()], findStructure));
    expect(formatMergeSummary(result)).toBe(
      "합친 묶음 2개(1, 5-6쪽), 문항 19개, 빠진 번호 61개, complete: false",
    );
    expect(result.bundles).toEqual([
      { range: { first: 1, last: 1 }, numbers: [1, 2, 3, 4, 5, 6, 7, 8, 9] },
      { range: { first: 5, last: 6 }, numbers: [31, 32, 33, 34, 35, 36, 37, 38, 39, 40] },
    ]);
    expect(result.file.complete).toBe(false);
    expect(result.missing).toBe(61);
  });

  test("결과: 머리는 part의 것이고 note가 없다. 문항은 번호 순이고 모두 independent다. 글과 구조는 S와 같다", () => {
    const result = merged(mergeParts([P56(), P1()], findStructure));
    const sample = sampleDraft();
    expect(Object.hasOwn(result.file, "note")).toBe(false);
    expect(result.file.questions.map((q) => q.verification)).toEqual(Array(19).fill("independent"));
    const numbers = result.file.questions.map((q) => q.number);
    expect(numbers).toEqual([...numbers].sort((a, b) => a - b));
    // verification과 note, complete 말고는 S와 값이 모두 같다.
    const expected = clone(sample);
    delete expected.note;
    for (const q of expected.questions) q.verification = "independent";
    expect(result.file).toEqual(expected);
    expect(validateSessionFile(JSON.parse(result.text))).toMatchObject({ ok: true });
  });

  test("결과의 글: 키 순서는 S와 같고, 2칸 들여쓰기에 끝 줄바꿈 하나다", () => {
    const result = merged(mergeParts([P1(), P56()], findStructure));
    const sample = sampleDraft();
    expect(Object.keys(result.file)).toEqual(Object.keys(sample).filter((name) => name !== "note"));
    // 깊은 곳의 키 순서까지 S와 같다: S를 같은 방식으로 적은 글과 바이트까지 같다.
    const expected = clone(sample);
    delete expected.note;
    for (const q of expected.questions) q.verification = "independent";
    expect(result.text).toBe(`${JSON.stringify(expected, null, 2)}\n`);
    expect(result.text).toBe(serializeSessionFile(result.file));
    expect(result.text.endsWith("}\n")).toBe(true);
    expect(result.text.endsWith("\n\n")).toBe(false);
    expect(result.text.split("\n")[1]).toBe('  "kind": "session",');
  });

  test("같은 입력이면 글이 같다. 준 순서, part의 키 순서, part에 적힌 verification은 결과를 바꾸지 않는다", () => {
    const base = merged(mergeParts([P1(), P56()], findStructure)).text;
    expect(merged(mergeParts([P1(), P56()], findStructure)).text).toBe(base);
    expect(merged(mergeParts([P56(), P1()], findStructure)).text).toBe(base);

    /** 모든 객체의 키 순서를 뒤집는다. */
    const reversed = (value: Draft): Draft => {
      if (Array.isArray(value)) return value.map(reversed);
      if (typeof value !== "object" || value === null) return value;
      return Object.fromEntries(
        Object.keys(value)
          .reverse()
          .map((name) => [name, reversed(value[name])]),
      );
    };
    const shuffled = bundle(1, 1, reversed(partOf([1])));
    expect(Object.keys(shuffled.part as Draft)[0]).toBe("questions");
    const marked = bundle(
      5,
      6,
      partOf([5, 6], (d) => {
        for (const q of d.questions) q.verification = "independent";
        question(d, 40).verification = "none";
      }),
    );
    expect(merged(mergeParts([shuffled, marked], findStructure)).text).toBe(base);
  });

  test("각주가 글자 그대로 남고, part에 적힌 키 순서가 결과를 바꾸지 않는다(C-2g 수용 기준 5)", () => {
    // 표본의 1쪽에는 표가 없으므로 구조 요약에 지어낸 표 하나를 더해 견준다.
    const withTable: StructureFinder = (sha256, pdfName) => {
      const found = findStructure(sha256, pdfName);
      if (!found.ok) return found;
      const pages = found.pdf.pages.map((page) =>
        page.page === 1 ? { ...page, tables: [...page.tables, { rows: 3, cols: 3, merged: true }] } : page,
      );
      return { ok: true, pdf: { ...found.pdf, pages } };
    };
    const note = "1) 값은 해마다 정한다";
    const mergedWith = (block: Draft) => {
      const part = partOf([1], (d) => {
        question(d, 5).blocks = [footnoteTable(), block];
      });
      return merged(mergeParts([bundle(1, 1, part)], withTable));
    };
    const result = mergedWith(footnote(note));
    expect(question(result.file, 5).blocks).toEqual([footnoteTable(), { type: "footnote", text: note }]);
    const swapped = { text: note, type: "footnote" };
    expect(Object.keys(swapped)).toEqual(["text", "type"]);
    expect(mergedWith(swapped).text).toBe(result.text);
  });

  test("묶음 하나만 주어도 합친다(1쪽 9문항)", () => {
    const result = merged(mergeParts([P1()], findStructure));
    expect(formatMergeSummary(result)).toBe(
      "합친 묶음 1개(1쪽), 문항 9개, 빠진 번호 71개, complete: false",
    );
  });

  test("묶음이 없으면 합치지 않는다", () => {
    expect(mergeParts([], findStructure).ok).toBe(false);
  });
});

describe("(가) 형식과 글 규칙: part와 recheck 둘 다", () => {
  test("part의 보기가 4개이면 그 묶음의 줄이 나온다", () => {
    const part = partOf([1], (d) => question(d, 3).choices.pop());
    const result = mergeParts([{ range: range(1, 1), part, recheck: partOf([1]) }, P56()], findStructure);
    expect(lines(result)).toEqual([
      "p01-01: part가 교시 파일 형식이나 글 규칙에 어긋납니다(1건. 첫 오류: questions[2].choices: 3번: 보기는 5개여야 합니다(지금 4개)). npm run content:check로 봅니다",
    ]);
  });

  test("recheck가 글 규칙에만 어긋나도(글 끝 공백) 합치지 않는다", () => {
    const result = mergeParts(
      [bundle(5, 6, partOf([5, 6]), (d) => (question(d, 31).stem += " "))],
      findStructure,
    );
    const found = lines(result);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatch(/^p05-06: recheck가 교시 파일 형식이나 글 규칙에 어긋납니다\(1건\. 첫 오류: questions\[0\]\.stem: 31번: 글 규칙에 어긋납니다: /);
  });

  test("교시 파일이 아닌 값(배열)은 형식에 어긋난 것이다", () => {
    const result = mergeParts([{ range: range(1, 1), part: [], recheck: partOf([1]) }], findStructure);
    expect(lines(result)[0]).toMatch(/^p01-01: part가 교시 파일 형식이나 글 규칙에 어긋납니다/);
  });
});

describe("(나) 쪽 범위: 모든 문항의 page가 AA ~ BB 안", () => {
  test("38번의 page를 4로 바꾸면(두 파일 다) 두 파일 모두 쪽 범위 밖이라는 줄이 나온다", () => {
    const part = partOf([5, 6], (d) => (question(d, 38).page = 4));
    const found = lines(mergeParts([P1(), bundle(5, 6, part)], findStructure));
    expect(found).toContain("p05-06: part에 쪽 범위(5-6쪽) 밖의 문항이 있습니다(38번 4쪽)");
    expect(found).toContain("p05-06: recheck에 쪽 범위(5-6쪽) 밖의 문항이 있습니다(38번 4쪽)");
    expect(found.every((line) => line.startsWith("p05-06: "))).toBe(true);
  });

  test("범위를 좁게 준 묶음(이름은 p05-05인데 6쪽 문항이 들었다)도 걸린다", () => {
    const found = lines(mergeParts([bundle(5, 5, partOf([5, 6]))], findStructure));
    expect(found).toEqual([
      "p05-05: part에 쪽 범위(5쪽) 밖의 문항이 있습니다(38번 6쪽, 39번 6쪽, 40번 6쪽)",
      "p05-05: recheck에 쪽 범위(5쪽) 밖의 문항이 있습니다(38번 6쪽, 39번 6쪽, 40번 6쪽)",
    ]);
  });

  test("쪽 범위가 source.pageCount를 넘으면 구조를 견주지 못한 것으로 친다", () => {
    const found = lines(mergeParts([bundle(12, 13, partOf([]))], findStructure));
    expect(found).toContain(
      "p12-13: part의 구조를 견주지 못했습니다: 쪽 범위(12-13쪽)가 1 ~ 12(source.pageCount) 밖입니다",
    );
  });
});

describe("(다) 원본의 구조: 두 파일 각각, 묶음의 쪽 모두", () => {
  test("1번의 blocks를 []로 바꾸면(두 파일 다) 1쪽 글상자 5 대 4가 두 파일에서 나온다", () => {
    const part = partOf([1], (d) => (question(d, 1).blocks = []));
    const found = lines(mergeParts([bundle(1, 1, part), P56()], findStructure));
    expect(found).toEqual([
      "p01-01: part 구조: 1쪽 글상자: 원본 5, 옮긴 파일 4(옮긴 문항 1~9번)",
      "p01-01: recheck 구조: 1쪽 글상자: 원본 5, 옮긴 파일 4(옮긴 문항 1~9번)",
    ]);
  });

  test("묶음의 쪽에 문항이 하나도 없는 쪽이 있으면 걸린다(통째로 빠뜨린 쪽)", () => {
    // 이름은 5~6쪽인데 5쪽 문항만 옮겼다. 6쪽에는 글상자 2개, 표 1개, 밑줄 1개가 있다.
    const found = lines(mergeParts([bundle(5, 6, partOf([5]))], findStructure));
    expect(found).toEqual([
      "p05-06: part 구조: 6쪽 글상자: 원본 2, 옮긴 파일 0(옮긴 문항 없음)",
      "p05-06: part 구조: 6쪽 표: 원본 3 × 5, 옮긴 파일 없음(옮긴 문항 없음)",
      "p05-06: part 구조: 6쪽 밑줄: 원본 1, 옮긴 파일 0(옮긴 문항 없음)",
      "p05-06: recheck 구조: 6쪽 글상자: 원본 2, 옮긴 파일 0(옮긴 문항 없음)",
      "p05-06: recheck 구조: 6쪽 표: 원본 3 × 5, 옮긴 파일 없음(옮긴 문항 없음)",
      "p05-06: recheck 구조: 6쪽 밑줄: 원본 1, 옮긴 파일 0(옮긴 문항 없음)",
    ]);
  });

  test("구조 요약을 찾지 못하면 합치지 않는다", () => {
    const none: StructureFinder = () => ({ ok: false, reason: "구조 요약이 없습니다" });
    expect(lines(mergeParts([P1()], none))).toEqual([
      "p01-01: part의 구조를 견주지 못했습니다: 구조 요약이 없습니다",
      "p01-01: recheck의 구조를 견주지 못했습니다: 구조 요약이 없습니다",
    ]);
  });
});

describe("(라) 두 옮김: 불일치 0건이고 견준 문항이 1개 이상", () => {
  test("recheck의 40번 choices[2]가 798,800,000원이면 그 자리의 줄과 불일치 1건이 나온다", () => {
    const changed = bundle(5, 6, partOf([5, 6]), (d) => {
      expect(question(d, 40).choices[2]).toBe("793,800,000원");
      question(d, 40).choices[2] = "798,800,000원";
    });
    expect(lines(mergeParts([P1(), changed], findStructure))).toEqual([
      'p05-06: part(A)와 recheck(B): 40번 choices[2] 글자: 3번째 글자부터 다릅니다(A "793,800,000원" / B "798,800,000원")',
      "p05-06: part와 recheck가 같지 않습니다: 불일치 1건(글자 1, 띄어쓰기 0, 구조 0), 문항 10개. npm run content:diff로 봅니다",
    ]);
  });

  test("띄어쓰기 하나만 달라도 합치지 않는다", () => {
    const changed = bundle(1, 1, partOf([1]), (d) => {
      const stem: string = question(d, 2).stem;
      question(d, 2).stem = stem.replace(" ", "");
    });
    const found = lines(mergeParts([changed], findStructure));
    expect(found.at(-1)).toBe(
      "p01-01: part와 recheck가 같지 않습니다: 불일치 1건(글자 0, 띄어쓰기 1, 구조 0), 문항 9개. npm run content:diff로 봅니다",
    );
  });

  test("recheck에 문항이 하나 빠져 있으면 구조 불일치다", () => {
    // 8번에는 글상자·표·밑줄이 없어 구조 요약으로는 빠진 것을 알 수 없다. 두 옮김 견주기만 잡는다.
    const changed = bundle(1, 1, partOf([1]), (d) => d.questions.splice(questionIndex(d, 8), 1));
    expect(lines(mergeParts([changed], findStructure))).toEqual([
      "p01-01: part(A)와 recheck(B): 8번 문항 구조: 한쪽에만 있는 문항입니다(A 있음 / B 없음)",
      "p01-01: part와 recheck가 같지 않습니다: 불일치 1건(글자 0, 띄어쓰기 0, 구조 1), 문항 8개. npm run content:diff로 봅니다",
    ]);
  });

  test("두 파일에 문항이 없으면 불일치가 없어도 합치지 않는다(견준 문항 0개)", () => {
    const found = lines(mergeParts([bundle(1, 1, partOf([]))], findStructure));
    expect(found).toContain(
      "p01-01: part(A)와 recheck(B)를 견주지 못했습니다: 견준 문항이 없습니다. --pages로 준 1쪽에 드는 문항이 A에도 B에도 없습니다",
    );
  });

  test("recheck가 다른 교시의 파일이면 견주지 않고 합치지 않는다", () => {
    const changed = bundle(1, 1, partOf([1]), (d) => (d.session.period = 2));
    expect(lines(mergeParts([changed], findStructure))).toEqual([
      "p01-01: part와 recheck가 서로 다른 교시의 파일입니다(part gongin 2026년 제37회 1차 1교시(형별 없음) / recheck gongin 2026년 제37회 1차 2교시(형별 없음))",
    ]);
  });
});

describe("(마) 묶음끼리: 머리, 쪽 범위, 문항 번호", () => {
  test("한 묶음의 subjects[0].name이 다르면(part와 recheck는 서로 같다) 머리가 다르다는 줄이 나온다", () => {
    const part = partOf([1], (d) => (d.subjects[0].name = "부동산학"));
    expect(lines(mergeParts([bundle(1, 1, part), P56()], findStructure))).toEqual([
      "p05-06: part의 머리가 p01-01의 part와 다릅니다(subjects)",
    ]);
  });

  test.each([
    ["exam", (d: Draft) => (d.exam.round = 36)],
    ["session", (d: Draft) => (d.session.form = "A")],
    ["source", (d: Draft) => (d.source.artlSeq = 1)],
    ["method", (d: Draft) => (d.method = "text")],
    ["subjects", (d: Draft) => (d.subjects[1].name = "민법")],
  ])("머리의 %s가 다르면 그 이름이 줄에 나온다", (name, change) => {
    const found = lines(mergeParts([P1(), bundle(5, 6, partOf([5, 6], change))], findStructure));
    expect(found).toContain(`p05-06: part의 머리가 p01-01의 part와 다릅니다(${name})`);
  });

  const NOTICE = "※ 창고는 모두 비어 있고 값은 원 단위다.";
  const noticed = (notice: string) => (d: Draft) => (d.subjects[0].notice = notice);

  test("과목 안내가 같으면 합친 파일에 그대로 남고, 키의 자리가 정해져 있다", () => {
    const later = partOf([5, 6], (d) => {
      const [first, ...rest] = d.subjects;
      d.subjects = [{ notice: NOTICE, ...first }, ...rest];
    });
    const result = merged(mergeParts([bundle(1, 1, partOf([1], noticed(NOTICE))), bundle(5, 6, later)], findStructure));
    const { subjects } = JSON.parse(result.text);
    expect(subjects.map(Object.keys)).toEqual([["name", "from", "to", "notice"], ["name", "from", "to"]]);
    expect(subjects[0].notice).toBe(NOTICE);
    const reversed = [bundle(5, 6, later), bundle(1, 1, partOf([1], noticed(NOTICE)))];
    expect(merged(mergeParts(reversed, findStructure)).text).toBe(result.text);
  });

  test.each([
    ["한쪽에만 있으면", () => {}],
    ["글이 다르면", noticed("※ 창고는 모두 비어 있다.")],
  ])("과목 안내가 %s 합치지 않는다", (_name, change) => {
    const parts = [bundle(1, 1, partOf([1], noticed(NOTICE))), bundle(5, 6, partOf([5, 6], change))];
    expect(lines(mergeParts(parts, findStructure))).toEqual(["p05-06: part의 머리가 p01-01의 part와 다릅니다(subjects)"]);
  });

  test("머리의 키 순서만 다른 것은 같은 머리다", () => {
    const part = partOf([5, 6], (d) => {
      d.exam = Object.fromEntries(Object.entries(d.exam).reverse());
      d.subjects = d.subjects.map((s: Draft) => ({ to: s.to, from: s.from, name: s.name }));
    });
    expect(mergeParts([P1(), bundle(5, 6, part)], findStructure).ok).toBe(true);
  });

  test("5·6쪽 묶음에 9번을 page 5로 더하면(두 파일 다) 번호가 겹친다는 줄(9번)이 나온다", () => {
    const part = partOf([5, 6], (d) => {
      const nine = question(sampleDraft(), 9);
      nine.page = 5;
      d.questions.unshift(nine);
    });
    // 9번에는 밑줄이 하나 있어 5쪽의 밑줄 수도 어긋난다(원본 1, 옮긴 파일 2). 번호가 겹친다는 줄은 그것과 따로 나온다.
    expect(lines(mergeParts([P1(), bundle(5, 6, part)], findStructure))).toEqual([
      "p05-06: part 구조: 5쪽 밑줄: 원본 1, 옮긴 파일 2(옮긴 문항 9, 31~37번)",
      "p05-06: recheck 구조: 5쪽 밑줄: 원본 1, 옮긴 파일 2(옮긴 문항 9, 31~37번)",
      "p05-06: 문항 번호가 p01-01의 part와 겹칩니다(9번)",
    ]);
  });

  test("구조에 걸리지 않는 문항(8번: 글상자·표·밑줄 없음)이 두 묶음에 다 있으면 번호가 겹친다는 줄만 나온다", () => {
    const part = partOf([5, 6], (d) => {
      const eight = question(sampleDraft(), 8);
      eight.page = 5;
      d.questions.unshift(eight);
    });
    expect(lines(mergeParts([P1(), bundle(5, 6, part)], findStructure))).toEqual([
      "p05-06: 문항 번호가 p01-01의 part와 겹칩니다(8번)",
    ]);
  });

  test("쪽 범위가 겹치는 두 묶음은 합치지 않는다", () => {
    const found = lines(
      mergeParts([P56(), bundle(6, 6, partOf([6])), P1()], findStructure),
    );
    expect(found).toContain("p06-06: 쪽 범위가 p05-06의 쪽 범위와 겹칩니다");
    expect(found).toContain("p06-06: 문항 번호가 p05-06의 part와 겹칩니다(38~40번)");
  });

  test("같은 묶음을 두 번 주면 쪽 범위와 번호가 겹친다", () => {
    const found = lines(mergeParts([P1(), P1()], findStructure));
    expect(found).toEqual([
      "p01-01: 쪽 범위가 p01-01의 쪽 범위와 겹칩니다",
      "p01-01: 문항 번호가 p01-01의 part와 겹칩니다(1~9번)",
    ]);
  });
});

describe("어긋난 것이 여럿이면 모두, 묶음 순서로 나온다", () => {
  test("1쪽 묶음은 구조, 5·6쪽 묶음은 두 옮김 견주기에 걸린다", () => {
    const first = bundle(
      1,
      1,
      partOf([1], (d) => (question(d, 1).blocks = [])),
    );
    const second = bundle(5, 6, partOf([5, 6]), (d) => (question(d, 40).choices[2] = "798,800,000원"));
    const found = lines(mergeParts([second, first], findStructure));
    expect(found.map((line) => line.slice(0, 8))).toEqual([
      "p01-01: ",
      "p01-01: ",
      "p05-06: ",
      "p05-06: ",
    ]);
  });
});

// ── complete: true ────────────────────────────────────────────────────

/** 커밋된 구조 요약에서 1차 1교시의 쪽별 개수. */
function committedPages(): StructurePdf["pages"] {
  const result = validateStructureFile(readJson(STRUCTURE_PATH));
  if (!result.ok) throw new Error("구조 요약이 형식에 어긋난다");
  return result.value.pdfs[0].pages;
}

/**
 * 표본의 1·5·6쪽을 "3쪽짜리 교시"의 1·2·3쪽으로 본 것. 31~40번은 10~19번이 된다(글과 구조는 그대로다).
 * 구조 요약도 같은 쪽을 골라 쪽 번호만 다시 매긴다. `extraPage`를 주면 문항이 없는 4쪽을 더한다.
 */
function smallExam(options: { lastNumber?: number; extraPage?: { boxes: number } } = {}) {
  const PAGE: Record<number, number> = { 1: 1, 5: 2, 6: 3 };
  const pageCount = options.extraPage === undefined ? 3 : 4;
  const renumber = (draft: Draft): Draft => {
    draft.source.pageCount = pageCount;
    draft.subjects = [{ name: "부동산학개론", from: 1, to: options.lastNumber ?? 19 }];
    for (const q of draft.questions) {
      if (q.number > 30) q.number -= 21;
      q.page = PAGE[q.page];
    }
    return draft;
  };
  const source = committedPages();
  const pages = [1, 5, 6].map((page, i) => ({ ...source[page - 1], page: i + 1 }));
  if (options.extraPage !== undefined) {
    pages.push({
      page: 4,
      boxes: options.extraPage.boxes,
      underlines: 0,
      tables: [],
      subjectBoxes: 0,
      columnRules: 1,
      other: 0,
    });
  }
  const pdf: StructurePdf = { pdf: "작은 교시.pdf", pages };
  const finder: StructureFinder = () => ({ ok: true, pdf });
  return {
    finder,
    first: () => bundle(1, 1, renumber(partOf([1]))),
    rest: () => bundle(2, 3, renumber(partOf([5, 6]))),
    renumber,
  };
}

describe("complete: 1 ~ 마지막 과목의 to가 모두 있으면 true", () => {
  test("모든 번호가 있으면 true이고 빠진 번호가 0개다", () => {
    const exam = smallExam();
    const result = merged(mergeParts([exam.rest(), exam.first()], exam.finder));
    expect(formatMergeSummary(result)).toBe(
      "합친 묶음 2개(1, 2-3쪽), 문항 19개, 빠진 번호 0개, complete: true",
    );
    expect(result.file.complete).toBe(true);
    expect(result.file.questions.map((q) => q.number)).toEqual(
      Array.from({ length: 19 }, (_, i) => i + 1),
    );
    expect(validateSessionFile(JSON.parse(result.text))).toMatchObject({ ok: true });
  });

  test("마지막 과목의 to가 20이면 번호 하나(20번)가 비어 false다", () => {
    const exam = smallExam({ lastNumber: 20 });
    const result = merged(mergeParts([exam.first(), exam.rest()], exam.finder));
    expect(result.file.complete).toBe(false);
    expect(result.missing).toBe(1);
  });

  test("한 묶음만 주면 false다", () => {
    const exam = smallExam();
    const result = merged(mergeParts([exam.first()], exam.finder));
    expect(formatMergeSummary(result)).toBe(
      "합친 묶음 1개(1쪽), 문항 9개, 빠진 번호 10개, complete: false",
    );
  });

  test("true이면 준 묶음에 없는 쪽까지 1 ~ source.pageCount 모두 구조를 다시 본다", () => {
    // 번호는 1~19가 다 있지만 아무 묶음도 맡지 않은 4쪽에 글상자가 하나 있다.
    const exam = smallExam({ extraPage: { boxes: 1 } });
    expect(lines(mergeParts([exam.first(), exam.rest()], exam.finder))).toEqual([
      "합친 결과: 구조: 4쪽 글상자: 원본 1, 옮긴 파일 0(옮긴 문항 없음)",
    ]);
  });

  test("문항이 없는 쪽에 견줄 것이 없으면(글상자 0개) true로 합친다", () => {
    const exam = smallExam({ extraPage: { boxes: 0 } });
    expect(merged(mergeParts([exam.first(), exam.rest()], exam.finder)).file.complete).toBe(true);
  });

  test("false이면 준 묶음의 쪽만 본다(4쪽을 맡은 묶음이 아직 없다)", () => {
    const exam = smallExam({ extraPage: { boxes: 1 }, lastNumber: 20 });
    expect(merged(mergeParts([exam.first(), exam.rest()], exam.finder)).file.complete).toBe(false);
  });
});

describe("합친 결과를 쓰기 전에 다시 본다", () => {
  test("묶음마다는 맞아도 이어 놓으면 page가 번호 순서에서 줄어드는 것을 잡는다", () => {
    // 1쪽 문항에 11~19번, 2·3쪽 문항에 1~10번을 매겼다. 묶음 하나씩은 형식·구조·견주기를 모두 통과한다.
    const exam = smallExam();
    const first = partOf([1]);
    exam.renumber(first);
    for (const q of first.questions) q.number += 10;
    const rest = partOf([5, 6]);
    exam.renumber(rest);
    for (const q of rest.questions) q.number -= 9;
    expect(merged(mergeParts([bundle(1, 1, clone(first))], exam.finder)).file.questions).toHaveLength(9);
    expect(merged(mergeParts([bundle(2, 3, clone(rest))], exam.finder)).file.questions).toHaveLength(10);
    expect(lines(mergeParts([bundle(1, 1, first), bundle(2, 3, rest)], exam.finder))).toEqual([
      "합친 결과: 구조: 11번 쪽 순서: page가 번호 순서에서 줄어듭니다(10번 3쪽 → 11번 1쪽)",
    ]);
  });
});

describe("덮어쓰기 보호", () => {
  const both = () => merged(mergeParts([P1(), P56()], findStructure)).file;
  const onlyFirst = () => merged(mergeParts([P1()], findStructure)).file;

  test("이미 있는 파일의 번호가 모두 새 결과에 있으면 덮어쓴다(같은 묶음을 다시, 묶음을 더해서)", () => {
    expect(overwriteProblem(both(), both())).toBeNull();
    expect(overwriteProblem(onlyFirst(), both())).toBeNull();
  });

  test("이미 있는 파일에만 있는 번호가 있으면 그 번호들을 적은 까닭을 돌려준다", () => {
    expect(overwriteProblem(both(), onlyFirst())).toBe(
      "이미 있는 파일의 문항 가운데 합친 결과에 없는 번호가 있습니다(31~40번, 10개). 앞 묶음의 part를 빼먹지 않았는지 봅니다",
    );
  });

  test("어떤 문항이 들었는지 알 수 없는 값은 덮어쓰지 않는다", () => {
    for (const existing of [null, [], "글", {}, { questions: {} }, { questions: [{}] }, { questions: [{ number: "1" }] }]) {
      expect(overwriteProblem(existing, both()), JSON.stringify(existing)).toBe(
        "이미 있는 파일이 교시 파일 꼴이 아니어서 어떤 문항이 들었는지 알 수 없습니다",
      );
    }
  });

  test("다른 교시의 파일은 번호가 모두 있어도 덮어쓰지 않는다", () => {
    const other: Draft = clone(both());
    other.session.stage = 2;
    expect(overwriteProblem(other, both())).toBe(
      "이미 있는 파일의 exam·session이 합친 결과(gongin 2026년 제37회 1차 1교시(형별 없음))와 다릅니다. 다른 교시의 파일입니다",
    );
  });
});
