import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

// 문항 데이터 테스트가 같이 쓰는 것: 파일 자리, 표본 읽기, 검사 명령 실행, 어긋난 사본을 만드는 표.

export const ROOT = path.resolve(import.meta.dirname, "..", "..");
export const FIXTURES = path.join(ROOT, "tests", "fixtures", "content");

/** 정식 형식 표본 (C-2a 수용 기준의 `S`, C-2b에서 글 규칙대로 고친 뒤로는 `S′`). */
export const SAMPLE_PATH = path.join(FIXTURES, "gongin-2026-1-1.sample.json");
/** V-4 표본 (가) (수용 기준의 `P`). 측정 기록이라 고치지 않는다. */
export const PILOT_PATH = path.join(ROOT, "content", "pilot", "gongin-2026-s1.json");

export const STRUCTURE_PATHS = [
  path.join(FIXTURES, "gongin-2026-1-1.structures.json"),
  path.join(FIXTURES, "gongin-2026-2-1.structures.json"),
  path.join(FIXTURES, "gongin-2026-2-2.structures.json"),
];

/** 지어낸 정답 파일 표본(C-2c). 1차 1교시 40개(22번이 복수 정답), 2차 1교시 A형 10개(5번이 전항 정답). */
export const ANSWERS_SAMPLE_PATH = path.join(FIXTURES, "answers.sample.json");
/** 종목 정의(실제 콘텐츠 자리의 것). */
export const EXAM_DEFINITION_PATH = path.join(ROOT, "content", "exams", "gongin", "exam.json");

/** 지어낸 표와 각주(C-2g). 글상자 밖의 표 바로 아래에 각주가 붙은 꼴이다. 부를 때마다 새 객체다. */
export function footnoteTable(): Draft {
  return {
    type: "table",
    headerRows: 1,
    headerCols: 1,
    rows: [
      [{ text: "구분(크기)" }, { text: "빛깔" }, { text: "값<sup>1)</sup>" }],
      [{ text: "A창고(70m<sup>2</sup>)" }, { text: "파랑" }, { text: "-" }],
      [{ text: "B창고(80m<sup>2</sup>)" }, { text: "○ 가격: 5천만원 ○ 비율은 각각 30%", colSpan: 2 }],
    ],
  };
}

export function footnote(text = "1) 값은 해마다 정한다"): Draft {
  return { type: "footnote", text };
}

export function readJson(file: string): unknown {
  return JSON.parse(readFileSync(file, "utf8"));
}

// 어긋난 사본을 만들려면 형식에 없는 값을 넣어야 하므로 타입을 푼다.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Draft = any;

/** S를 새로 읽은 사본. 부를 때마다 다른 객체라 마음대로 고쳐도 된다. */
export function sampleDraft(): Draft {
  return readJson(SAMPLE_PATH);
}

/** 정답 파일 표본을 새로 읽은 사본. */
export function answersDraft(): Draft {
  return readJson(ANSWERS_SAMPLE_PATH);
}

/** 종목 정의를 새로 읽은 사본. */
export function examDefinitionDraft(): Draft {
  return readJson(EXAM_DEFINITION_PATH);
}

/** `questions[18].blocks[0].items[7].rows[1][1].text` 꼴의 path를 키와 배열 자리로 나눈다. */
function pathSteps(path: string): (string | number)[] {
  const steps: (string | number)[] = [];
  for (const match of path.matchAll(/([^.[\]]+)|\[(\d+)\]/g)) {
    steps.push(match[2] === undefined ? match[1] : Number(match[2]));
  }
  return steps;
}

/** 사본에서 path 자리의 값을 읽는다. 자리가 없으면 던진다(없는 자리를 고친 줄 알고 넘어가지 않게). */
export function getAt(draft: Draft, path: string): unknown {
  let node = draft;
  for (const step of pathSteps(path)) {
    if (node === null || typeof node !== "object" || !(step in node)) {
      throw new Error(`${path}: ${String(step)} 자리가 없다`);
    }
    node = node[step];
  }
  return node;
}

