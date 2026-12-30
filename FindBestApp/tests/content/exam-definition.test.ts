// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { sessionPlanOf, validateExamDefinition } from "@/lib/content";
import { type Draft, examDefinitionDraft, ROOT } from "./helpers";

// 종목 정의의 검증기(C-2c 수용 기준 1). 입력은 실제 종목 정의(content/exams/gongin/exam.json)와 그 사본이다.
// 값 자체(교시 구성, 100·100·50분, 합격 기준)는 exams.test.ts가 본다.

function messages(draft: Draft): string[] {
  const result = validateExamDefinition(draft);
  return result.ok ? [] : result.errors.map((error) => `${error.path}: ${error.message}`);
}

function messagesAfter(change: (draft: Draft) => void): string[] {
  const draft = examDefinitionDraft();
  change(draft);
  return messages(draft);
}

test("실제 종목 정의가 통과하고, 출처 주소는 docs/facts.md \"시험 시간\"에 적힌 큐넷 시험정보 화면이다", () => {
  const draft = examDefinitionDraft();
  expect(validateExamDefinition(draft)).toEqual({ ok: true, value: draft });
  const facts = readFileSync(path.join(ROOT, "docs", "facts.md"), "utf8");
  const start = facts.indexOf("\n### 시험 시간\n");
  expect(start).toBeGreaterThan(-1);
  const section = facts.slice(start, facts.indexOf("\n## ", start + 1));
  expect(section).toContain(`\`${draft.source.url}\``);
  // 시험 시간과 합격 기준도 그 절에 적힌 값이다.
  for (const piece of ["**100분**", "**50분**", "매 과목 40점 이상, 전 과목 평균 60점 이상", "매 과목 100점을 만점"]) {
    expect(section).toContain(piece);
  }
});

test("합격 판정을 차수별로 묶는 방법은 담지 않는다(키가 passing의 셋뿐이다)", () => {
  expect(Object.keys(examDefinitionDraft().passing)).toEqual(["subjectFullScore", "subjectMin", "averageMin"]);
  expect(messagesAfter((d) => (d.passing.byStage = true))).toEqual(["passing.byStage: 모르는 키입니다"]);
});

