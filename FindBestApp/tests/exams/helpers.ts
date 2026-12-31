import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { EXAMS_DIR_ENV } from "@/lib/exams";
import type { ExamDefinition, Question, SessionFile } from "@/lib/content";
import { fakePng, FIGURE_ALT, figureBlock, figuredChoices } from "../fake-figure";
import { type Draft, FIXTURES, readJson, ROOT } from "../content/helpers";

// 읽기 계층과 화면 테스트가 같이 쓰는 것: 지어낸 회차 폴더 만들기, 읽을 폴더 바꾸기.
// 저장소의 content/exams/는 읽기만 한다. 잠긴 회차는 임시 폴더에 지어낸 것으로만 본다.

/** 저장소의 회차 폴더(실제 콘텐츠). */
export const REAL_EXAMS_DIR = path.join(ROOT, "content", "exams");

/** 실제 콘텐츠에 있는 종목의 폴더 이름. */
export const EXAM_ID = "gongin";

/** 한 차수만 싣는 종목(`onlyStage`)의 폴더 이름. 종목 정의는 실제 것이고 시험에 쓰는 회차는 모두 지어낸 것이다. */
export const SECOND_EXAM_ID = "jutaek";

/** 지어낸 문항들. 실제 자료에 없거나 드문 꼴을 모았다(W-2a 수용 기준 5). */
export const RENDER_CASES = readJson(path.join(FIXTURES, "render-cases.json")) as Question[];

/** 저장소에 있는 교시 파일 전부(잠긴 회차도). 공개 묶음에서는 무료 회차의 것뿐이다. */
export function realSessionFiles(): { name: string; file: SessionFile }[] {
  return readdirSync(REAL_EXAMS_DIR, { recursive: true, encoding: "utf8" })
    .filter((name) => /^\d+-\d+\.json$/.test(path.basename(name)))
    .sort()
    .map((name) => ({
      name: name.replace(/\.json$/, ""),
      file: readJson(path.join(REAL_EXAMS_DIR, name)) as SessionFile,
    }));
}

/** 운영체제의 임시 폴더에 테스트 파일 하나가 쓸 폴더를 만든다. 지우는 일은 `removeDir`. */
export function makeTempRoot(name: string): string {
  return mkdtempSync(path.join(os.tmpdir(), `${name}-`));
}

export function removeDir(dir: string): void {
  rmSync(dir, { recursive: true, force: true });
}

/**
 * 한 회차 폴더를 `dir`에 만든다: 종목 정의와 실제 2026년 제37회의 사본.
 * 저장소의 회차 폴더에 회차가 더 들어와도 이 폴더는 한 회차 그대로라, 화면 테스트가 그때마다 바뀌지 않는다.
 */
export function makeOneRound(dir: string): string {
  const exam = path.join(dir, EXAM_ID);
  const real = path.join(REAL_EXAMS_DIR, EXAM_ID);
  mkdirSync(exam, { recursive: true });
  cpSync(path.join(real, "exam.json"), path.join(exam, "exam.json"));
  cpSync(path.join(real, "2026"), path.join(exam, "2026"), { recursive: true });
  return dir;
}

/**
 * 두 회차 폴더 `T`를 `dir`에 만든다(docs/backlog.md W-1 "줄임말"의 명령과 같은 일).
 * 실제 2026년 제37회를 그대로 베끼고, 그것의 연도와 회차만 바꾼 지어낸 2025년 제36회를 더한다.
 */
export function makeTwoRounds(dir: string): string {
  makeOneRound(dir);
  const exam = path.join(dir, EXAM_ID);
  const real = path.join(REAL_EXAMS_DIR, EXAM_ID);
  mkdirSync(path.join(exam, "2025"));
  for (const name of readdirSync(path.join(real, "2026"))) {
    const file = JSON.parse(readFileSync(path.join(real, "2026", name), "utf8"));
    file.exam.year = 2025;
    file.exam.round = 36;
    writeFileSync(path.join(exam, "2025", name), `${JSON.stringify(file, null, 2)}\n`);
  }
  return dir;
}

/** 지어낸 한 교시. 과목마다 40문항이다. */
interface InventedSession {
  stage: number;
  period: number;
  subjects: string[];
}