/** 사본에서 path 자리의 값을 바꾼다. 이미 있는 자리만 바꾼다. */
export function setAt(draft: Draft, path: string, value: unknown): void {
  const steps = pathSteps(path);
  const last = steps.pop();
  if (last === undefined) throw new Error("빈 path");
  let node = draft;
  for (const step of steps) node = node[step];
  if (node === null || typeof node !== "object" || !(last in node)) {
    throw new Error(`${path}: ${String(last)} 자리가 없다`);
  }
  node[last] = value;
}

/**
 * 교시 파일의 글 자리(지문, 글상자 글 항목, 표 칸, 각주, 보기)의 path를 파일에 적힌 순서대로 돌려준다.
 * 순서는 문항마다 지문 → blocks → 보기이고, P를 읽는 순서(`pilotTexts`)와 같다.
 */
export function textSlotPaths(draft: Draft): string[] {
  const paths: string[] = [];
  const pushTable = (table: Draft, tablePath: string) => {
    table.rows.forEach((row: Draft[], r: number) => {
      row.forEach((_cell, c) => paths.push(`${tablePath}.rows[${r}][${c}].text`));
    });
  };
  draft.questions.forEach((question: Draft, q: number) => {
    const questionPath = `questions[${q}]`;
    paths.push(`${questionPath}.stem`);
    question.blocks.forEach((block: Draft, b: number) => {
      const blockPath = `${questionPath}.blocks[${b}]`;
      if (block.type === "table") {
        pushTable(block, blockPath);
        return;
      }
      if (block.type === "footnote") {
        paths.push(`${blockPath}.text`);
        return;
      }
      if (block.type === "figure") {
        paths.push(`${blockPath}.alt`);
        return;
      }
      block.items.forEach((item: Draft, i: number) => {
        const itemPath = `${blockPath}.items[${i}]`;
        if (item.type === "table") pushTable(item, itemPath);
        else paths.push(`${itemPath}.text`);
      });
    });
    question.choices.forEach((_choice: unknown, c: number) => {
      paths.push(`${questionPath}.choices[${c}]`);
    });
    question.choiceFigures?.forEach((_figure: unknown, c: number) => {
      paths.push(`${questionPath}.choiceFigures[${c}].alt`);
    });
  });
  return paths;
}

/** P(V-4 표본)의 글을 읽는 순서대로: 문항마다 지문 → 글상자(글, 표는 행·칸 순서) → 보기. */
export function pilotTexts(): string[] {
  const pilot = readJson(PILOT_PATH) as {
    questions: {
      stem: string;
      box: { type: "text" | "table"; text?: string; rows?: string[][] }[] | null;
      choices: string[];
    }[];
  };
  const texts: string[] = [];
  for (const question of pilot.questions) {
    texts.push(question.stem);
    for (const block of question.box ?? []) {
      if (block.type === "text") texts.push(block.text ?? "");
      else for (const row of block.rows ?? []) texts.push(...row);
    }
    texts.push(...question.choices);
  }
  return texts;
}

/**
 * 글 규칙대로 고치기 전의 표본(C-2a의 S). 글 자리가 P와 문자열까지 같다.
 * 커밋 이력에 기대지 않으려고 S′의 구조에 P의 글을 도로 넣어 만든다.
 */
export function sampleBeforeTextRules(): Draft {
  const draft = sampleDraft();
  const paths = textSlotPaths(draft);
  const texts = pilotTexts();
  if (paths.length !== texts.length) {
    throw new Error(`글 자리 ${paths.length}개와 P의 글 ${texts.length}개가 맞지 않는다`);
  }
  paths.forEach((path, i) => setAt(draft, path, texts[i]));
  return draft;
}

function dropLast(text: string, needle: string): string {
  const index = text.lastIndexOf(needle);
  if (index === -1) throw new Error(`"${needle}"가 글에 없다: ${text}`);
  return text.slice(0, index) + text.slice(index + needle.length);
}

