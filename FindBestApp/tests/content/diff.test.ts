// @vitest-environment node
import { describe, expect, test } from "vitest";
import { validateSessionFile } from "@/lib/content";
import type { SessionFile } from "@/lib/content";
import {
  type DiffEntry,
  diffSessionFiles,
  formatDiffEntry,
  formatDiffSummary,
  formatNothingCompared,
  sessionLabel,
} from "@/lib/content/diff";
import { type Draft, footnote, footnoteTable, questionIndex, sampleDraft } from "./helpers";

// 두 옮김을 견주는 일(C-4a 수용 기준 10). 표본 S와, S의 사본을 한 군데씩 바꾼 것을 견준다.

/** 구조만 검증해 SessionFile로 좁힌다(글 규칙에 어긋난 사본도 견줄 수 있어야 한다). */
function asSession(draft: Draft): SessionFile {
  const result = validateSessionFile(draft, { textRules: false });
  if (!result.ok) throw new Error(`사본의 구조가 형식에 어긋난다: ${JSON.stringify(result.errors)}`);
  return result.value;
}

/** S의 사본 둘을 저마다 바꿔 견준다(A, B 순). */
function diffOf(changeA: (draft: Draft) => void, changeB: (draft: Draft) => void, pages?: number[]) {
  const a = sampleDraft();
  const b = sampleDraft();
  changeA(a);
  changeB(b);
  return diffSessionFiles(
    asSession(a),
    asSession(b),
    pages === undefined ? {} : { pages: new Set(pages) },
  );
}

/** A는 S 그대로, B는 S의 사본을 바꾼 것. */
function diffWith(change: (draft: Draft) => void, pages?: number[]) {
  return diffOf(() => {}, change, pages);
}

function question(draft: Draft, number: number): Draft {
  return draft.questions[questionIndex(draft, number)];
}

function brief(entries: DiffEntry[]): string[] {
  return entries.map((entry) => `${entry.number}번 ${entry.place} ${entry.kind}`);
}

describe("같은 파일", () => {
  test("S와 S는 불일치 0건이고 문항 19개를 견준다", () => {
    const diff = diffWith(() => {});
    expect(diff.entries).toEqual([]);
    expect(diff.compared).toBe(19);
    expect(formatDiffSummary(diff)).toBe("불일치 0건(글자 0, 띄어쓰기 0, 구조 0), 문항 19개");
  });

  test("(바) verification만 바꾼 것은 불일치 0건이다", () => {
    const diff = diffWith((d) => {
      for (const q of d.questions) q.verification = "independent";
    });
    expect(formatDiffSummary(diff)).toBe("불일치 0건(글자 0, 띄어쓰기 0, 구조 0), 문항 19개");
  });

  test("note, source, complete가 달라도 불일치 0건이다", () => {
    // 과목을 1~9번으로 줄이고 1쪽의 9문항만 남기면 complete를 true로도 false로도 둘 수 있다.
    const firstPageOnly = (complete: boolean) => (d: Draft) => {
      d.subjects = [{ name: d.subjects[0].name, from: 1, to: 9 }];
      d.questions = d.questions.filter((q: Draft) => q.number <= 9);
      d.complete = complete;
    };
    const diff = diffOf(firstPageOnly(true), (d) => {
      firstPageOnly(false)(d);
      d.note = "독립 재옮김";
      d.source.artlSeq = 1;
      d.source.pageCount = 20;
    });
    expect(formatDiffSummary(diff)).toBe("불일치 0건(글자 0, 띄어쓰기 0, 구조 0), 문항 9개");
  });
});

