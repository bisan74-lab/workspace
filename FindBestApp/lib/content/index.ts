// 문항 데이터 형식의 한 입구. 화면·테스트는 `@/lib/content`에서, 스크립트는 상대 경로(`../lib/content/index.ts`)로 가져온다.
export type {
  Block,
  BoxBlock,
  BoxItem,
  BoxTableItem,
  BoxTextItem,
  ChoiceFigure,
  ContentError,
  Exam,
  FigureBlock,
  FootnoteBlock,
  Question,
  RichText,
  RichTextNode,
  RichTextResult,
  Session,
  SessionFile,
  SessionFileResult,
  Source,
  Subject,
  TableBlock,
  TableBody,
  TableCell,
} from "./types.ts";
export { questionId } from "./question-id.ts";
export { parseRichText } from "./rich-text.ts";
export { validateSessionFile } from "./validate.ts";

// 정답 파일과 종목 정의(C-2c). 형식의 원본은 `types.ts`의 타입과 아래 두 검증기다.
export type {
  Answer,
  AnswersFile,
  AnswersFileResult,
  AnswersSession,
  AnswersSource,
  ExamAttribution,
  ExamDefinition,
  ExamDefinitionResult,
  ExamDefinitionSource,
  ExamSessionDefinition,
  ExamYearRange,
  Passing,
} from "./types.ts";
export { validateAnswersFile } from "./answers.ts";
export { type SessionPlan, sessionPlanOf, validateExamDefinition } from "./exam-definition.ts";
