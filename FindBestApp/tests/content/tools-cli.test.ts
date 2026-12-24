// @vitest-environment node
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import {
  type Draft,
  questionIndex,
  runNpmScript,
  runScript,
  SAMPLE_PATH,
  sampleDraft,
  STRUCTURE_MUTATIONS,
} from "./helpers";

// 구조 견주기(npm run content:structure)와 두 옮김 견주기(npm run content:diff)를 실제로 돌려 본다
// (C-4a 수용 기준 8~10). 어긋난 사본은 저장소 밖의 임시 폴더에 둔다.
// 견주는 상대는 커밋된 구조 요약(content/structure/)과 표본뿐이다. 원본 PDF와 Python 도구는 쓰지 않는다.

// 시험마다 명령(node 프로세스)을 한 번 넘게 띄운다. 기기가 바쁘면 한 번에 1초 넘게 걸리므로 넉넉히 둔다.
vi.setConfig({ testTimeout: 30_000 });

let dir = "";

beforeAll(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "content-tools-"));
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

function write(name: string, content: unknown): string {
  const file = path.join(dir, name);
  writeFileSync(file, typeof content === "string" ? content : JSON.stringify(content, null, 2));
  return file;
}

/** S의 사본을 바꿔 임시 폴더에 쓴다. */
function copyWith(name: string, change: (draft: Draft) => void): string {
  const draft = sampleDraft();
  change(draft);
  return write(name, draft);
}

function question(draft: Draft, number: number): Draft {
  return draft.questions[questionIndex(draft, number)];
}

const STACK_LINE = /^ {4}at /m;
const SUMMARY = /^불일치 (\d+)건\(글자 (\d+), 띄어쓰기 (\d+), 구조 (\d+)\), 문항 (\d+)개$/;

function lastLine(stdout: string): string {
  return stdout.trimEnd().split("\n").at(-1) ?? "";
}

/** `<파일 경로>: ` 머리를 뗀 줄들. 그 머리로 시작하지 않는 줄이 있으면 던진다. */
function linesOf(stdout: string, file: string): string[] {
  const head = `${file}: `;
  return stdout
    .trimEnd()
    .split("\n")
    .map((line) => {
      if (!line.startsWith(head)) throw new Error(`"${head}"로 시작하지 않는 줄: ${line}`);
      return line.slice(head.length);
    });
}