describe("글의 불일치", () => {
  test("(가) 31번 지문의 60%를 → 60 %를: 띄어쓰기", () => {
    const diff = diffWith((d) => {
      const q = question(d, 31);
      expect(q.stem).toContain("60%를");
      q.stem = q.stem.replace("60%를", "60 %를");
    });
    expect(brief(diff.entries)).toEqual(["31번 stem 띄어쓰기"]);
    const [entry] = diff.entries;
    // 처음 달라지는 자리는 A의 `%`(B의 공백)다.
    expect(Array.from(entry.a)[(entry.position ?? 0) - 1]).toBe("%");
    expect(Array.from(entry.b)[(entry.position ?? 0) - 1]).toBe(" ");
    expect(formatDiffSummary(diff)).toBe("불일치 1건(글자 0, 띄어쓰기 1, 구조 0), 문항 19개");

    const lines = formatDiffEntry(entry);
    // 첫 줄: 문항 번호·자리·종류, 처음 달라지는 글자 자리, 그 둘레의 토막. 이어서 두 글을 통째로.
    expect(lines[0]).toBe(
      `31번 stem 띄어쓰기: ${entry.position}번째 글자부터 다릅니다(A "…이 중 60%를 은행에서 대출…" / B "…이 중 60 %를 은행에서 대…")`,
    );
    expect(lines.slice(1)).toEqual([`    A: ${entry.a}`, `    B: ${entry.b}`]);
    expect(entry.a).toContain("60%를");
    expect(entry.b).toContain("60 %를");
  });

  test("(나) 40번 choices[2]의 793,800,000원 → 798,800,000원: 글자", () => {
    const diff = diffWith((d) => {
      expect(question(d, 40).choices[2]).toBe("793,800,000원");
      question(d, 40).choices[2] = "798,800,000원";
    });
    expect(brief(diff.entries)).toEqual(["40번 choices[2] 글자"]);
    expect(diff.entries[0]).toMatchObject({ a: "793,800,000원", b: "798,800,000원", position: 3 });
    expect(formatDiffEntry(diff.entries[0])).toEqual([
      '40번 choices[2] 글자: 3번째 글자부터 다릅니다(A "793,800,000원" / B "798,800,000원")',
      "    A: 793,800,000원",
      "    B: 798,800,000원",
    ]);
    expect(formatDiffSummary(diff)).toBe("불일치 1건(글자 1, 띄어쓰기 0, 구조 0), 문항 19개");
  });

  test("공백이 다르고 글자도 다르면 글자다", () => {
    const diff = diffWith((d) => {
      question(d, 31).stem = question(d, 31).stem.replace("60%를", "80 %를");
    });
    expect(brief(diff.entries)).toEqual(["31번 stem 글자"]);
  });

  test("한 글이 다른 글의 앞부분이면 짧은 쪽이 끝난 다음 자리를 짚는다", () => {
    const diff = diffWith((d) => {
      question(d, 40).choices[0] = "756,000,000";
    });
    expect(diff.entries[0]).toMatchObject({ kind: "글자", position: 12 });
  });

  test("글상자 글 항목과 표 칸의 글도 견준다", () => {
    const diff = diffWith((d) => {
      const box = question(d, 40).blocks[0];
      box.items[2].text = "- 소재지: C동 800번지";
      box.items[7].rows[1][4].text = "500,000,00O";
      box.items[7].rows[2][1].text = "C동330번지";
    });
    expect(brief(diff.entries)).toEqual([
      "40번 blocks[0].items[2].text 글자",
      "40번 blocks[0].items[7].rows[1][4].text 글자",
      "40번 blocks[0].items[7].rows[2][1].text 띄어쓰기",
    ]);
  });

  test("글자 자리는 UTF-16 단위가 아니라 글자 단위로 센다", () => {
    // U+20000은 UTF-16으로 두 단위다. 셋째 글자가 다르다.
    const diff = diffOf(
      (d) => (question(d, 6).choices[0] = "𠀀𠀀나"),
      (d) => (question(d, 6).choices[0] = "𠀀𠀀가"),
    );
    expect(diff.entries).toHaveLength(1);
    expect(diff.entries[0]).toMatchObject({ number: 6, place: "choices[0]", kind: "글자", position: 3 });
  });
});