export interface Mutation {
  /** docs/backlog.md C-2a 수용 기준 19의 표에서 몇째 줄인지. */
  row: number;
  /** 사본에 하는 일. */
  what: string;
  apply: (draft: Draft) => void;
  /** 나와야 하는 path. */
  paths: string[];
  /** true이면 "그 path로 시작하는 줄"이면 된다. */
  prefix?: boolean;
  /** 메시지에 있어야 하는 것. */
  includes?: string[];
}

const TABLE = "questions[18].blocks[0].items[7]";

/** 수용 기준 19의 표 26줄. 문항 자리: [0]은 1번, [8]은 9번, [11]은 33번, [18]은 40번. */
export const MUTATIONS: Mutation[] = [
  {
    row: 1,
    what: "questions[0].choices의 마지막 원소를 지운다",
    apply: (d) => d.questions[0].choices.pop(),
    paths: ["questions[0].choices"],
    includes: ["5", "1번"],
  },
  {
    row: 2,
    what: 'questions[0].stem을 ""로 바꾼다',
    apply: (d) => {
      d.questions[0].stem = "";
    },
    paths: ["questions[0].stem"],
    includes: ["1번"],
  },
  {
    row: 3,
    what: "questions[1].number를 1로 바꾼다(중복)",
    apply: (d) => {
      d.questions[1].number = 1;
    },
    paths: ["questions[1].number"],
  },
  {
    row: 4,
    what: "questions[18].number를 81로 바꾼다(범위 밖)",
    apply: (d) => {
      d.questions[18].number = 81;
    },
    paths: ["questions[18].number"],
  },
  {
    row: 5,
    what: "subjects[1].from을 42로 바꾼다",
    apply: (d) => {
      d.subjects[1].from = 42;
    },
    paths: ["subjects[1].from"],
  },
  {
    row: 6,
    what: "complete를 true로 바꾼다",
    apply: (d) => {
      d.complete = true;
    },
    paths: ["questions"],
    includes: ["61"],
  },
  {
    row: 7,
    what: 'session.form을 "C"로 바꾼다',
    apply: (d) => {
      d.session.form = "C";
    },
    paths: ["session.form"],
  },
  {
    row: 8,
    what: "questions[18].blocks[0].items[0].level을 1로 바꾼다",
    apply: (d) => {
      d.questions[18].blocks[0].items[0].level = 1;
    },
    paths: ["questions[18].blocks[0].items[0].level"],
    includes: ["40번"],
  },
  {
    row: 9,
    what: "questions[18].blocks[0].items[2].level을 2로 바꾼다",
    apply: (d) => {
      d.questions[18].blocks[0].items[2].level = 2;
    },
    paths: ["questions[18].blocks[0].items[2].level"],
  },
  {
    row: 10,
    what: `${TABLE}.rows[1]의 마지막 칸을 지운다`,
    apply: (d) => d.questions[18].blocks[0].items[7].rows[1].pop(),
    paths: [TABLE],
    prefix: true,
  },
  {
    row: 11,
    what: `${TABLE}.headerRows를 4로 바꾼다`,
    apply: (d) => {
      d.questions[18].blocks[0].items[7].headerRows = 4;
    },
    paths: [`${TABLE}.headerRows`],
  },
  {
    row: 12,
    what: `${TABLE}.rows[0][0]에 "colSpan": 2를 더한다`,
    apply: (d) => {
      d.questions[18].blocks[0].items[7].rows[0][0].colSpan = 2;
    },
    paths: [TABLE],
    prefix: true,
  },
  {
    row: 13,
    what: "questions[8].stem에서 </u>를 지운다",
    apply: (d) => {
      d.questions[8].stem = dropLast(d.questions[8].stem, "</u>");
    },
    paths: ["questions[8].stem"],
    includes: ["9번"],
  },
  {
    row: 14,
    what: "questions[8].stem의 <u>·</u>를 <b>·</b>로 바꾼다",
    apply: (d) => {
      d.questions[8].stem = d.questions[8].stem.replace("<u>", "<b>").replace("</u>", "</b>");
    },
    paths: ["questions[8].stem"],
  },
  {
    row: 15,
    what: "questions[11].choices[0]의 마지막 $를 지운다",
    apply: (d) => {
      d.questions[11].choices[0] = dropLast(d.questions[11].choices[0], "$");
    },
    paths: ["questions[11].choices[0]"],
    includes: ["33번"],
  },
  {
    row: 16,
    what: "questions[11].choices[0]의 마지막 }를 지운다",
    apply: (d) => {
      d.questions[11].choices[0] = dropLast(d.questions[11].choices[0], "}");
    },
    paths: ["questions[11].choices[0]"],
  },
  {
    row: 17,
    what: 'questions[0]에 "layout": "3+2"를 더한다',
    apply: (d) => {
      d.questions[0].layout = "3+2";
    },
    paths: ["questions[0].layout"],
  },
  {
    row: 18,
    what: '맨 위에 "answers": []를 더한다',
    apply: (d) => {
      d.answers = [];
    },
    paths: ["answers"],
  },
  {
    row: 19,
    what: 'questions[0].verification을 "ok"로 바꾼다',
    apply: (d) => {
      d.questions[0].verification = "ok";
    },
    paths: ["questions[0].verification"],
  },
  {
    row: 20,
    what: "questions[0].page를 13으로 바꾼다",
    apply: (d) => {
      d.questions[0].page = 13;
    },
    paths: ["questions[0].page"],
  },
  {
    row: 21,
    what: "schemaVersion을 2로 바꾼다",
    apply: (d) => {
      d.schemaVersion = 2;
    },
    paths: ["schemaVersion"],
  },
  {
    row: 22,
    what: "kind를 지운다",
    apply: (d) => {
      delete d.kind;
    },
    paths: ["kind"],
  },
  {
    row: 23,
    what: 'questions[0].blocks[0].type을 "picture"로 바꾼다',
    apply: (d) => {
      d.questions[0].blocks[0].type = "picture";
    },
    paths: ["questions[0].blocks[0]"],
    prefix: true,
  },
  {
    row: 24,
    what: "questions[0].blocks[0].items를 []로 바꾼다",
    apply: (d) => {
      d.questions[0].blocks[0].items = [];
    },
    paths: ["questions[0].blocks[0].items"],
  },
  {
    row: 25,
    what: 'source.sha256을 "abc"로 바꾼다',
    apply: (d) => {
      d.source.sha256 = "abc";
    },
    paths: ["source.sha256"],
  },
  {
    row: 26,
    what: "1과 7을 함께 한다",
    apply: (d) => {
      d.questions[0].choices.pop();
      d.session.form = "C";
    },
    paths: ["questions[0].choices", "session.form"],
  },
];

