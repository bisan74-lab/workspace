import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import HomePage from "@/app/page";
import { SITE_NAME } from "@/lib/site";

test("홈 화면에 사이트 이름이 든 h1이 하나 있다", () => {
  render(<HomePage />);

  const headings = screen.getAllByRole("heading", { level: 1 });
  expect(headings).toHaveLength(1);
  expect(headings[0].textContent).toBe(SITE_NAME);
});

test("홈 화면은 준비 중이라고 알리고, 아직 없는 기능으로 가는 링크를 두지 않는다", () => {
  render(<HomePage />);

  expect(screen.getByText(/준비 중/)).toBeDefined();
  expect(screen.queryAllByRole("link")).toHaveLength(0);
  expect(screen.queryAllByRole("button")).toHaveLength(0);
});
