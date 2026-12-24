// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { validateAnswersFile, validateSessionFile } from "@/lib/content";
import {
  answersOverwriteProblem,
  diffAnswersFiles,
  formatAnswersDiffEntry,
  formatAnswersDiffSummary,
  formatAnswersMergeSummary,
  formatMergedAnswers,
  mergeAnswers,
  serializeAnswersFile,
} from "@/lib/content/answers";
import { ANSWERS_SAMPLE_PATH, answersDraft, type Draft, sampleDraft } from "./helpers";

// 정답 파일의 검증, 두 옮김 견주기, 합치기(C-2c 수용 기준 2·5·6). 파일을 읽지 않는 함수만 본다.
// 명령을 실제로 돌리는 시험은 answers-cli.test.ts에 있다.
// 입력은 지어낸 표본(tests/fixtures/content/answers.sample.json)과 그 사본이다. content/raw/와 .venv/는 읽지 않는다.

function messages(draft: Draft): string[] {
  const result = validateAnswersFile(draft);
  return result.ok ? [] : result.errors.map((error) => `${error.path}: ${error.message}`);
}

function sessionMessages(draft: Draft): string[] {
  const result = validateSessionFile(draft);
  return result.ok ? [] : result.errors.map((error) => `${error.path}: ${error.message}`);
}

/** 표본에서 `change`만 한 사본의 오류 줄. */
function messagesAfter(change: (draft: Draft) => void): string[] {
  const draft = answersDraft();
  change(draft);
  return messages(draft);
}

const ANSWER_22 = "sessions[0].answers[21]";

describe("표본(수용 기준 2)", () => {
  test("지어낸 표본이 통과하고, 복수 정답과 전항 정답이 하나씩 있고, note에 지어낸 것이라고 적혀 있다", () => {
    const draft = answersDraft();
    expect(messages(draft)).toEqual([]);
    const all: number[][] = draft.sessions.flatMap((session: Draft) => session.answers);
    expect(all.filter((answer) => answer.length === 5)).toEqual([[1, 2, 3, 4, 5]]);
    expect(all.filter((answer) => answer.length > 1 && answer.length < 5)).toEqual([[2, 4]]);
    expect(draft.sessions[0].answers[21]).toEqual([2, 4]);
    expect(draft.note).toContain("지어낸");
    expect(draft.note).toContain("실제 시험의 정답이 아니");
    // 실제 종목·회차로 읽히지 않게 종목도 지어낸 이름이다.
    expect(draft.exam.id).toBe("sample");
  });

  test("검증을 통과하면 받은 값을 그대로 돌려준다", () => {
    const draft = answersDraft();
    expect(validateAnswersFile(draft)).toEqual({ ok: true, value: draft });
  });

  test("표본 파일은 serializeAnswersFile이 쓰는 꼴 그대로다(정답은 한 행에 5개)", () => {
    const text = readFileSync(ANSWERS_SAMPLE_PATH, "utf8");
    expect(serializeAnswersFile(answersDraft())).toBe(text);
    expect(text).toContain("        [4], [2, 4], [3], [5], [2],\n");
    expect(text).toContain("        [5], [2], [4], [1], [1, 2, 3, 4, 5],\n");
    expect(text.endsWith("}\n")).toBe(true);
  });
});