/** 2016~2014년의 꼴: 2차가 과목 셋, 120문항 한 교시다. */
export const UNDIVIDED_SESSIONS: InventedSession[] = [
  { stage: 1, period: 1, subjects: ["지어낸 과목 가", "지어낸 과목 나"] },
  { stage: 2, period: 1, subjects: ["지어낸 과목 다", "지어낸 과목 라", "지어낸 과목 마"] },
];

/** 2017년 뒤의 꼴: 2차가 80문항과 40문항으로 갈린다. */
export const DIVIDED_SESSIONS: InventedSession[] = [
  UNDIVIDED_SESSIONS[0],
  { stage: 2, period: 1, subjects: ["지어낸 과목 다", "지어낸 과목 라"] },
  { stage: 2, period: 2, subjects: ["지어낸 과목 마"] },
];

/** 1차만 싣는 종목의 꼴: 1차가 80문항과 40문항 두 교시다. */
export const ONLY_FIRST_STAGE_SESSIONS: InventedSession[] = [
  UNDIVIDED_SESSIONS[0],
  { stage: 1, period: 2, subjects: ["지어낸 과목 다"] },
];

/** 종목마다 연도에서 회차를 셈하는 수(2026년이 공인중개사 제37회, 주택관리사보 제29회). */
const FIRST_YEARS: Record<string, number> = { [EXAM_ID]: 1989, [SECOND_EXAM_ID]: 1997 };

/**
 * 모두 지어낸 한 회차를 `dir`에 더한다(C-2j). 종목 정의는 실제 것의 사본이고, 문항과 정답은 독립 대조를 마친 것으로 적는다.
 * 글에 `교시`라는 말이 없다. 그 말이 화면에 나오면 우리 코드가 적은 것이다.
 */
export function makeInventedRound(dir: string, year = 2016, sessions = UNDIVIDED_SESSIONS, examId = EXAM_ID): string {
  const folder = path.join(dir, examId, String(year));
  mkdirSync(folder, { recursive: true });
  const definition = path.join(REAL_EXAMS_DIR, examId, "exam.json");
  cpSync(definition, path.join(dir, examId, "exam.json"));
  const { name, publisher } = readJson(definition) as ExamDefinition;
  const write = (name: string, file: unknown) =>
    writeFileSync(path.join(folder, name), `${JSON.stringify(file, null, 2)}\n`);
  const exam = { id: examId, name, year, round: year - FIRST_YEARS[examId], publisher };
  const source = { artlSeq: 1, download: "지어낸 자료.zip", sha256: "0".repeat(64), pageCount: 16 };
  for (const { stage, period, subjects } of sessions) {
    write(`${stage}-${period}.json`, {
      kind: "session",
      schemaVersion: 1,
      exam,
      session: { stage, period, form: "A" },
      source: { ...source, pdf: "지어낸 문제지.pdf" },
      method: "image",
      complete: true,
      subjects: subjects.map((name, i) => ({ name, from: i * 40 + 1, to: (i + 1) * 40 })),
      questions: Array.from({ length: subjects.length * 40 }, (_, i) => ({
        number: i + 1,
        page: Math.floor(i / 10) + 1,
        verification: "independent",
        stem: `지어낸 ${stage}차 물음 ${i + 1}이다. 옳은 것은?`,
        blocks: [],
        choices: ["가", "나", "다", "라", "마"].map((name) => `지어낸 보기 ${name}${i + 1}`),
      })),
    });
  }
  write("answers.json", {
    kind: "answers",
    schemaVersion: 1,
    exam,
    source,
    method: "image",
    verification: "independent",
    sessions: sessions.map(({ stage, period, subjects }) => ({
      stage,
      period,
      form: "A",
      answers: Array.from({ length: subjects.length * 40 }, (_, i) => [(i % 5) + 1]),
    })),
  });
  return dir;
}

/**
 * 종목 둘이 든 폴더를 `dir`에 만든다(S-6). 회차는 모두 지어낸 것이고 두 종목 다 2026년이 무료, 2025년이 잠긴 회차다.
 * 공인중개사의 2025년은 이용권으로 열리고, 둘째 종목의 2025년은 아직 열지 않은 회차다.
 */
