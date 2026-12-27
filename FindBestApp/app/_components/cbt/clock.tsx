import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { clockLabel, remaining, type Run } from "@/lib/cbt/run";
import type { Subject } from "@/lib/content";
import { BUTTON } from "./button";
import { Dialog } from "./dialog";
import { SkippedNotice } from "./submit";

/** 낭독기에 한 번씩 알리는 때(남은 초)와 그 글. 늦게 돌아온 탭에서도 맞는 말이게 "이하"로 적는다. */
const NOTICES = [
  { seconds: 0, text: "시험 시간이 끝났습니다." },
  { seconds: 5 * 60, text: "남은 시간이 5분 이하입니다." },
  { seconds: 10 * 60, text: "남은 시간이 10분 이하입니다." },
];

/** 시계를 다시 볼 때를 듣는다. 뒤로 가기 캐시에서 나온 때는 저장소가 저장을 다시 읽으며 이 조각도 다시 그린다. */
function subscribe(look: () => void): () => void {
  // 초의 경계와 어긋나도 숫자를 건너뛰지 않게 1초보다 자주 본다. 초가 그대로면 다시 그리지 않는다.
  const timer = setInterval(look, 500);
  document.addEventListener("visibilitychange", look);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", look);
  };
}

/** 남은 시간(초). 볼 때마다 지금 시각으로 다시 셈하고, 초가 바뀔 때 부른 조각만 다시 그린다. */
export function useSecondsLeft(run: Run, limit: number): number {
  return useSyncExternalStore(subscribe, () => Math.ceil((remaining(run, Date.now(), limit) ?? limit) / 1000));
}

/** 시계 자리: 남은 시간이나 시간을 재지 않는다는 글. 시간이 끝나면 창을 띄운다. */
export function Clock({
  run,
  limit,
  shown,
  subjects,
  answers,
  total,
  onSubmit,
  onContinue,
}: {
  run: Run;
  limit: number;
  shown: boolean;
  subjects: readonly Subject[];
  answers: Readonly<Record<number, number>>;
  total: number;
  onSubmit: () => void;
  onContinue: () => void;
}) {
  const seconds = useSecondsLeft(run, limit);
  const notice = NOTICES.find((item) => seconds <= item.seconds)?.text ?? "";
  // 열었을 때 이미 지난 알림은 다시 알리지 않는다.
  const [first] = useState(notice);

  if (run.state !== "running") {
    return (
      <p className="text-center text-sm font-semibold">
        {run.state === "over" ? "시험 시간이 끝나 시간 없이 푸는 중" : "시간 없이 푸는 중"}
      </p>
    );
  }
  return (
    <>
      {/* 초마다 읽히지 않게 `role="timer"`나 `aria-live`를 붙이지 않는다. */}
      {shown ? (
        <p data-clock="" className="text-center text-sm font-semibold tabular-nums">
          {`남은 시간 ${clockLabel(seconds * 1000)}`}
        </p>
      ) : null}
      <p role="status" className="sr-only">
        {notice === first ? "" : notice}
      </p>
      {seconds === 0 ? (
        <TimeUp subjects={subjects} answers={answers} total={total} onSubmit={onSubmit} onContinue={onContinue} />
      ) : null}
    </>
  );
}

/** 시간이 끝났다는 창. 스스로 제출하지 않는다. Esc로 닫으면 답을 잃지 않는 쪽인 "계속 풀기"로 친다. */
function TimeUp({
  subjects,
  answers,
  total,
  onSubmit,
  onContinue,
}: {
  subjects: readonly Subject[];
  answers: Readonly<Record<number, number>>;
  total: number;
  onSubmit: () => void;
  onContinue: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const answered = Object.keys(answers).length;
  useEffect(() => {
    if (dialog.current?.open === false) dialog.current.showModal();
  }, []);
  return (
    <Dialog ref={dialog} title="시험 시간이 끝났습니다" onClose={onContinue}>
      <p className="mt-2 tabular-nums">{`답한 문항 ${answered}개, 답하지 않은 문항 ${total - answered}개`}</p>
      <p className="leading-relaxed break-keep">제출하면 답을 더 고칠 수 없습니다. 고른 답은 어느 쪽을 골라도 그대로입니다.</p>
      <SkippedNotice subjects={subjects} answers={answers} />
      <div className="mt-4 flex flex-col gap-2">
        {/*
         * 창이 뜰 때 초점은 첫 단추로 간다. 보기를 고르던 Space나 Enter가 제출이 되지 않게 이쪽을 앞에 둔다.
         * 닫아야 초점이 있던 자리로 돌아간다. 닫힌 것을 듣고 `onContinue`가 불린다.
         */}
        <button type="button" onClick={() => dialog.current?.close()} className={BUTTON}>
          시간 없이 계속 풀기
        </button>
        <button type="button" onClick={onSubmit} className={BUTTON}>
          제출하기
        </button>
      </div>
    </Dialog>
  );
}
