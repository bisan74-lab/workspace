import Link from "next/link";
import { useRef } from "react";
import { clockLabel, type Run } from "@/lib/cbt/run";
import { BUTTON } from "./button";
import { useSecondsLeft } from "./clock";
import { useKeepFocus } from "./keep-focus";

/** 푸는 중에 뒤로 갔을 때 묻는 화면(W-2c). 여기 있는 동안에도 시계는 간다. 여기서 한 번 더 뒤로 가면 쪽을 떠난다. */
export function LeaveView({
  run,
  limit,
  saved,
  roundPath,
  onContinue,
  onPause,
}: {
  run: Run;
  limit: number;
  /** 이 브라우저에 풀이가 저장되고 있는가. */
  saved: boolean;
  /** 나가면 가는 회차 쪽. 앞 쪽이 없는 탭에서도 나갈 수 있게 뒤로 가지 않고 링크로 간다. */
  roundPath: string;
  onContinue: () => void;
  onPause: () => void;
}) {
  const seconds = useSecondsLeft(run, limit);
  const timed = run.state === "running";
  const ended = timed && seconds === 0;
  const stay = useRef<HTMLButtonElement>(null);
  const keepFocus = useKeepFocus(() => stay.current);
  return (
    <>
      {timed ? <p className="tabular-nums">{`남은 시간 ${clockLabel(seconds * 1000)}`}</p> : null}
      <p className="leading-relaxed">
        {ended ? "시험 시간이 끝났습니다. " : ""}
        {!saved
          ? "나가면 고른 답이 사라집니다."
          : !timed
            ? "나가도 고른 답은 이 브라우저에 남아 있어 이어서 풀 수 있습니다."
            : ended
              ? "나가도 고른 답은 이 브라우저에 남아 있습니다."
              : "나가도 고른 답은 이 브라우저에 남아 있습니다. 멈추지 않고 나가면 시간이 계속 갑니다."}
      </p>
      <button ref={stay} type="button" onClick={onContinue} className={BUTTON}>
        계속 풀기
      </button>
      {/* 끝난 시계는 멈출 수 없다. 여기 있던 초점은 "계속 풀기"로 간다. */}
      {timed && !ended ? (
        <Link href={roundPath} prefetch={false} onClick={onPause} {...keepFocus} className={BUTTON}>
          멈추고 나가기
        </Link>
      ) : null}
      <Link href={roundPath} prefetch={false} className={BUTTON}>
        그냥 나가기
      </Link>
    </>
  );
}
