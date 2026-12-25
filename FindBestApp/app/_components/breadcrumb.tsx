import Link from "next/link";
import { type Crumb, indexedUrl } from "@/lib/exams";
import { absoluteUrl } from "@/lib/site";

/**
 * 위치 표시(`사이트 이름 › 종목 › 회차 › 교시 › 번호`)와 그것을 검색 엔진에 알리는 `BreadcrumbList`.
 * 둘을 같은 `trail`로 그려 이름·순서·주소가 어긋나지 않는다. 마지막 칸은 지금 보는 쪽이라 링크가 아니다.
 * 구조화 데이터는 검색에 내는 쪽에만 넣는다.
 */
export function Breadcrumb({ trail }: { trail: readonly Crumb[] }) {
  const last = trail[trail.length - 1];
  return (
    <nav aria-label="위치">
      <ol className="flex flex-wrap items-center text-sm text-neutral-700 dark:text-neutral-300">
        {trail.map(({ name, path }) => (
          <li key={path} className="flex items-center">
            {path === last.path ? (
              <span aria-current="page" className="inline-flex min-h-12 items-center">
                {name}
              </span>
            ) : (
              <>
                <Link
                  href={path}
                  prefetch={false}
                  className="inline-flex min-h-12 min-w-12 items-center underline underline-offset-4"
                >
                  {name}
                </Link>
                <span aria-hidden="true" className="px-2">
                  ›
                </span>
              </>
            )}
          </li>
        ))}
      </ol>
      {indexedUrl(last.path) === null ? null : <BreadcrumbData trail={trail} />}
    </nav>
  );
}

/** 글을 HTML로 넣는 곳은 여기뿐이다. `<`를 바꿔 두어 이름에 `</script>`가 들어도 태그가 닫히지 않는다. */
function BreadcrumbData({ trail }: { trail: readonly Crumb[] }) {
  const data = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trail.map(({ name, path }, i) => ({
      "@type": "ListItem",
      position: i + 1,
      item: { "@id": absoluteUrl(path), name },
    })),
  };
  const json = JSON.stringify(data).replaceAll("<", "\\u003c");
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}
