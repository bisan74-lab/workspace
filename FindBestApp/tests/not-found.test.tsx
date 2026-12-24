import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import NotFound from "@/app/not-found";

test("없는 주소 화면은 한글로 안내하고 홈으로 가는 링크를 둔다", () => {
  render(<NotFound />);

  const heading = screen.getByRole("heading", { level: 1 });
  expect(heading.textContent).toMatch(/[가-힣]/);

  const links = screen.getAllByRole("link");
  expect(links).toHaveLength(1);
  expect(links[0].getAttribute("href")).toBe("/");
  expect(links[0].textContent).toMatch(/홈/);
});