describe("구조의 불일치", () => {
  test("(다) 40번 글상자 둘째 항목의 level 0 → 1: 구조", () => {
    const diff = diffWith((d) => {
      expect(question(d, 40).blocks[0].items[1].level).toBe(0);
      question(d, 40).blocks[0].items[1].level = 1;
    });
    expect(brief(diff.entries)).toEqual(["40번 blocks[0].items[1].level 구조"]);
    expect(formatDiffEntry(diff.entries[0])).toEqual(["40번 blocks[0].items[1].level 구조: A 0 / B 1"]);
    expect(formatDiffSummary(diff)).toBe("불일치 1건(글자 0, 띄어쓰기 0, 구조 1), 문항 19개");
  });

  test("(라) 40번 표의 headerCols 0 → 1: 구조", () => {
    const diff = diffWith((d) => {
      expect(question(d, 40).blocks[0].items[7].headerCols).toBe(0);
      question(d, 40).blocks[0].items[7].headerCols = 1;
    });
    expect(brief(diff.entries)).toEqual(["40번 blocks[0].items[7].headerCols 구조"]);
    expect(diff.entries[0]).toMatchObject({ a: "0", b: "1", position: null });
  });

  test("headerRows, page, colSpan, rowSpan이 다르면 구조다", () => {
    const diff = diffWith((d) => {
      const q = question(d, 40);
      q.page = 5;
      const table = q.blocks[0].items[7];
      table.headerRows = 0;
      // 2행 1열 칸을 세로로 합치고 3행의 첫 칸을 뺀다(너비는 그대로 5).
      table.rows[1][0].rowSpan = 2;
      table.rows[2].shift();
    });
    expect(brief(diff.entries)).toEqual([
      "40번 page 구조",
      "40번 blocks[0].items[7].headerRows 구조",
      "40번 blocks[0].items[7].rows[1][0].rowSpan 구조",
      "40번 blocks[0].items[7].rows[2] 구조",
    ]);
    expect(diff.entries[2]).toMatchObject({ a: "1", b: "2" });
    expect(diff.entries[3]).toMatchObject({ a: "5칸", b: "4칸" });

    // 칸 수는 같고 합친 칸만 다른 표(둘 다 너비 3).
    const tableWith = (first: Draft, second: Draft) => (d: Draft) => {
      question(d, 5).blocks = [
        {
          type: "table",
          headerRows: 1,
          headerCols: 0,
          rows: [
            [first, second],
            [{ text: "가" }, { text: "나" }, { text: "다" }],
          ],
        },
      ];
    };
    const spanned = diffOf(
      tableWith({ text: "구분", colSpan: 2 }, { text: "값" }),
      tableWith({ text: "구분" }, { text: "값", colSpan: 2 }),
    );
    expect(brief(spanned.entries)).toEqual([
      "5번 blocks[0].rows[0][0].colSpan 구조",
      "5번 blocks[0].rows[0][1].colSpan 구조",
    ]);
    expect(spanned.entries[0]).toMatchObject({ a: "2", b: "1" });
  });

  test("블록·항목·행의 개수나 종류가 다르면 그 줄 하나만 내고 안은 견주지 않는다", () => {
    const blocks = diffWith((d) => {
      question(d, 1).blocks = [];
    });
    expect(brief(blocks.entries)).toEqual(["1번 blocks 구조"]);
    expect(blocks.entries[0]).toMatchObject({ a: "블록 1개(box)", b: "블록 0개" });

    const items = diffWith((d) => {
      question(d, 40).blocks[0].items.splice(2, 1);
    });
    expect(brief(items.entries)).toEqual(["40번 blocks[0].items 구조"]);
    expect(items.entries[0].a).toBe("항목 15개(글0 글0 글1 글1 글1 글0 글0 표1 글1 글1 글1 글0 글0 글0 글0)");
    expect(items.entries[0].b).toBe("항목 14개(글0 글0 글1 글1 글0 글0 표1 글1 글1 글1 글0 글0 글0 글0)");

    const rows = diffWith((d) => {
      question(d, 40).blocks[0].items[7].rows.pop();
    });
    expect(brief(rows.entries)).toEqual(["40번 blocks[0].items[7].rows 구조"]);
    expect(rows.entries[0]).toMatchObject({ a: "3행", b: "2행" });

    const itemType = diffWith((d) => {
      const box = question(d, 40).blocks[0];
      box.items[7] = { type: "text", level: 1, text: "표를 글로 적음" };
    });
    expect(brief(itemType.entries)).toEqual(["40번 blocks[0].items[7].type 구조"]);
    expect(itemType.entries[0]).toMatchObject({ a: "table", b: "text" });

    const blockType = diffWith((d) => {
      const q = question(d, 40);
      const table = q.blocks[0].items[7];
      q.blocks = [{ type: "table", headerRows: 1, headerCols: 0, rows: table.rows }];
    });
    expect(brief(blockType.entries)).toEqual(["40번 blocks 구조"]);
    expect(blockType.entries[0]).toMatchObject({ a: "블록 1개(box)", b: "블록 1개(table)" });
  });

  test("글상자 밖의 표끼리도 칸을 견준다", () => {
    const withTable = (text: string) => {
      const d = sampleDraft();
      question(d, 5).blocks = [
        { type: "table", headerRows: 1, headerCols: 1, rows: [[{ text: "구분" }, { text }]] },
      ];
      return asSession(d);
    };
    const diff = diffSessionFiles(withTable("기준시가"), withTable("기준 시가"));
    expect(brief(diff.entries)).toEqual(["5번 blocks[0].rows[0][1].text 띄어쓰기"]);
  });
});