/** 검사 명령이 찍는 오류 줄 `<파일 경로>: <path>: <메시지>`에서 path와 메시지를 꺼낸다. */
export function parseErrorLines(output: string, file: string): { path: string; message: string }[] {
  const head = `${file}: `;
  const found: { path: string; message: string }[] = [];
  for (const line of output.split("\n")) {
    if (!line.startsWith(head)) continue;
    const rest = line.slice(head.length);
    const cut = rest.indexOf(": ");
    if (cut === -1) continue;
    found.push({ path: rest.slice(0, cut), message: rest.slice(cut + 2) });
  }
  return found;
}

export interface RunResult {
  status: number | null;
  stdout: string;
  stderr: string;
  /** stdout과 stderr를 이은 것. */
  output: string;
}

function finish(result: SpawnSyncReturns<string>): RunResult {
  if (result.error) throw result.error;
  return {
    status: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
    output: result.stdout + result.stderr,
  };
}

export type ContentScript =
  | "content:check"
  | "content:structure"
  | "content:diff"
  | "content:merge";

/**
 * 콘텐츠 명령을 돌린다. `package.json`의 `scripts`에 적힌 명령을 그대로 읽어 쓴다
 * (npm을 거치지 않아 빠르다. npm을 거치는 길은 `runNpmScript`로 따로 본다).
 */
