import { expect, type Page, test } from "@playwright/test";
import { EXAM_ID, FREE_YEAR } from "./fake-exams.ts";

// 무료 회차를 푸는 두 길. 자료는 저장소의 2026년이다.
// 정답을 여기에 적지 않는다. 고를 보기는 돌릴 때 `answers.json`에서 읽어 정한다.

const ROUND = `/${EXAM_ID}/${FREE_YEAR}`;
const SESSION = `${ROUND}/2-2`;

const choice = (page: Page, number: number, value: number) => page.locator(`input[name="q-${number}"][value="${value}"]`);
const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();

test("풀이 → 채점 → 틀린 문항 → 기록 → 오답노트를 이어 풀기", async ({ page, request }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  const answerRequests: string[] = [];
  page.on("request", (sent) => {
    if (sent.url().includes("answers.json")) answerRequests.push(sent.url());
  });

  // `request`는 화면과 따로라 위의 셈에 들지 않는다.
  const { answers }: { answers: number[][] } = await (await request.get(`${SESSION}/answers.json`)).json();
  const wrong = [1, 2, 3, 4, 5].find((value) => !answers[0].includes(value));
  if (wrong === undefined) throw new Error("1번이 전항 정답이라 틀리게 고를 수 없습니다. 다른 문항으로 바꿔 주세요.");

  await page.goto(ROUND);
  await page.getByRole("link", { name: "2차 2교시 풀기" }).click();
  await press(page, "시간 없이 풀기");
  await choice(page, 1, wrong).check();
  await press(page, "다음");
  await choice(page, 2, answers[1][0]).check();
  await press(page, "제출");
  const dialog = page.getByRole("dialog", { name: "제출할까요?" });
  await expect(dialog).toContainText("답한 문항 2개");
  expect(answerRequests, "제출하기 전에는 정답을 받지 않는다").toEqual([]);
  await dialog.getByRole("button", { name: "제출하기" }).click();

  await expect(page.getByRole("heading", { name: "채점 결과" })).toBeVisible();
  await expect(page.getByText("맞은 문항 1/40")).toBeVisible();
  expect(answerRequests, "제출한 뒤에 정답을 받는다(위의 셈이 헛돌지 않는다)").not.toEqual([]);

  // 1교시를 풀지 않아 판정이 없다. 그 문장 뒤의 링크로 1교시에 갔다가 뒤로 오면 이 결과 화면이다.
  await page.getByText("1교시도 풀어야 볼 수 있습니다.").locator("xpath=following-sibling::*[1]").click();
  await expect(page).toHaveURL(`${ROUND}/2-1/cbt`);
  await expect(page.getByRole("heading", { name: "시작하기 전에" })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(`${SESSION}/cbt`);
  await expect(page.getByText("맞은 문항 1/40")).toBeVisible();

  await page.getByRole("group", { name: "틀린 문항", exact: true }).getByRole("button", { name: /^1번/ }).click();
  await expect(page.locator("[data-item]:visible [name='q-1']").first()).toBeVisible();
  await expect(page.locator("[data-grade]")).toHaveText(/^틀림/);

  await press(page, "결과로 돌아가기");
  await page.getByRole("link", { name: "학습 기록과 오답노트" }).click();
  await expect(page).toHaveURL(`/${EXAM_ID}/record`);
  const missed = page.locator("[data-note]").getByRole("group", { name: "틀린 문항", exact: true });
  await expect(missed.getByRole("link")).toHaveText(["1번"]);

  // 1번은 틀렸고 2번은 맞았고 나머지는 답하지 않았다. 노트의 1번 다음은 3번이고, 마지막은 40번이다.
  await missed.getByRole("link").click();
  await expect(page).toHaveURL(`${SESSION}/1`);
  await expect(page.getByText("이 교시에 39문항 남았습니다.")).toBeVisible();
  await choice(page, 1, wrong).check();
  await press(page, "채점");
  await expect(page.locator("[data-grade]")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "노트의 다음 문항 3번" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${SESSION}/3`);
  await choice(page, 3, 1).check();
  await press(page, "채점");
  await press(page, "노트에서 빼기");
  await expect(page.getByText("3번을 노트에서 뺐습니다.")).toBeVisible();

  await page.goto(`${SESSION}/40`);
  await choice(page, 40, 1).check();
  await press(page, "채점");
  await page.getByRole("link", { name: "오답노트로 가기" }).click();
  await expect(page).toHaveURL(`/${EXAM_ID}/record`);
  const unanswered = page.locator("[data-note]").getByRole("group", { name: "답하지 않은 문항", exact: true });
  await expect(unanswered.getByRole("link")).toHaveCount(37);
  expect(errors).toEqual([]);
});

test("새로 고쳐 이어 풀고, 홈에서 풀던 교시로 돌아와 이어 풀기", async ({ page }) => {
  await page.goto(`${SESSION}/cbt`);
  await press(page, "시간 재고 풀기");
  await choice(page, 1, 3).check();
  await press(page, "다음");
  await choice(page, 2, 4).check();

  await page.reload();
  await expect(page.getByRole("button", { name: "멈추기" })).toBeVisible();
  await expect(choice(page, 2, 4)).toBeVisible();
  await expect(choice(page, 2, 4)).toBeChecked();
  await expect(choice(page, 1, 3)).toBeHidden();
  await press(page, "이전");
  await expect(choice(page, 1, 3)).toBeVisible();
  await expect(choice(page, 1, 3)).toBeChecked();

  await press(page, "다음");
  await page.goto("/");
  const ongoing = page.getByRole("region", { name: "이어 풀기" }).getByRole("link");
  await expect(ongoing).toHaveCount(1);
  await expect(ongoing).toContainText("2차 2교시");
  await expect(ongoing).toContainText("답한 문항 2개, 시간이 가고 있습니다");
  await ongoing.click();
  await expect(page).toHaveURL(`${SESSION}/cbt`);
  await expect(page.getByRole("button", { name: "멈추기" })).toBeVisible();
  await expect(choice(page, 2, 4)).toBeVisible();
  await expect(choice(page, 2, 4)).toBeChecked();
  await expect(page.getByRole("button", { name: "답안 표 2/40 답함" })).toBeVisible();
});

test("넓은 화면에서 본문과 바닥글과 아래 막대가 함께 넓어지고 40번의 표가 밀지 않아도 다 보이기", async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.goto(`${ROUND}/1-1/cbt`);
  await press(page, "시간 없이 풀기");
  await page.getByRole("button", { name: /^답안 표/ }).click();
  await page.getByRole("dialog", { name: "답안 표" }).getByRole("button", { name: /^40번/ }).click();

  const table = page.getByRole("group", { name: "40번 표", exact: true });
  await expect(table).toBeVisible();
  const widthOf = async (selector: string) => (await page.locator(selector).boundingBox())?.width ?? 0;
  const main = await widthOf("main");
  expect(main, "휴대폰의 폭(448px)에 묶이지 않는다").toBeGreaterThan(448);
  expect(await widthOf("footer ul"), "바닥글").toBeCloseTo(main, 0);
  expect(await widthOf("[data-bottom-bar]"), "아래 막대").toBeCloseTo(main, 0);
  expect(await table.evaluate((area) => area.scrollWidth - area.clientWidth), "표의 가려진 폭").toBeLessThanOrEqual(0);
});
