// @vitest-environment node
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { checkExamsDir } from "@/scripts/content-files";
import {
  DIVIDED_SESSIONS,
  makeInventedRound,
  makeTempRoot,
  remove,
  removeDir,
  UNDIVIDED_SESSIONS,
} from "../exams/helpers";
import { runCheck } from "./helpers";

// 연도별 교시 구성을 폴더 교차 검사가 쓰는지 본다(C-2j 수용 기준 5). 회차는 모두 지어낸 것이고 종목 정의는 실제 것의 사본이다.

let root = "";

beforeAll(() => {
  root = makeTempRoot("by-year-folder");
});

afterAll(() => {
  removeDir(root);
});

const check = (dir: string) => {
  const { problems, notices } = checkExamsDir(dir, "E");
  return { lines: problems.map(({ line }) => line), notices };
};

test.each([2014, 2015, 2016])("%i년 자리의 80·120문항 두 파일은 오류도 옮기는 중 알림도 없다", (year) => {
  expect(check(makeInventedRound(path.join(root, `ok-${year}`), year))).toEqual({ lines: [], notices: [] });
});

test("검사 명령(--dir)도 오류 0건, 종료 코드 0이고 알림 줄이 없다", () => {
  const run = runCheck(["--dir", makeInventedRound(path.join(root, "cli"))]);
  expect(run.status).toBe(0);
  expect(run.stdout).toContain("오류 0건");
  expect(run.stdout + run.stderr).not.toContain("알림:");
});

describe("구성이 그 해와 다르면 걸린다", () => {
  test("같은 자료를 2017년 자리에 두면 문항 수, 정답 수, 없는 2차 2교시가 걸린다", () => {
    const { lines, notices } = check(makeInventedRound(path.join(root, "2017"), 2017, UNDIVIDED_SESSIONS));
    expect(lines).toEqual([
      "E/gongin/2017/2-1.json: subjects[2].to: 마지막 과목의 to는 종목 정의(exam.json)에 적힌 2차 1교시의 questionCount(80)와 같아야 합니다(지금 120)",
      "E/gongin/2017/answers.json: sessions[1].answers: 2차 1교시: 정답 수는 종목 정의(exam.json)의 questionCount와 같은 80개여야 합니다(지금 120개)",
      "E/gongin/2017/answers.json: sessions: 종목 정의(exam.json)의 교시 가운데 정답이 없는 것이 있습니다(2차 2교시)",
    ]);
    expect(notices).toEqual(["알림: E/gongin/2017: 옮기는 중인 회차입니다(교시 파일이 없는 교시 2차 2교시)"]);
  });

  test("80·80·40으로 가른 자료를 2016년 자리에 두면 2차 1교시의 문항 수와 없는 교시 2차 2교시가 걸린다", () => {
    expect(check(makeInventedRound(path.join(root, "divided"), 2016, DIVIDED_SESSIONS)).lines).toEqual([
      "E/gongin/2016/2-1.json: subjects[1].to: 마지막 과목의 to는 종목 정의(exam.json)에 적힌 2차 1교시의 questionCount(120)와 같아야 합니다(지금 80)",
      "E/gongin/2016/2-2.json: session: 종목 정의(exam.json)의 byYear[2].sessions에 없는 교시입니다(2차 2교시)",
      "E/gongin/2016/answers.json: sessions[1].answers: 2차 1교시: 정답 수는 종목 정의(exam.json)의 questionCount와 같은 120개여야 합니다(지금 80개)",
      "E/gongin/2016/answers.json: sessions[2]: 종목 정의(exam.json)의 byYear[2].sessions에 없는 교시입니다(2차 2교시)",
    ]);
  });

  test("80·80·40은 2017년 자리에서는 그대로 맞다", () => {
    expect(check(makeInventedRound(path.join(root, "divided-2017"), 2017, DIVIDED_SESSIONS))).toEqual({
      lines: [],
      notices: [],
    });
  });

  test("2016년에 2차 파일이 없으면 없는 교시는 2차 1교시 하나다(2차 2교시를 기다리지 않는다)", () => {
    const dir = makeInventedRound(path.join(root, "partial"));
    remove(dir, "gongin/2016/2-1.json");
    remove(dir, "gongin/2016/answers.json");
    expect(check(dir)).toEqual({
      lines: [],
      notices: [
        "알림: E/gongin/2016: 옮기는 중인 회차입니다(교시 파일이 없는 교시 2차 1교시. 정답 파일(answers.json) 없음)",
      ],
    });
  });
});
