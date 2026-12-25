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

const CELL = "border border-neutral-500 px-2 py-1.5 text-center";

/** 글상자 안팎의 표. 넓으면 표만 가로로 밀린다. */
export function TableView({ table, place }: { table: TableBody; place: QuestionPlace }) {
  const starts = columnStarts(table.rows);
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
                if (!inHeaderRow && starts[y][index] >= table.headerCols) {
                  return (
                    <td key={index} {...spans} className={CELL}>
                      {content}
                    </td>
                  );
                }
                return (
                  <th
                    key={index}
                    {...spans}
                    scope={inHeaderRow ? "col" : "row"}
                    className={`${CELL} bg-neutral-100 font-semibold dark:bg-neutral-900`}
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
