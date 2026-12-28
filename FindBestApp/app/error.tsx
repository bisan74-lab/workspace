"use client";

// 화면을 그리다 오류가 났을 때의 화면(W-18). 틀(`layout.tsx`)까지 깨진 때는 `global-error.tsx`가 이것을 그대로 쓴다.
// Next.js가 넘기는 오류는 받지 않는다. 내용도 번호도 보이지 않고 어디로도 보내지 않는다.
// 이 파일은 모든 쪽이 두 벌씩(오류 화면마다 한 벌) 받는다. 글과 클래스를 늘리지 않는다.

/** 누른 것이 화면과 함께 사라졌다. 바뀐 것을 읽어 주게 초점을 제목에 둔다. */
const focus = (heading: HTMLElement | null) => heading?.focus();

export default function ErrorPage() {
  return (
    <main className="mx-auto flex w-full max-w-page flex-1 flex-col justify-center gap-3 px-5 py-16 text-center break-keep">
      {/* 서버에서 난 오류면 쪽의 제목이 없다. */}
      <title>화면을 열지 못했습니다</title>
      <h1 ref={focus} tabIndex={-1} className="text-2xl font-bold">
        화면을 열지 못했습니다
      </h1>
      {/* 저장이 막힌 브라우저에서는 앞 문장만으로는 고른 답까지 남은 것으로 읽힌다. */}
      <p>이 브라우저에 저장된 답과 기록은 그대로 있습니다. 저장되지 않는다는 안내가 나왔다면 고른 답은 남지 않습니다.</p>
      <button
        onClick={() => window.location.reload()}
        className="mt-3 rounded-lg bg-neutral-900 py-3 font-semibold text-white dark:bg-neutral-100 dark:text-neutral-950"
      >
        다시 열기
      </button>
      {/* `Link`가 아니다. 홈에서 난 오류면 주소가 그대로라 아무 일도 없고, 틀까지 깨졌으면 `Link`도 믿을 수 없다. 새로 연다. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/" className="rounded-lg border border-neutral-500 py-3 font-semibold">
        홈으로 가기
      </a>
    </main>
  );
}