describe("content:structure", () => {
  test("표본 S: 종료 코드 0, 견준 쪽은 1·5·6쪽이고 어긋난 곳이 0이다. 경고도 없다", () => {
    const result = runScript("content:structure", [SAMPLE_PATH]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    expect(linesOf(result.stdout, SAMPLE_PATH)).toEqual([
      '원본의 구조 요약: content/structure/gongin/2026.json의 "2026년 제37회 공인중개사 1차 1교시 문제지.pdf"',
      "견준 쪽 1·5·6쪽, 어긋난 곳 0",
    ]);
  });

  test("--pages 1-2: 문항이 없는 2쪽도 견주어 글상자 3 대 0, 밑줄 4 대 0으로 어긋난다", () => {
    const result = runScript("content:structure", [SAMPLE_PATH, "--pages", "1-2"]);
    expect(result.status).toBe(1);
    expect(linesOf(result.stdout, SAMPLE_PATH).slice(1)).toEqual([
      "2쪽 글상자: 원본 3, 옮긴 파일 0(옮긴 문항 없음)",
      "2쪽 밑줄: 원본 4, 옮긴 파일 0(옮긴 문항 없음)",
      "견준 쪽 1·2·5·6쪽, 어긋난 곳 2",
    ]);
  });

  test("--pages=5 꼴도 받고, 이미 견주는 쪽이면 달라지는 것이 없다", () => {
    const result = runScript("content:structure", ["--pages=5", SAMPLE_PATH]);
    expect(result.status).toBe(0);
    expect(lastLine(result.stdout)).toBe(`${SAMPLE_PATH}: 견준 쪽 1·5·6쪽, 어긋난 곳 0`);
  });

  describe("어긋난 사본(수용 기준 9): 종료 코드 1, 줄마다 쪽·종류·원본 값·옮긴 파일 값", () => {
    const EXPECTED_LINES: Record<string, string[]> = {
      가: ["1쪽 글상자: 원본 5, 옮긴 파일 4(옮긴 문항 1~9번)"],
      나: ["1쪽 밑줄: 원본 1, 옮긴 파일 0(옮긴 문항 1~9번)"],
      다: ["6쪽 표: 원본 3 × 5, 옮긴 파일 2 × 5(옮긴 문항 38~40번)"],
      라: [
        "5쪽 밑줄: 원본 1, 옮긴 파일 2(옮긴 문항 31~38번)",
        "6쪽 밑줄: 원본 1, 옮긴 파일 0(옮긴 문항 39, 40번)",
      ],
      마: [
        "6번 쪽 순서: page가 번호 순서에서 줄어듭니다(5번 2쪽 → 6번 1쪽)",
        "2쪽 글상자: 원본 3, 옮긴 파일 0(옮긴 문항 5번)",
        "2쪽 밑줄: 원본 4, 옮긴 파일 0(옮긴 문항 5번)",
      ],
    };

    test.each(STRUCTURE_MUTATIONS)("($row) $what", (mutation) => {
      const file = copyWith(`structure-${mutation.row}.json`, mutation.apply);
      const result = runScript("content:structure", [file]);
      expect(result.status).toBe(1);
      expect(result.output).not.toMatch(STACK_LINE);
      const lines = linesOf(result.stdout, file);
      const expected = EXPECTED_LINES[mutation.row];
      expect(lines.slice(1, -1)).toEqual(expected);
      expect(lines.at(-1)).toMatch(new RegExp(`, 어긋난 곳 ${expected.length}$`));
    });
  });

  test("구조 요약을 찾지 못하면(source.sha256이 다름) 종료 코드가 0이 아니고 까닭을 말한다", () => {
    const file = copyWith("other-hash.json", (d) => {
      d.source.sha256 = "0".repeat(64);
    });
    const result = runScript("content:structure", [file]);
    expect(result.status).toBe(2);
    expect(result.stdout).toContain("견주지 못했습니다");
    expect(result.stdout).toContain("source.sha256이 같은 것이 없습니다");
    expect(result.output).not.toMatch(STACK_LINE);
  });

  test("구조 요약에 그 이름의 PDF가 없으면(source.pdf가 다름) 종료 코드 2", () => {
    const file = copyWith("other-pdf.json", (d) => {
      d.source.pdf = "없는 문제지.pdf";
    });
    const result = runScript("content:structure", [file]);
    expect(result.status).toBe(2);
    expect(result.stdout).toContain("없는 문제지.pdf");
  });

  test("형식에 어긋난 파일은 견주지 않는다: 오류 줄을 찍고 종료 코드 2", () => {
    const file = copyWith("invalid.json", (d) => {
      question(d, 1).choices.pop();
    });
    const result = runScript("content:structure", [file]);
    expect(result.status).toBe(2);
    expect(result.stdout).toContain(`${file}: questions[0].choices: 1번: `);
    expect(result.stdout).toContain("npm run content:check를 먼저 통과시킵니다");
  });

  test("읽을 수 없는 파일, 없는 파일, 인자 없음, 잘못된 --pages: 종료 코드 2이고 스택 추적이 없다", () => {
    const brace = write("brace.json", "{");
    for (const args of [
      [brace],
      [path.join(dir, "없는-파일.json")],
      [],
      [SAMPLE_PATH, "--pages"],
      [SAMPLE_PATH, "--pages", "0"],
      [SAMPLE_PATH, "--pages", "4-1"],
      [SAMPLE_PATH, "--pages", "13"],
      [SAMPLE_PATH, "--page", "1"],
    ]) {
      const result = runScript("content:structure", args);
      expect({ args, status: result.status }).toEqual({ args, status: 2 });
      expect(result.output).not.toMatch(STACK_LINE);
      expect(result.stdout).not.toBe("");
    }
  }, 30_000); // 명령을 여덟 번 띄운다

  test("파일을 여럿 주면 모두 견주고, 하나라도 어긋나면 종료 코드 1이다", () => {
    const bad = copyWith("structure-multi.json", STRUCTURE_MUTATIONS[0].apply);
    const result = runScript("content:structure", [SAMPLE_PATH, bad]);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain(`${SAMPLE_PATH}: 견준 쪽 1·5·6쪽, 어긋난 곳 0`);
    expect(result.stdout).toContain(`${bad}: 견준 쪽 1·5·6쪽, 어긋난 곳 1`);
  });

  test("npm run content:structure -- <파일> [--pages …]: 인자가 그대로 넘어가고 종료 코드가 전해진다", () => {
    const relative = "tests/fixtures/content/gongin-2026-1-1.sample.json";
    const ok = runNpmScript("content:structure", [relative]);
    expect(ok.status).toBe(0);
    expect(ok.stdout).toContain(`${relative}: 견준 쪽 1·5·6쪽, 어긋난 곳 0`);
    const bad = runNpmScript("content:structure", [relative, "--pages", "1-2"]);
    expect(bad.status).toBe(1);
    expect(bad.stdout).toContain(`${relative}: 2쪽 글상자: 원본 3, 옮긴 파일 0`);
  }, 30_000);
});

describe("content:diff", () => {
  test("S와 S: 불일치 0건, 종료 코드 0, 경고 없음", () => {
    const result = runScript("content:diff", [SAMPLE_PATH, SAMPLE_PATH]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    expect(result.stdout.trimEnd().split("\n")).toEqual([
      `A: ${SAMPLE_PATH}`,
      `B: ${SAMPLE_PATH}`,
      "불일치 0건(글자 0, 띄어쓰기 0, 구조 0), 문항 19개",
    ]);
  });

  const CASES: {
    row: string;
    what: string;
    change: (draft: Draft) => void;
    head: string | null;
    summary: string;
  }[] = [
    {
      row: "가",
      what: "31번 지문의 60%를 → 60 %를",
      change: (d) => {
        question(d, 31).stem = question(d, 31).stem.replace("60%를", "60 %를");
      },
      head: "31번 stem 띄어쓰기: 55번째 글자부터 다릅니다",
      summary: "불일치 1건(글자 0, 띄어쓰기 1, 구조 0), 문항 19개",
    },
    {
      row: "나",
      what: "40번 choices[2]의 793,800,000원 → 798,800,000원",
      change: (d) => {
        question(d, 40).choices[2] = "798,800,000원";
      },
      head: "40번 choices[2] 글자: 3번째 글자부터 다릅니다",
      summary: "불일치 1건(글자 1, 띄어쓰기 0, 구조 0), 문항 19개",
    },
    {
      row: "다",
      what: "40번 글상자 둘째 항목의 level 0 → 1",
      change: (d) => {
        question(d, 40).blocks[0].items[1].level = 1;
      },
      head: "40번 blocks[0].items[1].level 구조: A 0 / B 1",
      summary: "불일치 1건(글자 0, 띄어쓰기 0, 구조 1), 문항 19개",
    },
    {
      row: "라",
      what: "40번 표의 headerCols 0 → 1",
      change: (d) => {
        question(d, 40).blocks[0].items[7].headerCols = 1;
      },
      head: "40번 blocks[0].items[7].headerCols 구조: A 0 / B 1",
      summary: "불일치 1건(글자 0, 띄어쓰기 0, 구조 1), 문항 19개",
    },
    {
      row: "마",
      what: "7번을 뺌",
      change: (d) => {
        d.questions.splice(questionIndex(d, 7), 1);
      },
      head: "7번 문항 구조: 한쪽에만 있는 문항입니다(A 있음 / B 없음)",
      summary: "불일치 1건(글자 0, 띄어쓰기 0, 구조 1), 문항 18개",
    },
    {
      row: "바",
      what: "verification만 바꿈",
      change: (d) => {
        for (const q of d.questions) q.verification = "independent";
      },
      head: null,
      summary: "불일치 0건(글자 0, 띄어쓰기 0, 구조 0), 문항 19개",
    },
  ];

  test.each(CASES)("($row) $what", ({ row, change, head, summary }) => {
    const file = copyWith(`diff-${row}.json`, change);
    const result = runScript("content:diff", [SAMPLE_PATH, file]);
    expect(result.status).toBe(head === null ? 0 : 1);
    expect(result.output).not.toMatch(STACK_LINE);
    expect(lastLine(result.stdout)).toBe(summary);
    expect(lastLine(result.stdout)).toMatch(SUMMARY);
    if (head !== null) {
      expect(result.stdout.split("\n").filter((line) => line.startsWith(head))).toHaveLength(1);
    }
  });

  test("(가) 글의 불일치는 첫 줄 아래에 두 글을 통째로 찍는다. 글 규칙에 어긋난 파일도 견준다(알림 한 줄)", () => {
    const file = copyWith("diff-space.json", CASES[0].change);
    const result = runScript("content:diff", [SAMPLE_PATH, file]);
    const lines = result.stdout.trimEnd().split("\n");
    expect(lines[0]).toContain(`알림: B(${file})는 글 규칙에 어긋난 곳이 1건 있습니다`);
    const at = lines.findIndex((line) => line.startsWith("31번 stem 띄어쓰기"));
    expect(lines[at + 1]).toMatch(/^ {4}A: .*60%를 은행에서/);
    expect(lines[at + 2]).toMatch(/^ {4}B: .*60 %를 은행에서/);
  });

  test("(나) 금액 한 글자: 두 글과 처음 달라지는 글자 자리가 찍힌다", () => {
    const file = copyWith("diff-char.json", CASES[1].change);
    const result = runScript("content:diff", [SAMPLE_PATH, file]);
    expect(result.stdout.trimEnd().split("\n").slice(2)).toEqual([
      '40번 choices[2] 글자: 3번째 글자부터 다릅니다(A "793,800,000원" / B "798,800,000원")',
      "    A: 793,800,000원",
      "    B: 798,800,000원",
      "불일치 1건(글자 1, 띄어쓰기 0, 구조 0), 문항 19개",
    ]);
  });

  test("--pages 5-6: 그 쪽의 문항만 견준다(다른 쪽에만 있는 문항을 세지 않는다)", () => {
    const file = copyWith("diff-pages.json", (d) => {
      d.questions = d.questions.filter((q: Draft) => q.page >= 5);
    });
    const all = runScript("content:diff", [SAMPLE_PATH, file]);
    expect(all.status).toBe(1);
    expect(lastLine(all.stdout)).toBe("불일치 9건(글자 0, 띄어쓰기 0, 구조 9), 문항 10개");
    const narrowed = runScript("content:diff", [SAMPLE_PATH, file, "--pages", "5-6"]);
    expect(narrowed.status).toBe(0);
    expect(lastLine(narrowed.stdout)).toBe("불일치 0건(글자 0, 띄어쓰기 0, 구조 0), 문항 10개");
  });

  test("견준 문항이 0개이면 불일치 0건으로 끝내지 않는다: 종료 코드 2이고 견준 문항이 없다고 말한다", () => {
    const firstPage = copyWith("diff-first-page.json", (d) => {
      d.questions = d.questions.filter((q: Draft) => q.page === 1);
    });
    const laterPages = copyWith("diff-later-pages.json", (d) => {
      d.questions = d.questions.filter((q: Draft) => q.page >= 5);
    });
    const cases: { args: string[]; last: string }[] = [
      {
        // 표본에는 9·10쪽의 문항이 없다.
        args: [SAMPLE_PATH, SAMPLE_PATH, "--pages", "9-10"],
        last: "견주지 못했습니다: 견준 문항이 없습니다. --pages로 준 9·10쪽에 드는 문항이 A에도 B에도 없습니다",
      },
      {
        // source.pageCount(12) 밖의 쪽.
        args: [SAMPLE_PATH, SAMPLE_PATH, "--pages", "99"],
        last: "견주지 못했습니다: 견준 문항이 없습니다. --pages로 준 99쪽에 드는 문항이 A에도 B에도 없습니다",
      },
      {
        // --pages 없이 두 파일에 번호가 같은 문항이 하나도 없다.
        args: [firstPage, laterPages],
        last: "견주지 못했습니다: 견준 문항이 없습니다. 두 파일에 번호가 같은 문항이 없습니다(A에만 있는 문항 1~9번, B에만 있는 문항 31~40번)",
      },
      {
        // 준 쪽의 문항이 한쪽 파일에만 있다(묶음을 잘못 고른 재옮김 파일).
        args: [SAMPLE_PATH, firstPage, "--pages", "5-6"],
        last: "견주지 못했습니다: 견준 문항이 없습니다. --pages로 준 5·6쪽에서 두 파일에 번호가 같은 문항이 없습니다(A에만 있는 문항 31~40번, B에만 있는 문항 없음)",
      },
    ];
    for (const { args, last } of cases) {
      const result = runScript("content:diff", args);
      expect({ args, status: result.status }).toEqual({ args, status: 2 });
      expect(lastLine(result.stdout)).toBe(last);
      expect(result.stdout).not.toContain("불일치 0건");
      expect(result.stdout).not.toMatch(/^불일치 \d+건/m);
      expect(result.output).not.toMatch(STACK_LINE);
    }
  }, 30_000); // 명령을 네 번 띄운다

  test("견주지 못하는 경우: 종료 코드 2이고 스택 추적이 없다", () => {
    const broken = copyWith("diff-broken.json", (d) => {
      question(d, 1).choices.pop();
    });
    const otherSession = copyWith("diff-other-session.json", (d) => {
      d.session.period = 2;
    });
    const cases: { args: string[]; includes: string }[] = [
      { args: [SAMPLE_PATH, broken], includes: "구조가 교시 파일 형식에 어긋납니다" },
      { args: [SAMPLE_PATH, otherSession], includes: "서로 다른 교시의 파일입니다" },
      { args: [SAMPLE_PATH, path.join(dir, "없는-파일.json")], includes: "파일이 없습니다" },
      { args: [SAMPLE_PATH, write("diff-brace.json", "{")], includes: "JSON으로 읽을 수 없습니다" },
      { args: [SAMPLE_PATH], includes: "파일을 둘 줍니다" },
      { args: [], includes: "파일을 둘 줍니다" },
      { args: [SAMPLE_PATH, SAMPLE_PATH, "--pages", "x"], includes: "--pages" },
    ];
    for (const { args, includes } of cases) {
      const result = runScript("content:diff", args);
      expect({ args, status: result.status }).toEqual({ args, status: 2 });
      expect(result.stdout).toContain(includes);
      expect(result.output).not.toMatch(STACK_LINE);
    }
  }, 30_000); // 명령을 일곱 번 띄운다

  test("npm run content:diff -- <A> <B>: 인자가 그대로 넘어가고 종료 코드가 전해진다", () => {
    const relative = "tests/fixtures/content/gongin-2026-1-1.sample.json";
    const same = runNpmScript("content:diff", [relative, relative]);
    expect(same.status).toBe(0);
    expect(same.stdout).toContain("불일치 0건");
    const file = copyWith("diff-npm.json", CASES[1].change);
    const different = runNpmScript("content:diff", [relative, file]);
    expect(different.status).toBe(1);
    expect(lastLine(different.stdout)).toBe("불일치 1건(글자 1, 띄어쓰기 0, 구조 0), 문항 19개");
  }, 30_000);
});
