/** The stock list's skeleton (frame 86:6222). */
export default function StockLoading() {
  return (
    <div aria-hidden className="flex animate-pulse flex-col gap-3">
      <div className="bg-base-100 h-14 w-70 rounded-[14px]" />
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="bg-base-100 h-20 rounded-[14px]" />
      ))}
    </div>
  );
}
