# 교시 파일 형식

문항 데이터의 정식 형식이다. 사이클 4(2026-12-24)에 기획이 정했고, C-2a에서 타입과 검증기로 만들었다. **형식의 원본은 `lib/content/types.ts`의 타입과 `lib/content/validate.ts`의 검증기다.** 이 글과 코드가 다르면 코드가 맞다. 이 글은 옮기는 사람과 다음 항목의 기획이 읽으라고 둔다.

- 검사 명령: `npm run content:check -- <파일…>` (인자 없이 돌리면 `content/exams/` 아래의 모든 `.json`)
- 정식 형식 표본: `tests/fixtures/content/gongin-2026-1-1.sample.json`
- 구조 예: `tests/fixtures/content/*.structures.json`
- 표기 규칙(띄어쓰기, 같은 모양 글자의 대표 코드)의 근거: `docs/backlog.md` "결정"의 사이클 4 줄들

## 형식

교시 하나가 파일 하나다. 실제 콘텐츠 자리는 `content/exams/<종목>/<연도>/<차수>-<교시>.json`(예: `content/exams/gongin/2026/1-1.json`)이고, 이 항목은 그 자리에 파일을 만들지 않는다(C-4b가 만든다). 아래는 표본의 머리와 40번을 줄여 적은 것이다.


```json
{
  "kind": "session",
  "schemaVersion": 1,
  "exam": { "id": "gongin", "name": "공인중개사", "year": 2026, "round": 37, "publisher": "한국산업인력공단" },
  "session": { "stage": 1, "period": 1, "form": null },
  "source": {
    "artlSeq": 5281124,
    "download": "2026년 제37회 공인중개사 시험문제지.zip",
    "sha256": "0d7239f615045e20481cb97af2671d1285cf9e99b5cbf7793fca17b8805da841",
    "pdf": "2026년 제37회 공인중개사 1차 1교시 문제지.pdf",
    "pageCount": 12
  },
  "method": "image",
  "complete": false,
  "note": "V-4 표본 (가)를 정식 형식으로 바꾼 것. 검증기 시험용이고 콘텐츠가 아니다.",
  "subjects": [
    { "name": "부동산학개론", "from": 1, "to": 40 },
    { "name": "민법 및 민사특별법 중 부동산 중개에 관련되는 규정", "from": 41, "to": 80 }
  ],
  "questions": [
    {
      "number": 40,
      "page": 6,
      "verification": "none",
      "stem": "다음 자료를 활용하여 … 시산가액은?(단, 주어진 조건에 한함)",
      "blocks": [
        {
          "type": "box",
          "items": [
            { "type": "text", "level": 0, "text": "○ 거래사례" },
            {
              "type": "table", "level": 1, "headerRows": 1, "headerCols": 0,
              "rows": [
                [{ "text": "기호" }, { "text": "소재지" }, { "text": "용도지역" }, { "text": "면적(m<sup>2</sup>)" }, { "text": "거래금액(원)" }],
                [{ "text": "1" }, { "text": "C동 320번지" }, { "text": "준주거지역" }, { "text": "180" }, { "text": "500,000,000" }]
              ]
            },
            { "type": "text", "level": 1, "text": "- 기호 1: 상업용(이용상황), …" }
          ]
        }
      ],
      "choices": ["756,000,000원", "763,200,000원", "793,800,000원", "801,360,000원", "816,480,000원"]
    }
  ]
}
```

