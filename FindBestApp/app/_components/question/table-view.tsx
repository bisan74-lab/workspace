import type { TableBody } from "@/lib/content";
import { type QuestionPlace, RichText } from "./rich-text";
import { ScrollArea } from "./scroll-area";

/** 칸마다 왼쪽에서 몇 번째 열에서 시작하는지. 위에서 내려온 합친 칸(`rowSpan`)이 차지한 열은 건너뛴다. */
function columnStarts(rows: TableBody["rows"]): number[][] {
  const taken = new Set<string>();
  return rows.map((row, y) => {
    let x = 0;
    return row.map((cell) => {
      while (taken.has(`${y},${x}`)) x += 1;
      const start = x;
      const width = cell.colSpan ?? 1;
      for (let dy = 0; dy < (cell.rowSpan ?? 1); dy += 1) {
        for (let dx = 0; dx < width; dx += 1) taken.add(`${y + dy},${start + dx}`);
      }
      x = start + width;
      return start;
    });
  });
}

const PLAIN_CELL = "px-2 py-1.5 text-center";
const CELL = `border border-neutral-500 ${PLAIN_CELL}`;

/**
 * 글상자 안팎의 표. 넓으면 표만 가로로 밀린다.
 * 원문에 선이 없는 표(`border: false`)는 칸의 선도 머리 칸의 바탕색도 그리지 않는다. 표와 머리 칸의 짜임은 같다.
 */
export function TableView({ table, place }: { table: TableBody & { border?: false }; place: QuestionPlace }) {
  const starts = columnStarts(table.rows);
  const plain = table.border === false;
  const cellClass = plain ? PLAIN_CELL : CELL;
  const headClass = plain ? `${PLAIN_CELL} font-semibold` : `${CELL} bg-neutral-100 font-semibold dark:bg-neutral-900`;
  return (
    <ScrollArea label={`${place.number}번 표`}>
      <table className="w-full border-collapse leading-normal">
        {/* 머리 행을 <thead>로 가르지 않는다. 합친 칸이 그 경계를 넘으면 브라우저가 경계에서 자른다. */}
        <tbody>
          {table.rows.map((row, y) => (
            <tr key={y}>
              {row.map((cell, index) => {
                const content = <RichText text={cell.text} place={place} scrollMath={false} />;
                const spans = { colSpan: cell.colSpan, rowSpan: cell.rowSpan };
                const inHeaderRow = y < table.headerRows;
                // 이름표 열을 넘어 값의 열까지 걸친 칸(표 너비 전체에 걸친 칸 등)은 그 행의 이름표가 아니다.
                if (!inHeaderRow && starts[y][index] + (cell.colSpan ?? 1) > table.headerCols) {
                  return (
                    <td key={index} {...spans} className={cellClass}>
                      {content}
                    </td>
                  );
                }
                return (
                  <th
                    key={index}
                    {...spans}
                    scope={inHeaderRow ? "col" : "row"}
                    className={headClass}
                  >
                    {content}
                  </th>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollArea>
  );
}