describe("어긋난 사본은 path와 함께 걸린다", () => {
  test.each([
    { what: "맨 위에 모르는 키", change: (d: Draft) => (d.subjects = []), path: "subjects" },
    { what: "교시에 모르는 키", change: (d: Draft) => (d.sessions[0].form = null), path: "sessions[0].form" },
    { what: "source에 모르는 키", change: (d: Draft) => (d.source.note = "가"), path: "source.note" },
    { what: "kind가 없다", change: (d: Draft) => delete d.kind, path: "kind" },
    { what: "schemaVersion이 없다", change: (d: Draft) => delete d.schemaVersion, path: "schemaVersion" },
    { what: "id가 없다", change: (d: Draft) => delete d.id, path: "id" },
    { what: "name이 없다", change: (d: Draft) => delete d.name, path: "name" },
    { what: "publisher가 없다", change: (d: Draft) => delete d.publisher, path: "publisher" },
    { what: "sessions가 없다", change: (d: Draft) => delete d.sessions, path: "sessions" },
    { what: "passing이 없다", change: (d: Draft) => delete d.passing, path: "passing" },
    { what: "source가 없다", change: (d: Draft) => delete d.source, path: "source" },
    { what: "교시에 minutes가 없다", change: (d: Draft) => delete d.sessions[2].minutes, path: "sessions[2].minutes" },
    { what: "교시에 questionCount가 없다", change: (d: Draft) => delete d.sessions[1].questionCount, path: "sessions[1].questionCount" },
    { what: "passing.averageMin이 없다", change: (d: Draft) => delete d.passing.averageMin, path: "passing.averageMin" },
    { what: "source.checkedOn이 없다", change: (d: Draft) => delete d.source.checkedOn, path: "source.checkedOn" },
    { what: "kind가 session", change: (d: Draft) => (d.kind = "session"), path: "kind" },
    { what: "schemaVersion이 2", change: (d: Draft) => (d.schemaVersion = 2), path: "schemaVersion" },
    { what: "id가 대문자", change: (d: Draft) => (d.id = "Gongin"), path: "id" },
    { what: "name이 빈 문자열", change: (d: Draft) => (d.name = ""), path: "name" },
    { what: "sessions가 빈 배열", change: (d: Draft) => (d.sessions = []), path: "sessions" },
    { what: "minutes가 0", change: (d: Draft) => (d.sessions[0].minutes = 0), path: "sessions[0].minutes" },
    { what: "minutes가 소수", change: (d: Draft) => (d.sessions[0].minutes = 99.5), path: "sessions[0].minutes" },
    { what: "minutes가 문자열", change: (d: Draft) => (d.sessions[0].minutes = "100"), path: "sessions[0].minutes" },
    { what: "questionCount가 0", change: (d: Draft) => (d.sessions[2].questionCount = 0), path: "sessions[2].questionCount" },
    { what: "questionCount가 음수", change: (d: Draft) => (d.sessions[2].questionCount = -40), path: "sessions[2].questionCount" },
    { what: "stage가 0", change: (d: Draft) => (d.sessions[0].stage = 0), path: "sessions[0].stage" },
    { what: "subjectFullScore가 0", change: (d: Draft) => (d.passing.subjectFullScore = 0), path: "passing.subjectFullScore" },
    { what: "subjectMin이 만점보다 크다", change: (d: Draft) => (d.passing.subjectMin = 101), path: "passing.subjectMin" },
    { what: "subjectMin이 음수", change: (d: Draft) => (d.passing.subjectMin = -1), path: "passing.subjectMin" },
    { what: "averageMin이 만점보다 크다", change: (d: Draft) => (d.passing.averageMin = 100.5), path: "passing.averageMin" },
    { what: "averageMin이 음수", change: (d: Draft) => (d.passing.averageMin = -0.5), path: "passing.averageMin" },
    { what: "averageMin이 문자열", change: (d: Draft) => (d.passing.averageMin = "60"), path: "passing.averageMin" },
    { what: "source.url이 주소가 아니다", change: (d: Draft) => (d.source.url = "큐넷"), path: "source.url" },
    { what: "source.checkedOn이 날짜 꼴이 아니다", change: (d: Draft) => (d.source.checkedOn = "2026.12.24."), path: "source.checkedOn" },
    { what: "source.checkedOn이 없는 날이다", change: (d: Draft) => (d.source.checkedOn = "2026-02-30"), path: "source.checkedOn" },
    { what: "source.appliesTo가 빈 문자열", change: (d: Draft) => (d.source.appliesTo = ""), path: "source.appliesTo" },
  ])("$what → $path 한 줄", ({ change, path }) => {
    const lines = messagesAfter(change);
    expect(lines).toHaveLength(1);
    expect(lines[0].startsWith(`${path}: `)).toBe(true);
  });

  test("겹치는 (stage, period)는 뒤의 것이 오류다", () => {
    expect(messagesAfter((d) => (d.sessions[2].period = 1))).toEqual([
      "sessions[2]: 같은 교시가 앞에 있습니다(2차 1교시, sessions[1]). 교시마다 하나만 적습니다",
    ]);
  });

  test("메시지에 범위와 지금 값이 있다", () => {
    expect(messagesAfter((d) => (d.passing.subjectMin = 101))).toEqual([
      "passing.subjectMin: 0 ~ 100(subjectFullScore) 안의 수여야 합니다(지금 101)",
    ]);
    expect(messagesAfter((d) => (d.sessions[0].minutes = 0))).toEqual([
      "sessions[0].minutes: 1 이상 정수여야 합니다(지금 0)",
    ]);
    expect(messagesAfter((d) => delete d.sessions[0].questionCount)).toEqual([
      "sessions[0].questionCount: 필요한 키가 없습니다",
    ]);
  });

  test("경계값: subjectMin·averageMin은 0과 만점이 될 수 있다", () => {
    expect(messagesAfter((d) => (d.passing.subjectMin = 0))).toEqual([]);
    expect(messagesAfter((d) => (d.passing.averageMin = 100))).toEqual([]);
    expect(messagesAfter((d) => (d.passing.averageMin = 62.5))).toEqual([]);
  });

  test("어긋난 곳이 여럿이면 모두 나온다", () => {
    const lines = messagesAfter((d) => {
      d.sessions[0].minutes = 0;
      d.passing.averageMin = 200;
      d.extra = 1;
    });
    expect(lines.map((line) => line.split(": ")[0]).sort()).toEqual([
      "extra",
      "passing.averageMin",
      "sessions[0].minutes",
    ]);
  });

  test.each([{ value: null }, { value: [] }, { value: "exam" }])(
    "객체가 아닌 값 $value 는 (맨 위) 한 줄이다",
    ({ value }) => {
      const result = validateExamDefinition(value);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.errors.map((error) => error.path)).toEqual(["(맨 위)"]);
    },
  );
});

