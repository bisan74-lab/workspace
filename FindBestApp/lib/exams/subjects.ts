import type { Subject } from "../content/index.ts";
import type { PublicRound } from "./catalog.ts";

// 해마다 조금씩 다르게 적힌 과목을 묶는다(W-5b). 묶는 규칙은 여기 한 곳에만 있다.

/** 여러 회차에서 같은 과목으로 보는 것들. */
export interface SubjectGroup {
  stage: number;
  /** 화면에 보이는 이름. 가장 최근 회차의 것이다. */
  name: string;
  /** 읽기 계층이 낸 과목 그대로다(베낀 것이 아니다). */
  members: readonly { year: number; subject: Subject }[];
}

/**
 * 과목을 이름으로 묶는다. 같은 차수에서 공백을 뗀 이름의 한쪽이 다른 쪽의 앞부분이면 같은 과목이다.
 * 순서로 묶지 않는다: 2차 과목의 순서가 다른 해가 있다. 한 해의 두 과목은 한 묶음에 들지 않는다.
 * `rounds`는 연도가 큰 것부터다. 묶음은 차수 순이고, 차수 안에서는 가장 최근 회차의 순서다.
 */
export function groupSubjects(rounds: readonly PublicRound[]): SubjectGroup[] {
  const groups: { stage: number; name: string; members: { year: number; subject: Subject }[] }[] = [];
  const bare = (name: string) => name.replaceAll(/\s/g, "");
  for (const { year, sessions } of rounds) {
    for (const { stage, subjects } of sessions) {
      for (const subject of subjects) {
        const name = bare(subject.name);
        const free = groups.filter((group) => group.stage === stage && !group.members.some((member) => member.year === year));
        const find = (same: (other: string) => boolean) =>
          free.find(({ members }) => members.some((member) => same(bare(member.subject.name))));
        const group =
          find((other) => other === name) ?? find((other) => other.startsWith(name) || name.startsWith(other));
        if (group === undefined) groups.push({ stage, name: subject.name, members: [{ year, subject }] });
        else group.members.push({ year, subject });
      }
    }
  }
  return groups.sort((a, b) => a.stage - b.stage);
}