describe("정답 배열(수용 기준 2): 1~5의 정수 1개 이상, 오름차순, 중복 없음", () => {
  test.each([
    { value: [3], what: "정답 하나" },
    { value: [2, 4], what: "복수 정답" },
    { value: [1, 2, 3, 4, 5], what: "전항 정답" },
    { value: [1], what: "가장 작은 값" },
    { value: [5], what: "가장 큰 값" },
  ])("$value 는 통과한다($what)", ({ value }) => {
    expect(messagesAfter((d) => (d.sessions[0].answers[21] = value))).toEqual([]);
  });

  test.each([
    { value: [], says: "정답이 1개 이상 있어야 합니다" },
    { value: [0], says: "1 ~ 5의 정수여야 합니다" },
    { value: [6], says: "1 ~ 5의 정수여야 합니다" },
    { value: [4, 2], says: "오름차순으로 적습니다" },
    { value: [2, 2], says: "같은 정답을 두 번 적지 않습니다" },
    { value: 3, says: "정답은 배열이어야 합니다" },
    { value: [1.5], says: "1 ~ 5의 정수여야 합니다" },
    { value: ["3"], says: "1 ~ 5의 정수여야 합니다" },
    { value: [[3]], says: "1 ~ 5의 정수여야 합니다" },
    { value: [null], says: "1 ~ 5의 정수여야 합니다" },
    { value: "2,4", says: "정답은 배열이어야 합니다" },
    { value: null, says: "정답은 배열이어야 합니다" },
    { value: [1, 2, 3, 4, 5, 6], says: "1 ~ 5의 정수여야 합니다" },
    { value: [1, 3, 2], says: "오름차순으로 적습니다" },
  ])("$value 는 sessions[0].answers[21]: 22번: … 한 줄로 걸린다", ({ value, says }) => {
    const lines = messagesAfter((d) => (d.sessions[0].answers[21] = value));
    expect(lines).toHaveLength(1);
    expect(lines[0].startsWith(`${ANSWER_22}: 22번: `)).toBe(true);
    expect(lines[0]).toContain(says);
  });

  test("어긋난 정답이 여럿이면 번호마다 한 줄씩 나온다(첫 오류에서 멈추지 않는다)", () => {
    const lines = messagesAfter((d) => {
      d.sessions[0].answers[0] = [];
      d.sessions[0].answers[39] = [9];
      d.sessions[1].answers[4] = [5, 4, 3, 2, 1];
    });
    expect(lines.map((line) => line.split(": ").slice(0, 2).join(": "))).toEqual([
      "sessions[0].answers[0]: 1번",
      "sessions[0].answers[39]: 40번",
      "sessions[1].answers[4]: 5번",
    ]);
  });
});

describe("머리와 교시(수용 기준 2)", () => {
  test.each([
    { what: "kind가 session", change: (d: Draft) => (d.kind = "session"), path: "kind" },
    { what: "schemaVersion이 2", change: (d: Draft) => (d.schemaVersion = 2), path: "schemaVersion" },
    { what: "exam이 없다", change: (d: Draft) => delete d.exam, path: "exam" },
    { what: "exam.round가 없다", change: (d: Draft) => delete d.exam.round, path: "exam.round" },
    { what: "exam.id가 대문자", change: (d: Draft) => (d.exam.id = "Sample"), path: "exam.id" },
    { what: "exam에 모르는 키", change: (d: Draft) => (d.exam.title = "가"), path: "exam.title" },
    { what: "source.sha256이 짧다", change: (d: Draft) => (d.source.sha256 = "abc"), path: "source.sha256" },
    { what: "source.pdf(교시 파일의 키)를 넣었다", change: (d: Draft) => (d.source.pdf = "가.pdf"), path: "source.pdf" },
    { what: "source.pageCount가 0", change: (d: Draft) => (d.source.pageCount = 0), path: "source.pageCount" },
    { what: "source.artlSeq가 문자열", change: (d: Draft) => (d.source.artlSeq = "1"), path: "source.artlSeq" },
    { what: "source.download가 빈 문자열", change: (d: Draft) => (d.source.download = ""), path: "source.download" },
    { what: "method가 ocr", change: (d: Draft) => (d.method = "ocr"), path: "method" },
    { what: "verification이 ok", change: (d: Draft) => (d.verification = "ok"), path: "verification" },
    { what: "verification이 없다", change: (d: Draft) => delete d.verification, path: "verification" },
    { what: "note가 숫자", change: (d: Draft) => (d.note = 1), path: "note" },
    { what: "맨 위에 모르는 키 complete", change: (d: Draft) => (d.complete = true), path: "complete" },
    { what: "sessions가 빈 배열", change: (d: Draft) => (d.sessions = []), path: "sessions" },
    { what: "sessions가 객체", change: (d: Draft) => (d.sessions = {}), path: "sessions" },
    { what: "교시에 form이 없다", change: (d: Draft) => delete d.sessions[0].form, path: "sessions[0].form" },
    { what: "form이 C", change: (d: Draft) => (d.sessions[1].form = "C"), path: "sessions[1].form" },
    { what: "stage가 0", change: (d: Draft) => (d.sessions[0].stage = 0), path: "sessions[0].stage" },
    { what: "period가 소수", change: (d: Draft) => (d.sessions[0].period = 1.5), path: "sessions[0].period" },
    { what: "answers가 없다", change: (d: Draft) => delete d.sessions[0].answers, path: "sessions[0].answers" },
    { what: "answers가 객체", change: (d: Draft) => (d.sessions[0].answers = { 1: [3] }), path: "sessions[0].answers" },
    { what: "교시에 모르는 키 subject", change: (d: Draft) => (d.sessions[0].subject = "가"), path: "sessions[0].subject" },
    { what: "교시가 배열", change: (d: Draft) => (d.sessions[1] = [1, 1]), path: "sessions[1]" },
  ])("$what → $path 한 줄", ({ change, path }) => {
    const lines = messagesAfter(change);
    expect(lines).toHaveLength(1);
    expect(lines[0].startsWith(`${path}: `)).toBe(true);
  });

  test("(stage, period)가 겹치는 교시는 뒤의 것이 오류다. 형별이 달라도 같다", () => {
    const lines = messagesAfter((d) => {
      d.sessions[1].stage = 1;
    });
    expect(lines).toEqual([
      "sessions[1]: 같은 교시가 앞에 있습니다(1차 1교시, sessions[0]). 교시마다 하나만 적습니다",
    ]);
  });

  test("note는 생략할 수 있고, 정답이 덜 찬 교시(옮기는 중)도 형식에는 맞다", () => {
    expect(messagesAfter((d) => delete d.note)).toEqual([]);
    expect(messagesAfter((d) => (d.sessions[1].answers = []))).toEqual([]);
    expect(messagesAfter((d) => d.sessions.pop())).toEqual([]);
  });

  test("exam의 오류는 교시 파일의 exam에서 나는 줄과 글자까지 같다(같은 꼴이다)", () => {
    const changes: ((exam: Draft) => void)[] = [
      (exam) => (exam.id = "1abc"),
      (exam) => (exam.name = ""),
      (exam) => (exam.year = "2026"),
      (exam) => delete exam.publisher,
      (exam) => (exam.extra = 1),
    ];
    for (const change of changes) {
      const answers = answersDraft();
      change(answers.exam);
      const session = sampleDraft();
      session.exam = structuredClone(answers.exam);
      const fromSession = sessionMessages(session).filter((line) => line.startsWith("exam"));
      expect(fromSession).not.toHaveLength(0);
      expect(messages(answers)).toEqual(fromSession);
    }
    expect(messagesAfter((d) => (d.exam = "gongin"))).toHaveLength(1);
  });

  test.each([{ value: null }, { value: [] }, { value: "answers" }, { value: 3 }])(
    "객체가 아닌 값 $value 는 (맨 위) 한 줄이다",
    ({ value }) => {
      const result = validateAnswersFile(value);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.errors.map((error) => error.path)).toEqual(["(맨 위)"]);
    },
  );
});

