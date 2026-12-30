import { progressKey } from "@/lib/cbt/progress";
import { accessOf, cbtPath, type PublicExam, roundTitle, sessionTitle } from "@/lib/exams";
import { OngoingList } from "./ongoing-list";

/** 홈의 "이어 풀기"(W-17). 열 수 있는 회차의 교시마다 이름과 저장의 열쇠를 넘기고, 읽고 보이는 일은 브라우저가 한다. */
export function Ongoing({ exams }: { exams: readonly PublicExam[] }) {
  const rounds = exams.flatMap((exam) => exam.rounds).filter((round) => accessOf(round) !== "unopened");
  return (
    <OngoingList
      sessions={rounds.flatMap((round) =>
        round.sessions.map((session) => ({
          title: `${roundTitle(round)} ${round.examName} ${sessionTitle(session)}`,
          path: cbtPath(round, session),
          storageKey: progressKey({ ...round, ...session }),
          minutes: session.minutes,
          questionCount: session.questionCount,
        })),
      )}
    />
  );
}
