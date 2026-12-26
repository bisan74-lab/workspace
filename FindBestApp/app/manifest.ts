import type { MetadataRoute } from "next";
import { SITE_DESCRIPTION, SITE_NAME, SITE_SHORT_NAME } from "@/lib/site";

// `/manifest.webmanifest`. 홈 화면에 더할 때 브라우저가 읽는다.
// 그림은 주소가 바뀌지 않게 `public/`에 둔다. 다시 만드는 법은 README의 "아이콘"에 있다.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    lang: "ko",
    name: SITE_NAME,
    short_name: SITE_SHORT_NAME,
    description: SITE_DESCRIPTION,
    // 앱을 여는 동안의 바탕. 쪽의 밝은 바탕과 같다(app/layout.tsx).
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
