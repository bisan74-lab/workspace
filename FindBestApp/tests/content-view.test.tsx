import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { QuestionView } from "@/app/_components/question/question-view";
import { readFigures } from "@/lib/content/figures";
import { listExams, sessionSegment } from "@/lib/exams";
import { examDefinitionDraft } from "./content/helpers";
import { REAL_EXAMS_DIR, realSessionFiles } from "./exams/helpers";
import { differentPlace } from "./question-helpers";

// 저장소의 모든 문항을 그려 본다(C-2n 수용 기준 9). 잠긴 회차는 빌드가 그리지 않으므로 깨지는 것을 여기서 잡는다.
// 잠긴 회차의 글이 실패 메시지로 나가지 않게 자리만 모은다(그리다 던져진 오류에도 글이 들어 있어 옮기지 않는다).

const sessions = realSessionFiles();

test("공개 회차의 교시가 빠짐없이 들어 있다", () => {
  const published = listExams().flatMap((exam) =>
    exam.rounds.flatMap((round) =>
      round.sessions.map((session) => [`${exam.id}/${round.year}/${sessionSegment(session)}`, session.questionCount]),
    ),
  );
  expect(published.map(([name]) => name)).toContain("gongin/2026/1-1");
  expect(sessions.map(({ name, file }) => [name, file.questions.length])).toEqual(expect.arrayContaining(published));
});

const { attribution } = examDefinitionDraft();

describe.each(["읽는 화면", "푸는 화면"])("%s", (screen) => {
  test.each(sessions)("$name: 던지지 않고 글이 교시 파일과 같다", ({ name, file }) => {
    const round = { ...file.exam, examName: file.exam.name, attribution };
    const { images } = readFigures(file, path.dirname(path.join(REAL_EXAMS_DIR, name)));
    const page = document.createElement("div");
    const problems = file.questions.flatMap((question) => {
      const place = `${name} ${question.number}번`;
      try {
        page.innerHTML = renderToStaticMarkup(
          <QuestionView
            round={round}
            session={file.session}
            question={question}
            figures={images}
            pick={screen === "푸는 화면"}
          />,
        );
      } catch {
        return [`${place}: 그리다가 던졌다`];
      }
      const different = differentPlace(page.children[0], question);
      return different === null ? [] : [`${place}: ${different}`];
    });
    expect(problems).toEqual([]);
  });
});