export function runScript(script: ContentScript, args: string[]): RunResult {
  const pkg = readJson(path.join(ROOT, "package.json")) as { scripts: Record<string, string> };
  const [bin, ...baseArgs] = pkg.scripts[script].split(" ");
  if (bin !== "node") throw new Error(`${script}가 node로 시작하지 않는다: ${bin}`);
  return finish(
    spawnSync(process.execPath, [...baseArgs, ...args], { cwd: ROOT, encoding: "utf8" }),
  );
}

/** `npm run <script> -- <args>`를 그대로 돌린다. */
export function runNpmScript(script: ContentScript, args: string[]): RunResult {
  return finish(spawnSync("npm", ["run", script, "--", ...args], { cwd: ROOT, encoding: "utf8" }));
}

/** 검사 명령(`content:check`)을 돌린다. */
export function runCheck(args: string[]): RunResult {
  return runScript("content:check", args);
}

/** `npm run content:check -- <args>`를 그대로 돌린다. */
export function runNpmCheck(args: string[]): RunResult {
  return runNpmScript("content:check", args);
}

/** 표본에서 그 번호의 문항이 `questions`의 몇째인지. 없으면 던진다. */
export function questionIndex(draft: Draft, number: number): number {
  const index = draft.questions.findIndex((question: Draft) => question.number === number);
  if (index === -1) throw new Error(`${number}번 문항이 없다`);
  return index;
}

/** 원본의 구조 요약(커밋된 것). 문항의 글이 아니라 쪽별 개수다. */
export const STRUCTURE_PATH = path.join(ROOT, "content", "structure", "gongin", "2026.json");

export interface StructureMutation {
  /** docs/backlog.md C-4a 수용 기준 9의 줄 이름. */
  row: string;
  what: string;
  apply: (draft: Draft) => void;
  /** 나와야 하는 어긋남(쪽, 종류, 원본 값, 옮긴 파일 값). 순서대로 정확히 이것뿐이다. */
  expected: { page: number | null; kind: string; source: string; transcribed: string }[];
}

/** C-4a 수용 기준 9의 다섯 줄. 표본을 한 군데씩 어긋나게 한다. */
export const STRUCTURE_MUTATIONS: StructureMutation[] = [
  {
    row: "가",
    what: "1번의 blocks를 []로",
    apply: (d) => {
      d.questions[questionIndex(d, 1)].blocks = [];
    },
    expected: [{ page: 1, kind: "글상자", source: "5", transcribed: "4" }],
  },
  {
    row: "나",
    what: "9번 지문의 <u>·</u>를 뺌",
    apply: (d) => {
      const question = d.questions[questionIndex(d, 9)];
      question.stem = question.stem.replace("<u>", "").replace("</u>", "");
    },
    expected: [{ page: 1, kind: "밑줄", source: "1", transcribed: "0" }],
  },
  {
    row: "다",
    what: "40번 표의 마지막 행을 뺌",
    apply: (d) => {
      d.questions[questionIndex(d, 40)].blocks[0].items[7].rows.pop();
    },
    expected: [{ page: 6, kind: "표", source: "3 × 5", transcribed: "2 × 5" }],
  },
  {
    row: "라",
    what: "38번의 page를 5로",
    apply: (d) => {
      d.questions[questionIndex(d, 38)].page = 5;
    },
    expected: [
      { page: 5, kind: "밑줄", source: "1", transcribed: "2" },
      { page: 6, kind: "밑줄", source: "1", transcribed: "0" },
    ],
  },
  {
    row: "마",
    what: "5번의 page를 2로",
    apply: (d) => {
      d.questions[questionIndex(d, 5)].page = 2;
    },
    // 5번에는 글상자도 밑줄도 없으므로 1쪽의 개수는 그대로다. 2쪽은 5번 하나뿐이라 원본의 3·4와 어긋난다.
    expected: [
      { page: null, kind: "쪽 순서", source: "5번 2쪽", transcribed: "6번 1쪽" },
      { page: 2, kind: "글상자", source: "3", transcribed: "0" },
      { page: 2, kind: "밑줄", source: "4", transcribed: "0" },
    ],
  },
];