describe("연도별 교시 구성 byYear(C-2j)", () => {
  const facts = readFileSync(path.join(ROOT, "docs", "facts.md"), "utf8");
  const start = facts.indexOf("\n## 2016~2014년 시험 시간");
  const section = facts.slice(start, facts.indexOf("\n## ", start + 1));

  test("byYear가 없는 종목 정의도 통과하고, 모든 해에 맨 위의 sessions를 쓴다", () => {
    const draft = examDefinitionDraft();
    delete draft.byYear;
    expect(messages(draft)).toEqual([]);
    for (const year of [2014, 2016, 2026]) {
      expect(sessionPlanOf(draft, year)).toEqual({ path: "sessions", sessions: draft.sessions });
    }
  });

  test.each([
    [2014, 0],
    [2015, 1],
    [2016, 2],
  ])("%i년: 1차 80문항 100분, 2차 120문항 150분이고 교시 이름을 쓰지 않는다", (year, index) => {
    expect(sessionPlanOf(examDefinitionDraft(), year)).toEqual({
      path: `byYear[${index}].sessions`,
      periodNames: false,
      sessions: [
        { stage: 1, period: 1, minutes: 100, questionCount: 80 },
        { stage: 2, period: 1, minutes: 150, questionCount: 120 },
      ],
    });
  });

  test.each([2013, 2017, 2026])("%i년에는 맨 위의 셋이 나오고 periodNames 키가 없다", (year) => {
    const draft = examDefinitionDraft();
    const plan = sessionPlanOf(draft, year);
    expect(plan.sessions).toBe(draft.sessions);
    expect(plan.sessions).toHaveLength(3);
    expect(Object.hasOwn(plan, "periodNames")).toBe(false);
  });

  test("from~to는 두 끝을 포함한다", () => {
    const draft = examDefinitionDraft();
    draft.byYear = [{ ...draft.byYear[0], from: 2010, to: 2012 }];
    expect(messages(draft)).toEqual([]);
    const paths = [2009, 2010, 2011, 2012, 2013].map((year) => sessionPlanOf(draft, year).path);
    expect(paths).toEqual(["sessions", "byYear[0].sessions", "byYear[0].sessions", "byYear[0].sessions", "sessions"]);
  });

  test("항목마다 출처가 docs/facts.md의 그 해 출처다", () => {
    expect(start).toBeGreaterThan(-1);
    for (const { from, to, source } of examDefinitionDraft().byYear) {
      expect(from).toBe(to);
      const line = section.split("\n").find((text) => text.startsWith(`- ${from}년: `));
      expect(line).toContain(`\`${source.url}\``);
      expect(section).toContain(`| ${source.appliesTo} |`);
    }
  });

  test.each([
    { what: "빈 배열", change: (d: Draft) => (d.byYear = []), path: "byYear" },
    { what: "객체", change: (d: Draft) => (d.byYear = {}), path: "byYear" },
    { what: "항목이 배열", change: (d: Draft) => (d.byYear[0] = []), path: "byYear[0]" },
    { what: "from이 to보다 크다", change: (d: Draft) => (d.byYear[2].from = 2017), path: "byYear[2]" },
    { what: "두 항목의 연도가 겹친다", change: (d: Draft) => (d.byYear[1].from = 2014), path: "byYear[1]" },
    { what: "앞 항목이 뒤 항목을 품는다", change: (d: Draft) => (d.byYear = [{ ...d.byYear[0], to: 2016 }, d.byYear[1]]), path: "byYear[1]" },
    { what: "from이 없다", change: (d: Draft) => delete d.byYear[0].from, path: "byYear[0].from" },
    { what: "to가 문자열", change: (d: Draft) => (d.byYear[2].to = "2016"), path: "byYear[2].to" },
    { what: "to가 다섯 자리", change: (d: Draft) => (d.byYear[2].to = 20166), path: "byYear[2].to" },
    { what: "sessions가 없다", change: (d: Draft) => delete d.byYear[0].sessions, path: "byYear[0].sessions" },
    { what: "sessions가 비었다", change: (d: Draft) => (d.byYear[0].sessions = []), path: "byYear[0].sessions" },
    { what: "같은 교시가 둘", change: (d: Draft) => d.byYear[0].sessions.push({ ...d.byYear[0].sessions[1] }), path: "byYear[0].sessions[2]" },
    { what: "minutes가 0", change: (d: Draft) => (d.byYear[1].sessions[1].minutes = 0), path: "byYear[1].sessions[1].minutes" },
    { what: "source가 없다", change: (d: Draft) => delete d.byYear[1].source, path: "byYear[1].source" },
    { what: "source.url이 주소가 아니다", change: (d: Draft) => (d.byYear[1].source.url = "큐넷"), path: "byYear[1].source.url" },
    { what: "source.checkedOn이 없는 날", change: (d: Draft) => (d.byYear[1].source.checkedOn = "2026-02-30"), path: "byYear[1].source.checkedOn" },
    { what: "source.appliesTo가 비었다", change: (d: Draft) => (d.byYear[1].source.appliesTo = ""), path: "byYear[1].source.appliesTo" },
    { what: "모르는 키", change: (d: Draft) => (d.byYear[2].passing = {}), path: "byYear[2].passing" },
    { what: "periodNames가 true", change: (d: Draft) => (d.byYear[0].periodNames = true), path: "byYear[0].periodNames" },
    { what: "periodNames가 null", change: (d: Draft) => (d.byYear[0].periodNames = null), path: "byYear[0].periodNames" },
    {
      what: "한 차수에 교시가 둘인데 periodNames가 false",
      change: (d: Draft) => d.byYear[0].sessions.push({ stage: 2, period: 2, minutes: 50, questionCount: 40 }),
      path: "byYear[0].periodNames",
    },
  ])("$what → $path 한 줄", ({ change, path }) => {
    const lines = messagesAfter(change);
    expect(lines).toHaveLength(1);
    expect(lines[0].startsWith(`${path}: `)).toBe(true);
  });

  test("교시 이름을 쓰는 해(periodNames 없음)에는 한 차수에 교시가 둘이어도 된다", () => {
    expect(
      messagesAfter((d) => {
        delete d.byYear[0].periodNames;
        d.byYear[0].sessions.push({ stage: 2, period: 2, minutes: 50, questionCount: 40 });
      }),
    ).toEqual([]);
  });
});

