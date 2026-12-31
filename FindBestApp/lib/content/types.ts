// 교시 파일(문제지 한 교시 = 파일 하나)의 형식.
// 형식의 원본은 이 타입이다(docs/backlog.md "결정"의 사이클 4). JSON Schema를 따로 두지 않는다.
// 이 파일과 lib/content/의 다른 모듈은 Node가 타입만 지우고 바로 실행한다(scripts/content-check.ts).
// 그래서 enum처럼 지워지지 않는 문법을 쓰지 않고, 모듈끼리는 `.ts` 확장자까지 적은 상대 경로로 가져온다.

/**
 * 글. 문자열이고, 그 안에서 뜻을 가지는 것은 넷뿐이다:
 * `<u>…</u>`(밑줄), `<sup>…</sup>`(위첨자), `<sub>…</sub>`(아래첨자), `$…$`(LaTeX 수식).
 * 화면은 문자열을 HTML로 넣지 않고 `parseRichText`가 돌려주는 마디로 그린다.
 */
export type RichText = string;

export interface Exam {
  /** 종목 식별자. 영문 소문자로 시작하는 소문자·숫자·붙임표. */
  id: string;
  name: string;
  year: number;
  /** 회차(제37회의 37). */
  round: number;
  publisher: string;
}

export interface Session {
  /** 차수(1차, 2차). */
  stage: number;
  /** 교시. */
  period: number;
  /**
   * 형별. 문제지에 형별 표시가 없으면 null. 같은 회차의 정답 파일과 같은 값이다. 문제지에는 형별이 없고 정답표에만 있으면,
   * 표본 문항을 풀어 순서가 같음을 확인한 회차에서만 두 파일에 정답표의 형을 적는다.
   */
  form: "A" | "B" | null;
}

export interface Source {
  /** 큐넷 게시글 번호. */
  artlSeq: number;
  /** 받은 파일 이름. */
  download: string;
  /** 받은 파일의 SHA-256(소문자 16진수 64자). */
  sha256: string;
  /** 문제지 PDF 이름(받은 파일이 zip이면 그 안의 이름). */
  pdf: string;
  pageCount: number;
}

export interface Subject {
  /** 문제지의 과목 제목에서 `제1과목 : `을 뗀 것. */
  name: string;
  /** 이 과목의 첫 문항 번호. 번호는 교시 안에서 이어진다. */
  from: number;
  to: number;
  /**
   * 과목 제목과 첫 문항 사이에 있고 그 과목의 모든 문항에 걸리는 안내 글. 있을 때만 적는다. 머리의 `※`를 떼지 않는다.
   * 문항의 글과 같이 다룬다: 화면에는 연 교시와 연 문항으로만 나간다(lib/exams/catalog.ts).
   */
  notice?: RichText;
}

export interface TableCell {
  /** 빈 문자열이어도 된다(빈 모서리 칸). */
  text: RichText;
  /** 가로로 합친 칸 수. 2 이상일 때만 적는다. */
  colSpan?: number;
  /** 세로로 합친 칸 수. 2 이상일 때만 적는다. */
  rowSpan?: number;
}

/** 표의 몸. 글상자 밖의 표(TableBlock)와 글상자 안의 표(BoxTableItem)가 같이 쓴다. */
export interface TableBody {
  /** 위에서 몇 행이 이름표인지(0 ~ 행 수). */
  headerRows: number;
  /** 왼쪽에서 몇 열이 이름표인지(0 ~ 열 수). */
  headerCols: number;
  rows: TableCell[][];
}

export interface BoxTextItem {
  type: "text";
  /** 들여쓰기 위계. 0이 맨 바깥이다. 한 항목은 자기보다 level이 작은 가장 가까운 앞 항목에 딸린다. */
  level: number;
  /** 머리 기호(`○`, `-`, `ㄱ.`)를 떼지 않고 그대로 둔다. */
  text: RichText;
}

export interface BoxTableItem extends TableBody {
  type: "table";
  level: number;
}

export type BoxItem = BoxTextItem | BoxTableItem;

/** 테두리 글상자. */
export interface BoxBlock {
  type: "box";
  items: BoxItem[];
}

/** 글상자 밖의 표. */
export interface TableBlock extends TableBody {
  type: "table";
  /**
   * 원문에 선이 하나도 없이 열을 맞춰 늘어놓은 표이면 `false`. 그때만 적는다(`true`는 적지 않는다).
   * 구조 요약은 선을 세므로 이 표는 표 수에 넣지 않는다. 글상자 안의 표에는 없는 키다.
   */
  border?: false;
}

/**
 * 글상자 밖의 표나 글상자 바로 뒤에 테두리 없이 이어지는 글 하나(각주, 번호를 달고 이어지는 자료 항목, 묻는 문장).
 * `table`이나 `box`, 다른 `footnote` 바로 뒤에만 온다.
 */
export interface FootnoteBlock {
  type: "footnote";
  /** 번호나 머리 기호(`1)`, `(2)`, `*`, `※`)를 떼지 않고 그대로 둔다. */
  text: RichText;
}

