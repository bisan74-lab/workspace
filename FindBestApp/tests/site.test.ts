import { expect, test } from "vitest";
import { metadata } from "@/app/layout";
import { SITE_DESCRIPTION, SITE_NAME } from "@/lib/site";

const HANGUL = /[가-힣]/;

test("사이트 이름과 설명은 한글이 든 글이다", () => {
  expect(SITE_NAME).toMatch(HANGUL);
  expect(SITE_DESCRIPTION).toMatch(HANGUL);
});

test("문서 제목과 설명 메타는 lib/site의 값을 쓴다", () => {
  expect(metadata.title).toEqual({
    default: SITE_NAME,
    template: `%s | ${SITE_NAME}`,
  });
  expect(metadata.description).toBe(SITE_DESCRIPTION);
});
