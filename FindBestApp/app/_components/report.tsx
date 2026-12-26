import { type PublicRound, type RoundSession, roundTitle, sessionPath, sessionSegment, sessionTitle } from "@/lib/exams";
import { absoluteUrl, reportEmail } from "@/lib/site";
import { NUMBER_PLACE, type Report } from "./report-section";

// 오류 신고(W-6)의 글과 `mailto:` 주소. 이용자의 메일 앱을 열 뿐이고, 서버로 보내지 않고 저장하지 않는다.
// 메일에 채우는 것은 문항의 이름, 식별자, 문항 쪽의 주소뿐이다. 고른 답, 점수, 정답, 기기 정보, 이용권을 넣지 않는다.
// 글에서 답장, 처리 기한, 메일을 지우는 때를 약속하지 않는다.

/** 그 교시의 신고 링크와 글. 받는 주소(`REPORT_EMAIL`)가 없는 빌드에서는 null이고, 그때 화면에는 아무것도 없다. */
export function reportOf(round: PublicRound, session: RoundSession): Report | null {
  const to = reportEmail();
  if (to === null) return null;
  const path = sessionPath(round, session);
  const name = `${roundTitle(round)} ${round.examName} ${sessionTitle(session)} ${NUMBER_PLACE}번`;
  const id = `${round.examId}-${round.year}-${sessionSegment(session)}-${NUMBER_PLACE}`;
  // 줄바꿈을 버리는 메일 앱에서도 읽히게 줄마다 이름표를 붙인다. 끝의 빈 줄은 쓸 자리다.
  const body = `문항: ${name}\r\n식별자: ${id}\r\n주소: ${absoluteUrl(path) ?? path}/${NUMBER_PLACE}\r\n\r\n`;
  return {
    // `URLSearchParams`는 빈칸을 `+`로 적으므로 쓰지 않는다(RFC 6068은 `%20`이다).
    href: `mailto:${to}?subject=${encodeURIComponent(`오류 신고: ${name}`)}&body=${encodeURIComponent(body)}`,
    label: "이 문항의 오류를 메일로 알리기",
    notes: (
      <div className="flex flex-col gap-1 text-sm leading-relaxed">
        <p>틀린 글자, 틀린 정답, 바뀐 법을 메일로 받습니다.</p>
        {/* 메일 앱이 없으면 링크를 눌러도 아무것도 보이지 않을 수 있다. 길게 눌러 복사할 수 있게 주소를 글로 둔다. */}
        <p>메일 앱이 열리지 않으면 아래 주소로 보내 주세요. 문항의 출처에 적힌 문항 이름도 함께 적어 주세요.</p>
        <p data-report-to="" className="font-semibold wrap-anywhere">
          {to}
        </p>
        <p>{`${round.publisher}에 하는 정답 이의신청이 아닙니다.`}</p>
        <p>메일을 보내면 보낸 사람의 메일 주소가 이 사이트의 운영자에게 전해집니다.</p>
      </div>
    ),
  };
}
