"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent, type ReactNode } from "react";

import { Select, type SelectOption } from "@/components/ui/Select";
import type { RangeShape, RangeSide } from "@/lib/range-test";

/** The result comes back fast; holding the loading state this long shows the test ran. */
const MIN_LOADING_MS = 450;

type Props = {
  markets: { address: string; symbol: string }[];
  address: string;
  side: RangeSide;
  shape: RangeShape;
  fromPct: number;
  toPct: number;
  pieces: number;
  maxPct: number;
  maxPieces: number;
  /** Extra link parameters to keep (Tidewell's quote). */
  keep: Record<string, string>;
  /** The server-rendered result; dimmed while a new test loads. */
  children: ReactNode;
};

const SIDES: SelectOption<RangeSide>[] = [
  { value: "buy", label: "Buy as it falls" },
  { value: "sell", label: "Sell as it rises" },
];

const SHAPES: SelectOption<RangeShape>[] = [
  { value: "even", label: "Even", hint: "Same amount at every level" },
  { value: "fast", label: "Fast in / out", hint: "Most near the price" },
  { value: "far", label: "Dip / top", hint: "Most at the far edge" },
];

/**
 * The /range form and its result. Changing the range navigates to the new link (/range?token=…), so every
 * result stays a shareable URL; the button shows "Testing…" and the result dims until the new one is in.
 */
export function RangeTester({ markets, address, side: initialSide, shape: initialShape, fromPct, toPct, pieces, maxPct, maxPieces, keep, children }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [token, setToken] = useState(address);
  const [side, setSide] = useState<RangeSide>(initialSide);
  const [shape, setShape] = useState<RangeShape>(initialShape);
  const tokenOptions: SelectOption<string>[] = [{ value: "", label: "Pick a token", disabled: true }, ...markets.map((market) => ({ value: market.address, label: market.symbol }))];

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const params = new URLSearchParams({ ...keep, token, side, shape, from: String(form.get("from") ?? ""), to: String(form.get("to") ?? ""), pieces: String(form.get("pieces") ?? "") });
    for (const [key, value] of [...params]) if (!value) params.delete(key);
    startTransition(async () => {
      await new Promise((resolve) => setTimeout(resolve, MIN_LOADING_MS));
      router.push(`/range?${params}`, { scroll: false });
    });
  };

  return (
    <>
      <form className="rules-summary" onSubmit={submit} aria-label="Range to test">
        <div className="range-form">
          <div className="stack range-form__field">
            <span className="label">Token</span>
            <Select value={token} options={tokenOptions} onChange={setToken} label="Token" variant="block" />
          </div>
          <div className="stack range-form__field">
            <span className="label">Side</span>
            <Select value={side} options={SIDES} onChange={setSide} label="Side" variant="block" />
          </div>
          <div className="stack range-form__field">
            <span className="label">Shape</span>
            <Select value={shape} options={SHAPES} onChange={setShape} label="Shape" variant="block" />
          </div>
          <label className="stack range-form__field">
            <span className="label">From %</span>
            <input className="input" name="from" type="number" min={0} max={maxPct} step="0.1" defaultValue={fromPct} />
          </label>
          <label className="stack range-form__field">
            <span className="label">To %</span>
            <input className="input" name="to" type="number" min={0.1} max={maxPct} step="0.1" defaultValue={toPct} />
          </label>
          <label className="stack range-form__field">
            <span className="label">Pieces</span>
            <input className="input" name="pieces" type="number" min={1} max={maxPieces} step="1" defaultValue={pieces} />
          </label>
          <button className="button button--primary range-form__submit" type="submit" disabled={pending || !token} aria-busy={pending}>
            {pending && <span className="range-form__spinner" aria-hidden="true" />}
            {pending ? "Testing…" : "Test"}
          </button>
        </div>
      </form>
      <div className="stack range-result" data-pending={pending || undefined} aria-busy={pending}>
        {children}
      </div>
    </>
  );
}
