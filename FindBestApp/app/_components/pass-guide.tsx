import Link from "next/link";
import {
  type Access,
  accessOf,
  cbtPath,
  type LockedPlace,
  passRounds,
  type PublicExam,
  questionTitle,
  questionTrail,
  roundPath,
  roundTitle,
  sessionTitle,
  sessionTrail,
} from "@/lib/exams";
import { AccessBadge } from "./access-badge";
import { Breadcrumb } from "./breadcrumb";

// 잠긴 회차를 알리는 글(M-2). 회차 쪽과 종목 홈, 잠긴 주소의 안내 화면이 쓴다.
// 안내 화면은 문항이 아니라 자리(`LockedPlace`)만 받는다. 문항이나 정답을 내는 함수의 값을 여기로 넘기지 않는다.
//
// 글을 고칠 때 지킬 것(`tests/pass-guide.test.tsx`가 본다):
// - 지금 있는 것만 말한다. 값, 파는 때, 사는 법, 해설을 말하지 않는다. 기록과 오답노트는 무료라 이용권의 내용으로 적지 않는다.
// - 왜 거절했는지(기한이 지남, 서명이 틀림) 가려 말하지 않는다.
// - 아직 열지 않은 회차에는 이용권이 있으면 열린다고도, 언제 연다고도 하지 않는다.

/** 판매하지 않는다는 문장은 여기 한 곳에만 있다. */
export const NOT_SOLD = "이용권은 아직 판매하지 않습니다.";

/** 잠긴 회차에 붙는 한 줄. */
export function accessLine(access: Exclude<Access, "free">): string {
  return access === "pass" ? "이용권이 있어야 풀 수 있는 회차입니다." : "아직 풀 수 없는 회차입니다.";
}

/** 이용권으로 무엇이 열리는지. */
export function PassGuide({ exam }: { exam: PublicExam }) {
  return (
    <section
      aria-labelledby="pass-heading"
      className="flex flex-col gap-2 rounded-xl border border-neutral-300 p-4 text-base leading-relaxed dark:border-neutral-700"
    >
      <h2 id="pass-heading" className="text-lg font-semibold">
        이용권 안내
      </h2>
      <p className="font-semibold">{NOT_SOLD}</p>
      <p>{`이용권으로 여는 회차: ${passRounds(exam).map(roundTitle).join(", ")}`}</p>
      <p>이 회차들에서 할 수 있는 일: 문제 읽기, 시간 재고 풀기, 과목별 채점, 틀린 문항 다시 보기</p>
      <p>문제와 정답은 그 해 시험의 것이라 지금의 법과 다를 수 있습니다.</p>
    </section>
  );
}

/** 잠긴 주소가 가리키는 화면: 교시 쪽, 푸는 화면, 문항 쪽(번호). */
type At = "read" | "cbt" | number;

function placeTitle({ round, session }: LockedPlace, at: At): string {
  if (typeof at === "number") return questionTitle(round, session, at);
  return `${roundTitle(round)} ${round.examName} ${sessionTitle(session)}${at === "cbt" ? " 풀기" : ""}`;
}

function lockedAccess({ round }: LockedPlace): Exclude<Access, "free"> {
  return accessOf(round) === "pass" ? "pass" : "unopened";
}

/** 안내 화면의 제목과 설명. */
export function guideTexts(place: LockedPlace, at: At): { title: string; description: string } {
  const access = lockedAccess(place);
  return {
    title: `${placeTitle(place, at)}: ${access === "pass" ? "이용권 안내" : "아직 열지 않은 회차"}`,
    description: accessLine(access),
  };
}

/** 안내 화면의 몸. 잠긴 주소 그대로에서 보인다. */
export function GuideContent({ at, ...place }: LockedPlace & { at: At }) {
  const { exam, round, session } = place;
  const access = lockedAccess(place);
  const free = exam.rounds.find((candidate) => candidate.free);
  const trail =
    typeof at === "number"
      ? questionTrail(round, session, at)
      : [...sessionTrail(round, session), ...(at === "cbt" ? [{ name: "풀기", path: cbtPath(round, session) }] : [])];
  return (
    <main className="mx-auto flex w-full max-w-page flex-1 flex-col gap-6 px-5 py-6 break-keep">
      <Breadcrumb trail={trail} />
      <header className="flex flex-col items-start gap-3">
        <h1 className="text-2xl font-bold tracking-tight">{placeTitle(place, at)}</h1>
        <AccessBadge round={round} />
        <p className="text-base leading-relaxed">{accessLine(access)}</p>
      </header>
      {access === "pass" ? <PassGuide exam={exam} /> : null}
      <div className="flex flex-col gap-2">
        {free === undefined ? null : (
          <Link
            href={roundPath(free)}
            prefetch={false}
            className="flex min-h-12 items-center justify-center rounded-lg bg-neutral-900 px-4 py-2 text-center text-base font-semibold text-white active:bg-neutral-700 dark:bg-neutral-100 dark:text-neutral-950 dark:active:bg-neutral-300"
          >
            {`무료 회차 ${roundTitle(free)} 보기`}
          </Link>
        )}
        <Link
          href={roundPath(round)}
          prefetch={false}
          className="flex min-h-12 items-center justify-center rounded-lg border border-neutral-500 px-4 py-2 text-center text-base font-semibold active:bg-neutral-100 dark:border-neutral-400 dark:active:bg-neutral-900"
        >
          {`${roundTitle(round)} 교시와 과목 보기`}
        </Link>
      </div>
    </main>
  );
}