- 모든 객체는 위에 적힌 키만 가진다. 모르는 키는 오류다. 생략할 수 있는 키는 `note`와 칸의 `colSpan`·`rowSpan`뿐이다.
- `kind`는 `"session"`, `schemaVersion`은 `1`. `exam.id`는 영문 소문자로 시작하는 소문자·숫자·붙임표. `year`·`round`는 1 이상 정수.
- `session.stage`(차수)·`period`(교시)는 1 이상 정수. `form`(형별)은 `"A"`, `"B"`, `null`(문제지에 형별 표시가 없음) 가운데 하나.
- `source`: 큐넷 게시글 번호, 받은 파일 이름, 그 파일의 SHA-256(소문자 16진수 64자), 문제지 PDF 이름(받은 파일이 zip이면 그 안의 이름), PDF 쪽수.
- `method`(옮긴 경로)는 `"image"`(그림을 보고 옮김) 또는 `"text"`(PDF 글자에서 추출).
- `subjects`는 1개 이상. 첫 과목의 `from`은 1, 다음 과목의 `from`은 앞 과목의 `to` + 1, `from` ≤ `to`. 문항 번호는 교시 안에서 이어진다. `name`은 문제지의 과목 제목에서 `제1과목 : `을 뗀 것.
- `questions`는 `number` 오름차순이고 중복이 없으며 1 ~ 마지막 과목의 `to` 안이다. `complete`가 `true`이면 그 범위의 모든 번호가 있어야 하고, `false`이면 빠진 번호가 있어도 된다(표본, 쪽 묶음 단위로 채워 가는 C-4b).
- 문항: `page`는 1 ~ `source.pageCount`. `verification`(대조 상태)은 `"none"`(옮기기만 함) 또는 `"independent"`(다른 담당이 원본과 독립 대조해 불일치를 모두 고침). `stem`은 비어 있지 않은 글이고 문항 번호(`40.`)를 넣지 않는다. `choices`는 정확히 5개의 비어 있지 않은 글이고 보기 표식(①~⑤)을 넣지 않는다.
- `blocks`는 지문과 보기 사이에 있는 것을 원문 순서대로 적은 배열이다. 없으면 `[]`. 종류는 `box`(테두리 글상자)와 `table`(글상자 밖의 표: `type`, `headerRows`, `headerCols`, `rows`)이다.
- `box.items`는 1개 이상. 항목은 글(`type: "text"`, `level`, `text`)이거나 표(`type: "table"`, `level`, `headerRows`, `headerCols`, `rows`)다. `level`은 들여쓰기 위계로 0이 맨 바깥이다. 첫 항목은 0이고, 어느 항목도 바로 앞 항목의 `level` + 1을 넘지 못한다. 한 항목은 자기보다 `level`이 작은 가장 가까운 앞 항목에 딸린다(표가 어느 항목에 딸렸는지도 이것으로 정해진다). 머리 기호(`○`, `-`, `ㄱ.`)는 떼지 않고 `text` 머리에 그대로 둔다.
- 표: `rows`는 1행 이상, 행마다 1칸 이상. 칸은 `{ "text": 글, "colSpan"?: 2 이상 정수, "rowSpan"?: 2 이상 정수 }`이고 `text`는 빈 문자열이어도 된다. 병합을 펼쳤을 때 모든 행의 너비가 같아야 한다. `headerRows`는 0 ~ 행 수, `headerCols`는 0 ~ 열 수(위에서 몇 행, 왼쪽에서 몇 열이 이름표인지).
- **글 문법**: 글은 문자열이다. 그 안에서 뜻을 가지는 것은 넷뿐이다. `<u>…</u>`(밑줄), `<sup>…</sup>`(위첨자), `<sub>…</sub>`(아래첨자), `$…$`(LaTeX 수식). 태그 안은 비어 있지 않은 맨글이다(태그 안에 다른 태그나 `$`를 넣지 못한다). `$…$` 안은 비어 있지 않고 `$`가 없으며 `{`와 `}`의 짝이 맞는다(`\{`·`\}`는 세지 않는다). 짝이 없는 `$`는 오류다. `<이름>`·`</이름>`·`<이름/>` 꼴(이름이 영문자로 시작)인데 위 세 태그가 아니면 오류다. 그 밖의 `<`, `>`, `&`는 글자 그대로다(HTML 엔티티를 쓰지 않는다).
- 문항 식별자: `questionId`는 `<exam.id>-<year>-<stage>-<period>-<number>`를 돌려준다(예: `gongin-2026-1-1-40`). W-4의 주소는 이 다섯 값으로 만든다.
