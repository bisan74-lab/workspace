/** 문항 번호 단추들. 누르면 그 문항으로 간다. */
export function NumberButtons({ numbers, onPick }: { numbers: readonly number[]; onPick: (number: number) => void }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(3.25rem,1fr))] gap-1.5">
      {numbers.map((number) => (
        <button
          key={number}
          type="button"
          onClick={() => onPick(number)}
          className="min-h-12 rounded-lg border border-neutral-400 text-sm tabular-nums active:bg-neutral-100 dark:border-neutral-600 dark:active:bg-neutral-800"
        >
          {`${number}번`}
        </button>
      ))}
    </div>
  );
}