describe("표 아래의 각주(C-2g 수용 기준 3)", () => {
  const withBlocks = (...blocks: Draft[]) => (d: Draft) => {
    question(d, 5).blocks = blocks;
  };
  const base = withBlocks(footnoteTable(), footnote());

  test("같으면 0건, 글자와 띄어쓰기는 blocks[1].text에서 한 건씩", () => {
    expect(brief(diffOf(base, base).entries)).toEqual([]);
    const other = (text: string) => brief(diffOf(base, withBlocks(footnoteTable(), footnote(text))).entries);
    expect(other("1) 값은 달마다 정한다")).toEqual(["5번 blocks[1].text 글자"]);
    expect(other("1) 값은 해마다정한다")).toEqual(["5번 blocks[1].text 띄어쓰기"]);
  });

  test("한쪽에만 있으면 blocks 구조 한 건이다", () => {
    const { entries } = diffOf(base, withBlocks(footnoteTable()));
    expect(brief(entries)).toEqual(["5번 blocks 구조"]);
    expect(entries[0]).toMatchObject({ a: "블록 2개(table footnote)", b: "블록 1개(table)" });
  });
});

describe("한쪽에만 있는 문항", () => {
  test("(마) 7번을 뺌: 7번이 한쪽에만 있는 문항으로 나오고 불일치로 센다", () => {
    const diff = diffWith((d) => {
      d.questions.splice(questionIndex(d, 7), 1);
    });
    expect(brief(diff.entries)).toEqual(["7번 문항 구조"]);
    expect(formatDiffEntry(diff.entries[0])).toEqual([
      "7번 문항 구조: 한쪽에만 있는 문항입니다(A 있음 / B 없음)",
    ]);
    expect(diff.compared).toBe(18);
    expect(formatDiffSummary(diff)).toBe("불일치 1건(글자 0, 띄어쓰기 0, 구조 1), 문항 18개");
  });

  test("B에만 있는 문항도 나온다", () => {
    const diff = diffOf(
      (d) => d.questions.splice(questionIndex(d, 7), 1),
      () => {},
    );
    expect(formatDiffEntry(diff.entries[0])).toEqual([
      "7번 문항 구조: 한쪽에만 있는 문항입니다(A 없음 / B 있음)",
    ]);
  });
});

