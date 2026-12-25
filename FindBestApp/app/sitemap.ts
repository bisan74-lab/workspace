import type { MetadataRoute } from "next";
import { indexedPaths } from "@/lib/exams";
import { absoluteUrl } from "@/lib/site";

// `/sitemap.xml`. 검색에 내는 쪽만 든다. `SITE_URL`이 없으면 주소가 0개다.
// 고친 날(`lastModified`)은 적지 않는다. 빌드한 때를 적으면 거짓 값이 된다.
export default function sitemap(): MetadataRoute.Sitemap {
  return indexedPaths().flatMap((path) => {
    const url = absoluteUrl(path);
    return url === null ? [] : [{ url }];
  });
}