/** 원본 쪽에서 그 자리만 자른 그림. 바이트는 교시 파일과 같은 폴더의 PNG 파일에 있다. */
export interface ChoiceFigure {
  /** 같은 폴더에 있는 PNG 파일의 이름. 폴더를 적지 않는다. */
  file: string;
  /** 그 파일의 SHA-256(소문자 16진수 64자). */
  sha256: string;
  /** 그림을 말로 푼 글. 그림에 찍힌 글과 수가 빠짐없이 든다. 태그도 수식도 없는 맨글이다. */
  alt: string;
}

/** 지문과 보기 사이의 그림. */
export interface FigureBlock extends ChoiceFigure {
  type: "figure";
}

export type Block = BoxBlock | TableBlock | FootnoteBlock | FigureBlock;

interface QuestionBase {
  number: number;
  /** 문제지 PDF의 쪽(1부터). */
  page: number;
  /** 대조 상태. none: 옮기기만 함. independent: 다른 담당이 원본과 독립 대조해 불일치를 모두 고침. */
  verification: "none" | "independent";
  /** 지문. 문항 번호(`40.`)를 넣지 않는다. */
  stem: RichText;
  /** 지문과 보기 사이에 있는 것을 원문 순서대로. 없으면 []. */
  blocks: Block[];
}

/** 보기 하나가 글 하나인 문항. 거의 모든 문항이 이 꼴이다. */
export interface PlainChoiceQuestion extends QuestionBase {
  choiceHeaders?: undefined;
  /** 보기 5개. 보기 표식(①~⑤)을 넣지 않는다. `choiceFigures`가 있을 때만 다섯 모두 빈 문자열일 수 있다. */
  choices: RichText[];
  /** 보기 ①~⑤에 차례로 짝지은 그림 5개. 보기에 그림이 있을 때만 적는다. */
  choiceFigures?: ChoiceFigure[];
}

/** 보기 위에 열 머리글 줄이 있어 보기가 칸으로 나뉘는 문항. */
export interface ColumnChoiceQuestion extends QuestionBase {
  /** 보기의 열 머리글. 왼쪽부터 2개 이상. */
  choiceHeaders: RichText[];
  /** 보기 5개. 보기마다 `choiceHeaders`와 길이가 같은 칸의 배열이다. 보기 표식(①~⑤)을 넣지 않는다. */
  choices: RichText[][];
}

/**
 * 문항. `choices`의 꼴은 `choiceHeaders`가 있는지로 갈린다. `question.choiceHeaders === undefined`로 좁혀 쓴다.
 * 좁히지 않고 보기를 글로 쓰면(글의 메서드를 부르거나 `parseRichText`에 넘기면) 타입 검사에서 걸린다.
 * JSX에 `{choice}`로 바로 넣는 것은 걸리지 않는다(React는 글의 배열도 그린다). 글은 늘 `parseRichText`를 거쳐 그린다.
 */
export type Question = PlainChoiceQuestion | ColumnChoiceQuestion;

export interface SessionFile {
  kind: "session";
  schemaVersion: 1;
  exam: Exam;
  session: Session;
  source: Source;
  /** 옮긴 경로. image: 그림을 보고 옮김. text: PDF 글자에서 추출. */
  method: "image" | "text";
  /** true이면 1 ~ 마지막 과목의 to까지 모든 번호가 있다. */
  complete: boolean;
  note?: string;
  subjects: Subject[];
  questions: Question[];
}

/** 검증기가 찾은 어긋남 하나. path는 `questions[18].blocks[0].items[7].headerRows` 꼴이다. */
export interface ContentError {
  path: string;
  message: string;
}

export type SessionFileResult =
  | { ok: true; value: SessionFile }
  | { ok: false; errors: ContentError[] };

export type RichTextNode =
  | { type: "text"; text: string }
  | { type: "u" | "sup" | "sub"; text: string }
  | { type: "math"; tex: string };

export type RichTextResult =
  | { ok: true; nodes: RichTextNode[] }
  | { ok: false; message: string };

// ── 정답 파일과 종목 정의 (C-2c) ──────────────────────────────────────

/** 정답 파일의 원본(최종정답 PDF 하나). 교시 파일의 `Source`와 달리 `pdf`가 없다(받은 파일이 곧 PDF다). */
export interface AnswersSource {
  /** 큐넷 게시글 번호. */
  artlSeq: number;
  /** 받은 파일 이름. */
  download: string;
  /** 받은 파일의 SHA-256(소문자 16진수 64자). */
  sha256: string;
  pageCount: number;
}

/**
 * 한 문항의 정답. 보기 번호(1~5)의 배열이고 1개 이상, 오름차순, 중복 없음이다.
 * 정답이 하나면 `[3]`, 복수 정답은 `[2, 4]`, 전항 정답은 `[1, 2, 3, 4, 5]`.
 */
export type Answer = number[];