describe("쪽으로 좁히기(pages)", () => {
  test("준 쪽의 문항만 견준다: 다른 쪽에만 있는 문항과 다른 쪽의 불일치는 세지 않는다", () => {
    const change = (d: Draft) => {
      // B는 5·6쪽만 따로 옮긴 파일이다. 40번(6쪽)의 보기 하나가 다르다.
      d.questions = d.questions.filter((q: Draft) => q.page >= 5);
      question(d, 40).choices[2] = "798,800,000원";
    };
    expect(diffWith(change).entries).toHaveLength(10); // 1쪽의 9문항이 A에만 있다
    const narrowed = diffWith(change, [5, 6]);
    expect(brief(narrowed.entries)).toEqual(["40번 choices[2] 글자"]);
    expect(narrowed.compared).toBe(10);
    expect(diffWith(change, [5]).entries).toEqual([]);
  });

  test("한쪽에서만 그 쪽에 있다고 적힌 문항도 견준다(page 불일치가 나온다)", () => {
    const diff = diffWith((d) => {
      question(d, 38).page = 5;
    }, [5]);
    expect(brief(diff.entries)).toEqual(["38번 page 구조"]);
    expect(diff.entries[0]).toMatchObject({ a: "6", b: "5" });
  });
});

describe("견준 문항이 없을 때(번호를 맞춰 견준 문항 0개)", () => {
  // "불일치 0건"으로 읽히면 안 된다. 명령(scripts/content-diff.ts)은 이 줄을 찍고 종료 코드 2로 끝낸다.
  const onlyPages = (keep: (page: number) => boolean) => (d: Draft) => {
    d.questions = d.questions.filter((q: Draft) => keep(q.page));
  };

  test("준 쪽에 드는 문항이 두 파일 어디에도 없으면 그렇게 말한다", () => {
    const pages = new Set([9, 10]);
    const diff = diffWith(() => {}, [9, 10]);
    expect(diff.compared).toBe(0);
    expect(diff.entries).toEqual([]);
    expect(formatNothingCompared(diff, { pages })).toBe(
      "견주지 못했습니다: 견준 문항이 없습니다. --pages로 준 9·10쪽에 드는 문항이 A에도 B에도 없습니다",
    );
  });

  test("쪽을 주지 않았고 두 파일에 번호가 같은 문항이 없으면 한쪽에만 있는 번호를 적는다", () => {
    const diff = diffOf(
      onlyPages((page) => page === 1),
      onlyPages((page) => page >= 5),
    );
    expect(diff.compared).toBe(0);
    expect(diff.entries).toHaveLength(19);
    expect(formatNothingCompared(diff)).toBe(
      "견주지 못했습니다: 견준 문항이 없습니다. 두 파일에 번호가 같은 문항이 없습니다(A에만 있는 문항 1~9번, B에만 있는 문항 31~40번)",
    );
  });

  test("준 쪽의 문항이 한쪽 파일에만 있을 때도 같다", () => {
    const pages = new Set([5, 6]);
    const diff = diffWith(
      onlyPages((page) => page === 1),
      [5, 6],
    );
    expect(diff.compared).toBe(0);
    expect(formatNothingCompared(diff, { pages })).toBe(
      "견주지 못했습니다: 견준 문항이 없습니다. --pages로 준 5·6쪽에서 두 파일에 번호가 같은 문항이 없습니다(A에만 있는 문항 31~40번, B에만 있는 문항 없음)",
    );
  });
});

describe("교시 이름", () => {
  test("종목·연도·회차·차수·교시·형별로 만든다", () => {
    expect(sessionLabel(asSession(sampleDraft()))).toBe("gongin 2026년 제37회 1차 1교시(형별 없음)");
    const other = sampleDraft();
    other.session.form = "A";
    other.session.period = 2;
    expect(sessionLabel(asSession(other))).toBe("gongin 2026년 제37회 1차 2교시(A형)");
  });
});
