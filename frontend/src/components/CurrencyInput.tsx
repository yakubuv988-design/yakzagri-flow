"use client";

import { forwardRef, type InputHTMLAttributes } from "react";

interface CurrencyInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "onChange"> {
  value: string;
  onChange: (value: string) => void;
  currency?: string;
  label?: string;
}

/**
 * Currency input with a currency badge that mirrors correctly under RTL.
 * Uses logical utilities (ps-*, pe-*, start-*, end-*) so the badge and
 * padding flip when <html dir="rtl"> is active.
 */
export const CurrencyInput = forwardRef<HTMLInputElement, CurrencyInputProps>(
  function CurrencyInput(
    { value, onChange, currency = "USD", label, className = "", id, ...rest },
    ref,
  ) {
    const inputId = id ?? "currency-input";

    return (
      <div className="w-full">
        {label ? (
          <label
            htmlFor={inputId}
            className="mb-1 block text-sm font-medium text-slate-700 dark:text-slate-200"
          >
            {label}
          </label>
        ) : null}
        <div className="relative">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 start-0 flex items-center ps-3 text-sm font-medium text-slate-500 dark:text-slate-400"
          >
            {currency}
          </span>
          <input
            ref={ref}
            id={inputId}
            type="text"
            inputMode="decimal"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className={`w-full rounded-md border border-slate-300 bg-white py-2 ps-16 pe-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 ${className}`}
            {...rest}
          />
        </div>
      </div>
    );
  },
);

export default CurrencyInput;