export function makeTwoExams(dir: string): string {
  for (const year of [2025, 2026]) {
    makeInventedRound(dir, year, DIVIDED_SESSIONS);
    makeInventedRound(dir, year, ONLY_FIRST_STAGE_SESSIONS, SECOND_EXAM_ID);
  }
  return dir;
}

/** `dir` 아래의 JSON 파일 하나를 읽어 고친 뒤 다시 쓴다. `file`은 `gongin/2025/1-1.json` 꼴이다. */
export function editJson(dir: string, file: string, change: (draft: Draft) => void): void {
  const full = path.join(dir, file);
  const draft: Draft = JSON.parse(readFileSync(full, "utf8"));
  change(draft);
  writeFileSync(full, `${JSON.stringify(draft, null, 2)}\n`);
}

/** 1차 1교시 1번에 지어낸 그림 하나를 두고(있던 블록 뒤에) 그 PNG를 돌려준다. */
export function addFigure(dir: string, year: number, alt = FIGURE_ALT): Buffer {
  const png = fakePng(840, 360, year);
  const block = figureBlock(png, "1-1-1.png", alt);
  writeFileSync(path.join(dir, EXAM_ID, String(year), block.file), png);
  editJson(dir, `${EXAM_ID}/${year}/1-1.json`, (draft) => draft.questions[0].blocks.push(block));
  return png;
}

/** 1차 1교시의 2번 보기에 글과 그림(`가`)을, 3번 보기에 그림만(`나`) 두고 그 PNG들을 돌려준다. */
export function addChoiceFigures(dir: string, year: number, mark = ""): Record<"가" | "나", Buffer[]> {
  const put = (kind: "가" | "나", number: number) => {
    const { choices, choiceFigures, pngs } = figuredChoices(kind, number, { mark, seed: year });
    choiceFigures.forEach(({ file }, i) => writeFileSync(path.join(dir, EXAM_ID, String(year), file), pngs[i]));
    editJson(dir, `${EXAM_ID}/${year}/1-1.json`, (draft) =>
      Object.assign(draft.questions[number - 1], { choices, choiceFigures }),
    );
    return pngs;
  };
  return { 가: put("가", 2), 나: put("나", 3) };
}

/** 지어낸 예에서 각주가 있는 문항의 `blocks`(표와 그 아래의 각주)를 새로 베낀 것. */
function footnoteBlocks(): Question["blocks"] {
  const found = RENDER_CASES.find(({ blocks }) => blocks.some((block) => block.type === "footnote"));
  if (found === undefined) throw new Error("각주가 있는 지어낸 예가 없다");
  return structuredClone(found.blocks);
}

/** 잠긴 회차의 모든 글 끝에 붙이는 표식. 이 글자열이 보이면 잠긴 문항이 샌 것이다. */
export const LOCKED_MARK = "잠긴글표식";

/**
 * 잠긴 회차가 있는 폴더 `L`을 `dir`에 만든다(docs/backlog.md W-2a "줄임말"의 명령과 같은 일).
 * `makeTwoRounds`와 같고, 지어낸 2025년의 문항 글마다 `LOCKED_MARK`를 붙인다(두 회차의 글이 달라진다).
 * 실제 2026년에는 각주가 없으므로 2025년 1차 1교시 1번의 `blocks`를 지어낸 예의 표와 각주로 바꿔 둔다.
 */
export function makeLockedRound(dir: string): string {
  makeTwoRounds(dir);
  const mark = (text: string) => (text === "" ? text : `${text} ${LOCKED_MARK}`);
  for (const name of ["1-1.json", "2-1.json", "2-2.json"]) {
    editJson(dir, path.join(EXAM_ID, "2025", name), (draft) => {
      if (name === "1-1.json") draft.questions[0].blocks = footnoteBlocks();
      for (const question of draft.questions) {
        question.stem = mark(question.stem);
        for (const block of question.blocks) {
          for (const item of block.items ?? [block]) {
            if (item.rows === undefined) item.text = mark(item.text);
            else for (const cell of item.rows.flat()) cell.text = mark(cell.text);
          }
        }
        question.choices = question.choices.map((choice: string | string[]) =>
          Array.isArray(choice) ? choice.map(mark) : mark(choice),
        );
      }
    });
  }
  return dir;
}

/** `dir` 아래의 파일이나 폴더를 지운다. */
export function remove(dir: string, target: string): void {
  rmSync(path.join(dir, target), { recursive: true });
}

