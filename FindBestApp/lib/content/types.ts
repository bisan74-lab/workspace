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
  /** 형별. 문제지에 형별 표시가 없으면 null. */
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
}

export type Block = BoxBlock | TableBlock;

export interface Question {
  number: number;
  /** 문제지 PDF의 쪽(1부터). */
  page: number;
  /** 대조 상태. none: 옮기기만 함. independent: 다른 담당이 원본과 독립 대조해 불일치를 모두 고침. */
  verification: "none" | "independent";
  /** 지문. 문항 번호(`40.`)를 넣지 않는다. */
  stem: RichText;
  /** 지문과 보기 사이에 있는 것을 원문 순서대로. 없으면 []. */
  blocks: Block[];
  /** 보기 5개. 보기 표식(①~⑤)을 넣지 않는다. */
  choices: RichText[];
}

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
