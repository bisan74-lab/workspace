# 자율주행 루틴 묶음

Claude Code에서 "기획 → 분석 → 개발 → 검증 → 재수정"을 역할별 에이전트로 돌리는 루틴을 다른 프로젝트에 그대로 옮겨 쓰기 위한 묶음이다. 이 저장소(국가전문자격 기출 CBT 웹앱)에서 실제로 돌린 것에서 프로젝트에 묶인 내용을 빼고 남긴 것이다.

## 들어 있는 것

| 파일 | 무엇인가 |
|---|---|
| `agents/*.md` | 역할별 에이전트 정의 5개(기획, 분석, 개발, 검증, 재수정). 프로젝트 내용은 `CLAUDE.md`에서 읽도록 써서 그대로 쓸 수 있다 |
| `templates/CLAUDE.md` | 루틴 규칙, 사람 확인이 필요한 일, 지켜야 할 것의 틀. `<...>` 자리를 채운다 |
| `templates/docs/backlog.md` | 할 일과 상태 기록의 틀 |
| `templates/docs/facts.md` | 확인된 사실 기록의 틀 |
| `install.sh` | 위 파일들을 대상 프로젝트에 복사한다 |
| `PLAYBOOK.md` | 앱을 고르는 방법과 루프를 돌리며 배운 것 |

## 새 프로젝트에 설치

```sh
git clone https://github.com/bisan74-lab/workspace.git
mkdir my-project && cd my-project && git init -b main
../workspace/FindBestApp/kit/install.sh . myapp      # 둘째 인자는 에이전트 이름 접두어(기본값 loop)
```

`.claude/agents/myapp-planner.md` 등 5개와 `CLAUDE.md`, `docs/backlog.md`, `docs/facts.md`가 생긴다. 이미 있는 파일은 덮어쓰지 않는다.

그다음 할 일:

1. `CLAUDE.md`의 `<...>` 자리를 채운다. 제품 정의, 성공 기준, 기술 구성, 검사 명령, 지켜야 할 것.
2. `docs/backlog.md`의 0단계에 "틀리면 계획이 바뀌는 가정"을 확인하는 항목부터 적는다.
3. Claude Code를 그 폴더에서 열고 아래 문구로 루프를 시작한다.

## 루프 시작

Claude Code에 이렇게 입력한다.

```
/loop CLAUDE.md "자율주행 루틴"에 따라 docs/backlog.md 의 다음 항목으로 한 사이클(기획 → 분석 → 개발 → 검증 → 재수정)을 진행하고, 통과하면 로컬 커밋 후 backlog를 갱신한다. 사람 확인이 필요한 일은 하지 않는다. 남은 항목이 전부 확인 대기나 막힘이면 루프를 멈추고 보고한다.
```

- 방금 만든 에이전트는 그 세션에 바로 잡히지 않을 수 있다. 그때는 메인 세션이 범용 에이전트에게 역할 정의 파일을 읽게 해서 돌린다(`CLAUDE.md`에 적혀 있다). 세션을 새로 열면 이름으로 부를 수 있다.
- 루프는 세션이 열려 있는 동안만 돈다.
- 무엇을 만들지부터 정해야 하면 `PLAYBOOK.md`의 "무엇을 만들지 고르기"를 먼저 따른다.

## 이 묶음이 하지 않는 것

- 배포, 외부 서비스 가입, 결제, 원격 push는 루프가 스스로 하지 않는다. `확인 대기`로 남기고 사람에게 묻는다.
- 에이전트 정의는 한국어다. 다른 언어로 쓰려면 정의와 틀을 옮겨 적는다.
