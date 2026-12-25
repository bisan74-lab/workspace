import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/site";

// `/robots.txt`. 아무것도 막지 않는다. 여기서 막으면 검색 엔진이 쪽을 읽지 못해 `noindex`도 보지 못한다.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: absoluteUrl("/sitemap.xml") ?? undefined,
  };
}