describe("두 옮김 견주기(수용 기준 5)", () => {
  function diffAfter(change: (b: Draft) => void, changeA: (a: Draft) => void = () => {}) {
    const a = answersDraft();
    const b = answersDraft();
    changeA(a);
    change(b);
    const diff = diffAnswersFiles(a, b);
    return { diff, lines: diff.entries.map(formatAnswersDiffEntry), last: formatAnswersDiffSummary(diff) };
  }

  test("같은 파일: 불일치 0건, 정답 50개", () => {
    const { lines, last, diff } = diffAfter(() => {});
    expect(lines).toEqual([]);
    expect(last).toBe("불일치 0건, 정답 50개");
    expect(diff.compared).toBe(50);
  });

  test("B의 22번을 [2]로: 1차 1교시 22번 정답: A [2, 4] / B [2]", () => {
    const { lines, last } = diffAfter((b) => (b.sessions[0].answers[21] = [2]));
    expect(lines).toEqual(["1차 1교시 22번 정답: A [2, 4] / B [2]"]);
    expect(last).toBe("불일치 1건, 정답 50개");
  });

  test("여러 교시의 여러 번호: 교시·번호 순으로 한 줄씩", () => {
    const { lines, last } = diffAfter((b) => {
      b.sessions[1].answers[4] = [5];
      b.sessions[0].answers[39] = [1];
      b.sessions[0].answers[0] = [5];
    });
    expect(lines).toEqual([
      "1차 1교시 1번 정답: A [4] / B [5]",
      "1차 1교시 40번 정답: A [2] / B [1]",
      "2차 1교시 5번 정답: A [1, 2, 3, 4, 5] / B [5]",
    ]);
    expect(last).toBe("불일치 3건, 정답 50개");
  });

  test("교시의 순서가 달라도 (stage, period)로 맞춘다", () => {
    const { lines, last } = diffAfter((b) => b.sessions.reverse());
    expect(lines).toEqual([]);
    expect(last).toBe("불일치 0건, 정답 50개");
  });

  test("형별이 다르면 한 줄이다", () => {
    const { lines } = diffAfter((b) => (b.sessions[1].form = null));
    expect(lines).toEqual(['2차 1교시 형별: A "A" / B null']);
  });

  test("정답 개수가 다르면 한 줄로 알리고, 두 쪽에 다 있는 번호까지만 견준다", () => {
    const { lines, last } = diffAfter((b) => {
      b.sessions[0].answers.pop();
      b.sessions[0].answers[0] = [1];
    });
    expect(lines).toEqual([
      "1차 1교시 정답 개수: A 40개 / B 39개",
      "1차 1교시 1번 정답: A [4] / B [1]",
    ]);
    expect(last).toBe("불일치 2건, 정답 49개");
  });

  test("한쪽에만 있는 교시는 한 줄이고 견준 정답에 들지 않는다", () => {
    const { lines, last } = diffAfter((b) => b.sessions.pop());
    expect(lines).toEqual(["2차 1교시: 한쪽에만 있는 교시입니다(A 정답 10개 / B 없음)"]);
    expect(last).toBe("불일치 1건, 정답 40개");
    const other = diffAfter(
      (b) => b.sessions.shift(),
      (a) => a.sessions.pop(),
    );
    expect(other.lines).toEqual([
      "1차 1교시: 한쪽에만 있는 교시입니다(A 정답 40개 / B 없음)",
      "2차 1교시: 한쪽에만 있는 교시입니다(A 없음 / B 정답 10개)",
    ]);
    expect(other.diff.compared).toBe(0);
  });

  test("verification, note, source, method는 견주지 않는다", () => {
    const { lines, last } = diffAfter((b) => {
      b.verification = "independent";
      delete b.note;
      b.source = { artlSeq: 9, download: "다른 파일.pdf", sha256: "f".repeat(64), pageCount: 3 };
      b.method = "text";
    });
    expect(lines).toEqual([]);
    expect(last).toBe("불일치 0건, 정답 50개");
  });
});

