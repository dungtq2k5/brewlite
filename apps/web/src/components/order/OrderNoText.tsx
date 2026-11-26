/** Stands in for the order number in a translated sentence, so the sentence can be split there. */
export const ORDER_NO_MARK = '\u0000';

/**
 * A sentence with an order number in it (`t(key, { no: ORDER_NO_MARK })`), the number in a box four
 * digits wide: the app's font has no tabular figures, so without it the sentence — and a toast that
 * hugs it — changes width with the digits (and a screenshot mask over it moves).
 */
export function OrderNoText({ text, no }: Readonly<{ text: string; no: string }>) {
  const [before, after = ''] = text.split(ORDER_NO_MARK);
  return (
    <>
      {before}
      <span className="inline-block w-[4ch] text-center">{no}</span>
      {after}
    </>
  );
}