/** 정답 파일 안의 한 교시. */
export interface AnswersSession {
  stage: number;
  period: number;
  /**
   * 형별. 이 정답표가 맞는 문제지의 형이다. 정답표에 형별이 적혀 있으면 그것을 적는다.
   * 문제지에도 정답표에도 없으면 null이다. 문제지에만 있으면 표본 문항을 풀어 순서가 같음을 확인한 회차에서만
   * 문제지의 형을 적고, 확인하지 못했으면 옮기지 말고 보고한다. 2025년은 "A"다(10문항 확인. docs/facts.md).
   * 정답표에만 있을 때도 표본 문항을 풀어 순서가 같음을 확인한 회차에서만 적는다. 교시 파일의 `form`과 같은 값이다.
   */
  form: "A" | "B" | null;
  /** `answers[i]`가 `i + 1`번의 정답이다. */
  answers: Answer[];
}

/** 정답 파일(최종정답 PDF 하나 = 파일 하나). 자리는 `content/exams/<종목>/<연도>/answers.json`. */
export interface AnswersFile {
  kind: "answers";
  schemaVersion: 1;
  exam: Exam;
  source: AnswersSource;
  /** 옮긴 경로. image: 그림을 보고 옮김. text: PDF 글자에서 추출. */
  method: "image" | "text";
  /** 대조 상태. 파일 전체에 하나다. independent는 `content:merge`만 적는다. */
  verification: "none" | "independent";
  note?: string;
  sessions: AnswersSession[];
}

export type AnswersFileResult =
  | { ok: true; value: AnswersFile }
  | { ok: false; errors: ContentError[] };

/** 종목 정의 안의 한 교시. */
export interface ExamSessionDefinition {
  stage: number;
  period: number;
  /** 시험 시간(분). 문제지에 없는 값이다. */
  minutes: number;
  /** 그 교시의 문항 수(= 교시 파일 마지막 과목의 `to`). */
  questionCount: number;
}

/** 합격 기준. 차수별로 묶는 방법은 담지 않는다. */
export interface Passing {
  /** 과목 만점. */
  subjectFullScore: number;
  /** 과목마다 넘어야 하는 점수(이상). */
  subjectMin: number;
  /** 전 과목 평균이 넘어야 하는 점수(이상). */
  averageMin: number;
}

/** 종목 정의의 값(시험 시간, 합격 기준)을 확인한 곳. */
export interface ExamDefinitionSource {
  url: string;
  /** 확인한 날. `YYYY-MM-DD`. */
  checkedOn: string;
  /** 확인한 화면이 말하는 회차(예: `2026년 제37회`). */
  appliesTo: string;
}

/** 교시 구성이 맨 위의 `sessions`와 다른 연도들. `from`~`to`(두 끝 포함)의 회차에 이 `sessions`를 쓴다. */
export interface ExamYearRange {
  from: number;
  to: number;
  /**
   * 그 해의 공고가 교시를 이름으로 쓰지 않으면 `false`(화면과 출처 줄이 `2차 1교시` 대신 `2차`로 적는다).
   * 없으면 `2차 1교시`다. `false`는 차수마다 교시가 하나일 때만 된다.
   */
  periodNames?: false;
  sessions: ExamSessionDefinition[];
  /** 이 교시 구성과 시험 시간을 확인한 곳. */
  source: ExamDefinitionSource;
}

/** 출처 표시에 적는 종목의 값. 작성자와 자료실은 공단이 그 종목의 자료를 개방하며 적은 것이다. */
export interface ExamAttribution {
  /** 공단이 출처 표시 문장에 적은 작성자. */
  author: string;
  /** 큐넷에서 원본을 받을 수 있는 곳의 이름. */
  archive: string;
  /** 그 차수의 결과 화면에만 붙는 말(차수 → 문장). 우리 판정에 넣지 않은 규칙을 알린다. */
  stageNotes?: Readonly<Record<string, string>>;
}

/** 종목 정의. 자리는 `content/exams/<종목>/exam.json`. */
export interface ExamDefinition {
  kind: "exam";
  schemaVersion: 1;
  /** 종목 식별자. 폴더 이름, 교시 파일의 `exam.id`와 같다. */
  id: string;
  name: string;
  publisher: string;
  attribution: ExamAttribution;
  /** 이 차수만 싣는 종목이면 그 차수. `sessions`와 `byYear`의 모든 교시가 이 차수다. */
  onlyStage?: number;
  /** 교시 구성. `byYear`에 든 해에는 그쪽의 것을 쓴다(고르는 일은 `sessionPlanOf` 한곳에서 한다). */
  sessions: ExamSessionDefinition[];
  /** 교시 구성이 다른 해. 연도가 서로 겹치지 않는다. */
  byYear?: ExamYearRange[];
  passing: Passing;
  source: ExamDefinitionSource;
}

export type ExamDefinitionResult =
  | { ok: true; value: ExamDefinition }
  | { ok: false; errors: ContentError[] };
