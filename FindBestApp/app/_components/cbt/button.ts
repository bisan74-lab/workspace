/** 푸는 화면과 문항 쪽의 단추. 누르는 자리는 48px 이상이다. 안쪽 여백은 글자를 200%로 키워도 셋이 한 줄에 들어가게 좁게 둔다. */
export const BUTTON =
  "flex min-h-12 items-center justify-center rounded-lg border border-neutral-500 px-1 text-base font-semibold active:bg-neutral-100 disabled:opacity-40 dark:border-neutral-400 dark:active:bg-neutral-800";

/**
 * 창 안의 단추 줄. 같은 폭으로 나란히 놓고, 글자를 키워 7.5rem씩 들어가지 않으면 한 줄에 하나씩 놓는다.
 * 폭을 그냥 나누면 가로 320에 글자 200%에서 단추의 글이 잘린다.
 */
export const DIALOG_BUTTONS =
  "mt-4 grid grid-cols-[repeat(auto-fit,minmax(min(100%,7.5rem),1fr))] gap-2 break-keep";
