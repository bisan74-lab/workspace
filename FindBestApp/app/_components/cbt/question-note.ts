import { useState, useSyncExternalStore } from "react";
import { createRecordStore, notedNumbers, readSession, type SessionShape } from "@/lib/cbt/record";

// 문항 쪽이 아는 오답노트(W-15). 이 브라우저의 그 교시 노트를 읽어 이 문항이 있는지, 다음은 몇 번인지 낸다.
// 셈과 저장은 기록 쪽과 같은 것(`record.ts`)을 쓴다. 서버에서 그린 HTML에는 노트에 관한 글이 없다.

export interface QuestionNote {
  /** 노트에 남은 문항 가운데 이 번호보다 큰 첫 번호. 없으면 null이다. */
  next: number | null;
  /** 이 문항이 노트에 있다는 글. 빼거나 되돌린 뒤에는 그 일이 어떻게 됐는지다. */
  text: string;
  /** 이 교시의 노트에 남은 문항의 수를 적은 글. */
  leftText: string;
  /** `toggle`을 부르는 단추의 글. */
  action: string;
  /** 이 문항을 노트에서 뺀다. 뺀 뒤에는 되돌린다. */
  toggle: () => void;
}

/** 이 문항이 노트에 없으면 null이다. 이 화면에서 뺀 문항은 되돌릴 수 있게 있는 것으로 친다. */
export function useQuestionNote(session: SessionShape, number: number): QuestionNote | null {
  const [store] = useState(() => createRecordStore(session.examId));
  const text = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
  /** 이 화면에서 마지막으로 빼거나 되돌리려 한 일. 되돌렸으면 null이다. */
  const [last, setLast] = useState<{ at: number; removing: boolean; saved: boolean } | null>(null);

  // 서버에서 그릴 때와 첫 그리기에는 null이고, 저장소가 막혔으면 빈 글자다.
  if (!text) return null;
  const { subjects } = readSession(JSON.parse(text), session);
  const own = subjects.find(({ missed }) => missed?.includes(number));
  const at = own?.last?.at;
  if (own === undefined || at === undefined) return null;
  const removed = own.removed.includes(number);
  // 그 과목을 다른 탭에서 다시 풀었으면 앞의 일은 맞지 않다.
  const recent = last?.at === at ? last : null;
  if (removed && recent === null) return null;

  const left = notedNumbers(subjects);
  const failed = recent !== null && !recent.saved && recent.removing !== removed;
  return {
    next: left.find((other) => other > number) ?? null,
    text: failed
      ? `이 브라우저에 저장하지 못해 ${number}번을 ${removed ? "되돌리지" : "빼지"} 못했습니다.`
      : removed
        ? `${number}번을 노트에서 뺐습니다.`
        : "오답노트에 있는 문항입니다.",
    leftText: left.length === 0 ? "이 교시에 남은 문항이 없습니다." : `이 교시에 ${left.length}문항 남았습니다.`,
    action: removed ? "되돌리기" : "노트에서 빼기",
    toggle() {
      const saved = store.editNote(session, at, (before) => (removed ? before.filter((other) => other !== number) : [...before, number]));
      setLast(removed && saved ? null : { at, removing: !removed, saved });
    },
  };
}