describe("합치기(수용 기준 6)", () => {
  test("같은 두 파일: verification은 independent, note는 없고, 정답은 그대로다", () => {
    const result = mergeAnswers(answersDraft(), answersDraft());
    if (!result.ok) throw new Error(result.problems.join("\n"));
    expect(result.file.verification).toBe("independent");
    expect("note" in result.file).toBe(false);
    expect(result.count).toBe(50);
    const sample = answersDraft();
    expect(result.file.sessions).toEqual(sample.sessions);
    expect(result.file.exam).toEqual(sample.exam);
    expect(result.file.source).toEqual(sample.source);
    expect(result.text).toBe(serializeAnswersFile(result.file));
    expect(JSON.parse(result.text)).toEqual(result.file);
    expect(validateAnswersFile(JSON.parse(result.text)).ok).toBe(true);
    expect(formatMergedAnswers(result)).toBe(
      "answers: 통과(정답 50개: 1차 1교시 40개, 2차 1교시 10개. part와 recheck 불일치 0건)",
    );
    expect(formatAnswersMergeSummary(result)).toBe(
      "합친 정답 파일: 교시 2개, 정답 50개, verification: independent",
    );
  });

  test("part에 적힌 verification과 키·교시의 순서는 결과를 바꾸지 않는다(바이트까지 같다)", () => {
    const base = mergeAnswers(answersDraft(), answersDraft());
    const part = answersDraft();
    part.verification = "independent";
    part.sessions.reverse();
    const shuffled = Object.fromEntries(Object.entries(part).reverse());
    const again = mergeAnswers(shuffled, answersDraft());
    if (!base.ok || !again.ok) throw new Error("합치지 못했다");
    expect(again.text).toBe(base.text);
    expect(again.file.sessions.map((session) => [session.stage, session.period])).toEqual([
      [1, 1],
      [2, 1],
    ]);
  });

  test("머리(source, method)는 part의 것이다", () => {
    const recheck = answersDraft();
    recheck.source.artlSeq = 99;
    recheck.method = "text";
    const result = mergeAnswers(answersDraft(), recheck);
    if (!result.ok) throw new Error(result.problems.join("\n"));
    expect(result.file.source.artlSeq).toBe(1);
    expect(result.file.method).toBe("image");
  });

  function problemsAfter(changeRecheck: (b: Draft) => void, changePart: (a: Draft) => void = () => {}) {
    const part = answersDraft();
    const recheck = answersDraft();
    changePart(part);
    changeRecheck(recheck);
    const result = mergeAnswers(part, recheck);
    if (result.ok) throw new Error("합쳐졌다");
    return result.problems;
  }

  test("불일치가 1건이라도 있으면 합치지 않는다", () => {
    expect(problemsAfter((b) => (b.sessions[0].answers[21] = [2]))).toEqual([
      "part(A)와 recheck(B): 1차 1교시 22번 정답: A [2, 4] / B [2]",
      "part와 recheck가 같지 않습니다: 불일치 1건, 정답 50개. npm run content:diff로 봅니다",
    ]);
  });

  test("형식에 어긋난 파일은 합치지 않는다(part, recheck 어느 쪽이든)", () => {
    const fromRecheck = problemsAfter((b) => (b.sessions[0].answers[21] = [4, 2]));
    expect(fromRecheck).toHaveLength(1);
    expect(fromRecheck[0]).toContain("recheck가 정답 파일 형식에 어긋납니다(1건. 첫 오류: sessions[0].answers[21]: 22번: ");
    const fromPart = problemsAfter(
      () => {},
      (a) => delete a.source,
    );
    expect(fromPart).toHaveLength(1);
    expect(fromPart[0]).toContain("part가 정답 파일 형식에 어긋납니다(1건. 첫 오류: source: ");
    // 둘 다 어긋나면 둘 다 말한다.
    expect(
      problemsAfter(
        (b) => (b.kind = "session"),
        (a) => (a.method = "ocr"),
      ),
    ).toHaveLength(2);
  });

  test("정답이 하나도 없으면(견준 정답 0개) 합치지 않는다", () => {
    const empty = (d: Draft) => d.sessions.forEach((session: Draft) => (session.answers = []));
    expect(problemsAfter(empty, empty)).toEqual([
      "part(A)와 recheck(B)를 견주지 못했습니다: 견준 정답이 없습니다. 두 파일에 같은 교시의 같은 번호가 하나도 없습니다",
    ]);
  });

  test("exam이 다르면 합치지 않는다", () => {
    const problems = problemsAfter((b) => (b.exam.round = 2));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("part와 recheck의 exam이 다릅니다(다른 키: round.");
  });

  test("한쪽에만 있는 교시, 다른 형별, 다른 정답 개수도 불일치다", () => {
    expect(problemsAfter((b) => b.sessions.pop())[0]).toContain("한쪽에만 있는 교시입니다");
    expect(problemsAfter((b) => (b.sessions[1].form = "B"))[0]).toContain('2차 1교시 형별: A "A" / B "B"');
    expect(problemsAfter((b) => b.sessions[0].answers.pop())[0]).toContain("1차 1교시 정답 개수: A 40개 / B 39개");
  });

  describe("덮어쓰기 보호", () => {
    const merged = (() => {
      const result = mergeAnswers(answersDraft(), answersDraft());
      if (!result.ok) throw new Error("합치지 못했다");
      return result.file;
    })();

    test("같은 회차의 정답 파일은 덮어쓴다", () => {
      expect(answersOverwriteProblem(answersDraft(), merged)).toBeNull();
      expect(answersOverwriteProblem(structuredClone(merged), merged)).toBeNull();
    });

    test("교시 파일이나 꼴을 알 수 없는 파일은 덮어쓰지 않는다", () => {
      expect(answersOverwriteProblem(sampleDraft(), merged)).toContain('정답 파일이 아닙니다(kind: "session")');
      expect(answersOverwriteProblem([], merged)).toContain("정답 파일이 아닙니다");
      expect(answersOverwriteProblem({ kind: "answers", exam: merged.exam }, merged)).toContain(
        "sessions를 읽을 수 없어",
      );
    });

    test("다른 회차의 정답 파일은 덮어쓰지 않는다", () => {
      const other = answersDraft();
      other.exam.year = 1999;
      expect(answersOverwriteProblem(other, merged)).toContain("다른 회차의 파일입니다");
    });

    test("이미 있는 정답 가운데 합친 결과에 없는 것이 있으면 덮어쓰지 않는다", () => {
      const more = answersDraft();
      more.sessions[1].answers.push([3]);
      more.sessions.push({ stage: 2, period: 2, form: null, answers: [[1], [2]] });
      expect(answersOverwriteProblem(more, merged)).toBe(
        "이미 있는 파일의 정답 가운데 합친 결과에 없는 것이 있습니다(2차 1교시 11개 → 10개, 2차 2교시 2개 → 0개)",
      );
    });
  });
});