describe("출처 표시의 값 attribution과 한 차수만 싣는 종목 onlyStage(S-6)", () => {
  /** 실제 종목 정의에서 1차만 남긴 것. */
  const onlyFirst = () => {
    const draft = examDefinitionDraft();
    draft.onlyStage = 1;
    delete draft.attribution.stageNotes;
    for (const plan of [draft, ...draft.byYear]) {
      plan.sessions = plan.sessions.filter(({ stage }: Draft) => stage === 1);
    }
    return draft;
  };

  test("stageNotes와 onlyStage는 없어도 되고, 모든 교시가 그 차수면 onlyStage를 적을 수 있다", () => {
    expect(messagesAfter((d) => delete d.attribution.stageNotes)).toEqual([]);
    expect(messages(onlyFirst())).toEqual([]);
  });

  test.each([
    { what: "attribution이 없다", change: (d: Draft) => delete d.attribution, line: "attribution: 필요한 키가 없습니다" },
    { what: "attribution이 글이다", change: (d: Draft) => (d.attribution = "가"), line: 'attribution: 객체여야 합니다(지금 "가")' },
    { what: "author가 없다", change: (d: Draft) => delete d.attribution.author, line: "attribution.author: 필요한 키가 없습니다" },
    { what: "author가 빈 글이다", change: (d: Draft) => (d.attribution.author = ""), line: 'attribution.author: 비어 있지 않은 문자열이어야 합니다(지금 "")' },
    { what: "archive가 없다", change: (d: Draft) => delete d.attribution.archive, line: "attribution.archive: 필요한 키가 없습니다" },
    { what: "archive가 빈 글이다", change: (d: Draft) => (d.attribution.archive = ""), line: 'attribution.archive: 비어 있지 않은 문자열이어야 합니다(지금 "")' },
    { what: "모르는 키가 있다", change: (d: Draft) => (d.attribution.note = "가"), line: "attribution.note: 모르는 키입니다" },
    { what: "stageNotes가 배열이다", change: (d: Draft) => (d.attribution.stageNotes = []), line: "attribution.stageNotes: 객체여야 합니다(지금 [])" },
    ...["2차", "0", "02", "-1", "1.5", "3"].map((name) => ({
      what: `stageNotes의 키가 이 종목의 차수가 아니다(${name})`,
      change: (d: Draft) => (d.attribution.stageNotes = { [name]: "가" }),
      line: `attribution.stageNotes.${name}: 키는 이 종목의 교시에 있는 차수여야 합니다(예: 2)`,
    })),
    { what: "stageNotes의 문장이 빈 글이다", change: (d: Draft) => (d.attribution.stageNotes["2"] = ""), line: 'attribution.stageNotes.2: 비어 있지 않은 문자열이어야 합니다(지금 "")' },
  ])("$what → $line", ({ change, line }) => {
    expect(messagesAfter(change)).toEqual([line]);
  });

  test.each([0, -1, 1.5, "1", null])("onlyStage가 1 이상 정수가 아니다: %j", (value) => {
    const draft = onlyFirst();
    draft.onlyStage = value;
    expect(messages(draft)).toEqual([`onlyStage: 1 이상 정수여야 합니다(지금 ${JSON.stringify(value)})`]);
  });

  test.each([
    { where: "맨 위", path: "sessions[1]", push: (d: Draft, session: Draft) => d.sessions.push(session) },
    { where: "byYear", path: "byYear[2].sessions[1]", push: (d: Draft, session: Draft) => d.byYear[2].sessions.push(session) },
  ])("$where에 onlyStage와 다른 차수의 교시가 있다", ({ path: place, push }) => {
    const draft = onlyFirst();
    push(draft, { stage: 2, period: 1, minutes: 50, questionCount: 40 });
    expect(messages(draft)).toEqual([`${place}.stage: onlyStage(1)와 같은 차수여야 합니다(지금 2)`]);
  });
});