/** 파일의 뒤 절반을 잘라 JSON이 아니게 만든다. */
export function truncateHalf(dir: string, file: string): void {
  const full = path.join(dir, file);
  const text = readFileSync(full, "utf8");
  writeFileSync(full, text.slice(0, Math.floor(text.length / 2)));
}

/** 읽기 계층이 읽을 폴더를 바꾼다. null이면 환경 변수를 지운다(저장소의 회차 폴더를 읽는다). */
export function setExamsDir(dir: string | null): void {
  if (dir === null) delete process.env[EXAMS_DIR_ENV];
  else process.env[EXAMS_DIR_ENV] = dir;
}

/**
 * 공개 회차의 조건을 하나씩 어긴 다섯 꼴(docs/backlog.md W-1 수용 기준 2의 (나)~(바)).
 * 모두 2025년에만 손을 대므로 2026년은 그대로 공개 회차다. `reason`은 알림 줄에 나와야 하는 까닭이다.
 */
export const UNPUBLISHED_SHAPES: {
  name: string;
  what: string;
  apply: (dir: string) => void;
  reason: RegExp;
}[] = [
  {
    name: "나",
    what: "2025/answers.json을 지운다",
    apply: (dir) => remove(dir, `${EXAM_ID}/2025/answers.json`),
    reason: /정답 파일\(answers\.json\) 없음/,
  },
  {
    name: "다",
    what: '2025/2-2.json의 문항 하나를 "verification": "none"으로 바꾼다',
    apply: (dir) =>
      editJson(dir, `${EXAM_ID}/2025/2-2.json`, (draft) => {
        draft.questions[6].verification = "none";
      }),
    reason: /독립 대조가 끝나지 않은 문항이 있는 교시 파일 2-2\.json\(1문항\)/,
  },
  {
    name: "라",
    what: "2025/2-1.json을 지운다",
    apply: (dir) => remove(dir, `${EXAM_ID}/2025/2-1.json`),
    reason: /교시 파일이 없는 교시 2차 1교시/,
  },
  {
    name: "마",
    what: '2025/answers.json의 verification을 "none"으로 바꾼다',
    apply: (dir) =>
      editJson(dir, `${EXAM_ID}/2025/answers.json`, (draft) => {
        draft.verification = "none";
      }),
    reason: /정답 파일\(answers\.json\)의 독립 대조가 끝나지 않음/,
  },
  {
    name: "바",
    what: "2025/1-1.json의 complete를 false로 바꾸고 마지막 문항을 뺀다",
    apply: (dir) =>
      editJson(dir, `${EXAM_ID}/2025/1-1.json`, (draft) => {
        draft.complete = false;
        draft.questions.pop();
      }),
    reason: /complete가 false인 교시 파일 1-1\.json/,
  },
];

/**
 * 화면에 쓰면 안 되는 표현(docs/facts.md "화면을 만들기 전에 확인한 것 (W-1 분석)"의 다섯 갈래).
 * 그 절의 `grep -E` 정규식을 그대로 옮긴 것이다. 화면의 글(태그와 주석을 뺀 글)에 한 번도 걸리지 않아야 한다.
 */
export const FORBIDDEN_EXPRESSIONS =
  /후원|제휴|협력|협약|파트너|(공단|큐넷|Q-?[Nn]et) ?(인증|승인|지정|제공|감수|공인|공식)|공식 ?(기출|CBT|앱|사이트|서비스|제공|인증|지정|해설)|조건에 따라 이용할 수 있습니다|인공지능 학습용|AI ?유형|KOGL|kogl|opentype|opencode|원문과 (동일|같)|원본 그대로|오류 없|정확성을 보장/;

/** 풀이·문항·해설·결제·로그인처럼 아직 없는 곳을 가리키는 낱말. 링크의 글과 주소에 없어야 한다. */
export const ABSENT_FEATURES = /풀기|풀이|시작|문항 보기|해설|결제|구매|로그인|가입|login|pay|solve|quiz/i;

/** 쪽이 받는 props를 만든다(`params`와 `searchParams`는 둘 다 Promise다). */
export function pageProps<P>(params: P): {
  params: Promise<P>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
} {
  return { params: Promise.resolve(params), searchParams: Promise.resolve({}) };
}
