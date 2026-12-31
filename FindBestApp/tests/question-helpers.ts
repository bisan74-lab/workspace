import { expect } from "vitest";
import type { Question, TableBody } from "@/lib/content";

// 그려진 문항에서 글을 꺼내 문항 데이터와 견주는 일. 교시 쪽·푸는 화면·지어낸 예 테스트가 같이 쓴다.

const MARKS = ["①", "②", "③", "④", "⑤"];

/** 원문의 글에서 `<u>`·`<sup>`·`<sub>` 태그만 떼고, 수식은 `□` 하나로, `\$`는 `$`로 바꾼다. */
export function sourceText(text: string): string {
  return text
    .replaceAll(/\\\$|\$[^$]*\$/g, (found) => (found === "\\$" ? "$" : "□"))
    .replaceAll(/<\/?(?:u|sup|sub)>/g, "");
}

/** 그려진 조각의 글. 수식은 `□` 하나로 바꾼다. */
function shownText(element: Element): string {
  const copy = element.cloneNode(true) as Element;
  copy.querySelectorAll("math").forEach((math) => math.replaceWith("□"));
  return copy.textContent ?? "";
}

/** 문항의 글 전부를 자리 이름과 함께 원문 순서로. */
function sourceTexts(question: Question): [place: string, text: string][] {
  const table = (body: TableBody) =>
    body.rows.flatMap((row) => row.map((cell): [string, string] => ["칸", sourceText(cell.text)]));
  return [
    ["지문", sourceText(question.stem)],
    ...question.blocks.flatMap((block): [string, string][] => {
      if (block.type === "table") return table(block);
      if (block.type === "footnote") return [["각주", sourceText(block.text)]];
      if (block.type === "figure") return [["그림", block.alt]];
      return block.items.flatMap((item): [string, string][] =>
        item.type === "table" ? table(item) : [["항목", sourceText(item.text)]],
      );
    }),
    ...(question.choiceHeaders ?? []).map((text): [string, string] => ["머리글", sourceText(text)]),
    ...question.choices.flat().map((text): [string, string] => ["보기", sourceText(text)]),
    ...(question.choiceHeaders === undefined ? (question.choiceFigures ?? []) : []).map(
      ({ alt }): [string, string] => ["보기의 그림", alt],
    ),
  ];
}

/** 그려진 문항의 글 전부. 보기 표식이 ①~⑤ 차례인지도 본다(견주기에서는 뺀다). */
function shownTexts(article: Element): [place: string, text: string][] {
  const found: [string, string][] = [];
  const cells = (scope: Element, selector: string, place: string) =>
    scope.querySelectorAll(selector).forEach((cell) => found.push([place, shownText(cell)]));
  let marks: (string | null)[] = [];
  for (const child of Array.from(article.children)) {
    if (child.matches('[data-part="stem"]')) found.push(["지문", shownText(child)]);
    else if (child.matches('[data-part="footnote"]')) found.push(["각주", shownText(child)]);
    else if (child.matches('[data-part="figure"]')) found.push(["그림", child.querySelector("img")?.alt ?? ""]);
    else if (child.matches('[data-part="box"]')) {
      for (const item of Array.from(child.children)) {
        if (item.querySelector("table") === null) found.push(["항목", shownText(item)]);
        else cells(item, "th, td", "칸");
      }
    } else if (child.matches("ol")) {
      marks = Array.from(child.children, (choice) => choice.children[0].textContent);
      for (const choice of Array.from(child.children)) {
        expect(choice.children).toHaveLength(2);
        found.push(["보기", shownText(choice.children[1])]);
      }
    } else if (child.matches("fieldset")) {
      // 푸는 화면. 줄마다 라디오, 표식, 글이거나 첫 칸에 라디오와 표식이 든 표다.
      const plain = Array.from(child.querySelectorAll(":scope > div > label"));
      const rows = Array.from(child.querySelectorAll("tr[data-choice-row]"));
      marks = [...plain, ...rows.map((row) => row.querySelector("label") as Element)].map((label) => {
        expect(label.children[0].matches('input[type="radio"]')).toBe(true);
        return label.children[1].textContent;
      });
      for (const label of plain) {
        expect(label.children).toHaveLength(3);
        found.push(["보기", shownText(label.children[2])]);
      }
      cells(child, 'th[scope="col"]', "머리글");
      cells(child, "tr[data-choice-row] > td", "보기");
    } else if (child.matches('[aria-label$="번 보기"]')) {
      marks = Array.from(child.querySelectorAll('th[scope="row"]'), (mark) => mark.textContent);
      cells(child, 'th[scope="col"]', "머리글");
      cells(child, "tr:not(:first-child) > td", "보기");
    } else if (child.matches('[aria-label$="번 표"]')) cells(child, "th, td", "칸");
  }
  article.querySelectorAll<HTMLImageElement>("ol img, fieldset img").forEach((image) => found.push(["보기의 그림", image.alt]));
  expect(marks).toEqual(MARKS);
  return found;
}

/**
 * `expectSameText`와 같은 것을 견주되 글을 내지 않고 처음 다른 자리만 돌려준다(같으면 null).
 * 잠긴 회차에 쓴다. 테스트의 실패 메시지로 그 글이 나가면 안 된다.
 */
export function differentPlace(article: Element, question: Question): string | null {
  let shown: [place: string, text: string][];
  try {
    shown = shownTexts(article);
  } catch {
    // 던져진 것에 그려진 글이 들어 있을 수 있어 옮기지 않는다.
    return "보기의 짜임이 다르다";
  }
  const expected = sourceTexts(question);
  const at = expected.findIndex(([place, text], i) => shown[i]?.[0] !== place || shown[i][1] !== text);
  if (at !== -1) return `${at + 1}번째 글(${expected[at][0]})이 다르다`;
  return shown.length === expected.length ? null : `글이 ${expected.length}개여야 하는데 ${shown.length}개다`;
}

/** 그려진 문항의 글이 문항 데이터의 글과 한 글자도 다르지 않다. 견준 글의 수를 돌려준다. */
export function expectSameText(article: Element, question: Question): number {
  const expected = sourceTexts(question);
  expect(shownTexts(article)).toEqual(expected);
  return expected.length;
}
