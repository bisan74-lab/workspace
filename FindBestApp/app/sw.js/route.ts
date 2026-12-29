import { workerSource } from "@/lib/offline";
import { OFFLINE_ENABLED } from "@/lib/site";

// `/sw.js`(W-7b-1). 빌드할 때 굳힌다. 켠 빌드에서는 안내를 내는 워커, 끈 빌드에서는 앞의 워커를 치우는 빈 워커다.
// 한 번 공개한 뒤에는 이 파일을 지우지 않는다. 주소가 404가 되면 브라우저는 앞의 워커를 그대로 둔다.
export const dynamic = "force-static";

export function GET() {
  return new Response(workerSource(OFFLINE_ENABLED), {
    headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-cache" },
  });
}
