"use client";

import { useEffect, useRef, useState } from "react";
import { forgetSession, savedAt, saveSession } from "@/lib/offline-save";
import { BUTTON } from "./button";
import { dateLabel } from "./history";

// 무료 교시를 끊긴 채 풀게 받아 두는 단추와, 받아 둔 것을 새것으로 바꾸는 일(W-7b-2). 켠 빌드의 무료 회차에만 놓인다.

/** 받아 둔 것이 새것이 되면 이 창에 알리는 이름. */
const RENEWED = "offline-renewed";

/**
 * 시작 화면의 단추. 워커가 등록된 브라우저에서만 보인다. 등록이 막혀 있으면 `ready`가 끝나지 않아 아무것도 없다.
 * 받아 두었는지는 기억하지 않고 늘 캐시를 본다.
 */
export function SaveSession({ path }: { path: string }) {
  /** 받은 때. 받지 않았으면 null, 아직 모르거나 워커가 없으면 undefined다. */
  const [at, setAt] = useState<number | null>();
  const [message, setMessage] = useState("");
  const busy = useRef(false);

  useEffect(() => {
    let shown = true;
    const look = async () => {
      try {
        await navigator.serviceWorker.ready;
        const found = await savedAt(path);
        if (shown) setAt(found);
      } catch {
        // 워커나 캐시를 쓸 수 없는 브라우저다. 단추를 보이지 않는다.
      }
    };
    void look();
    window.addEventListener(RENEWED, look);
    document.addEventListener("visibilitychange", look);
    return () => {
      shown = false;
      window.removeEventListener(RENEWED, look);
      document.removeEventListener("visibilitychange", look);
    };
  }, [path]);

  if (at === undefined) return null;

  async function press(): Promise<void> {
    if (busy.current) return;
    busy.current = true;
    if (at === null) {
      setMessage("받는 중입니다.");
      const result = await saveSession(path);
      setMessage(
        {
          saved: "",
          full: "자리가 모자라 받지 못했습니다. 기기의 저장 공간을 비운 뒤 다시 눌러 주세요.",
          failed: "받지 못했습니다. 인터넷 연결을 확인하고 화면을 새로 고친 뒤 다시 눌러 주세요.",
        }[result],
      );
    } else {
      await forgetSession(path).catch(() => {});
      setMessage("");
    }
    setAt(await savedAt(path).catch(() => null));
    busy.current = false;
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-neutral-300 p-3 dark:border-neutral-700">
      <div role="status" className="flex flex-col gap-2 text-sm leading-relaxed">
        <p>
          {at === null ? "" : <strong>{`${dateLabel(at)}에 받아 두었습니다. `}</strong>}
          {`${at === null ? "받아 두면 " : ""}인터넷이 끊겨도 이 교시를 풀 수 있습니다. 채점은 다시 연결된 뒤에 합니다.`}
        </p>
        {message === "" ? null : <p className="font-semibold">{message}</p>}
      </div>
      {/* 받은 뒤에도 같은 단추다. 바꿔 끼우면 초점을 잃는다. */}
      <button type="button" onClick={press} className={BUTTON}>
        {at === null ? "받아 두기" : "받은 것 지우기"}
      </button>
    </div>
  );
}

/**
 * 이 쪽이 받아 둔 것에서 열렸는가(끊겼거나 서버가 아프다). `saveSession`이 적어 둔 머리글을 본다.
 * 앱의 링크로 옮겨 온 쪽이면 처음 연 문서의 주소가 달라 아니라고 답한다.
 */
function openedFromSaved(path: string): boolean {
  const [entry] = performance.getEntriesByType("navigation") as Partial<PerformanceNavigationTiming>[];
  // 이 값이 없는 옛 브라우저에서는 새것을 받으려다 말 뿐이다.
  const opened = entry?.name?.split(/[?#]/)[0].endsWith(path);
  return opened === true && entry.serverTiming?.some(({ name }) => name === "saved") === true;
}

/**
 * 연결된 채 열면 받아 둔 교시를 새것으로 바꾼다. 풀던 중이라 시작 화면이 없는 때도 하도록 단추와 따로 둔다.
 * 열린 쪽은 건드리지 않는다. 받아 두지 않은 교시는 아무것도 받지 않는다.
 */
export function RenewSession({ path }: { path: string }) {
  useEffect(() => {
    if (openedFromSaved(path)) return;
    void saveSession(path, true).then(() => window.dispatchEvent(new Event(RENEWED)));
  }, [path]);
  return null;
}
