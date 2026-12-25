"use client";

import { createContext, useActionState, useContext, useEffect, useId, useRef, useState, useTransition } from "react";
import type { FormAction, FormState } from "@/lib/form";

const Context = createContext<{ state: FormState; pending: boolean }>({ state: {}, pending: false });

/** A form that keeps what was typed when the server finds a mistake, and moves to the first one. */
export function ActionForm({
  action,
  children,
  className,
  confirm: question,
}: {
  action: FormAction;
  children: React.ReactNode;
  className?: string;
  confirm?: string;
}) {
  const [state, dispatch, waiting] = useActionState(action, {});
  const [starting, start] = useTransition();
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!state.fields && !state.error) return;
    const target =
      form.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ??
      form.current?.querySelector<HTMLElement>("[data-form-error]");
    target?.focus();
  }, [state]);

  return (
    <Context value={{ state, pending: waiting || starting }}>
      <form
        ref={form}
        className={className}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (question && !window.confirm(question)) return;
          const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
          start(() => dispatch(data));
        }}
      >
        {children}
      </form>
    </Context>
  );
}

export function FormMessage() {
  const { state } = useContext(Context);
  return (
    <div aria-live="polite">
      {state.error ? (
        <p className="notice font-semibold" tabIndex={-1} data-form-error>
          {state.error}
        </p>
      ) : state.ok ? (
        <p className="notice">{state.ok}</p>
      ) : null}
    </div>
  );
}

export function Submit({
  children,
  busy = "Saving…",
  className = "btn",
  disabled,
  ...rest
}: { busy?: string } & React.ComponentProps<"button">) {
  const { pending } = useContext(Context);
  return (
    <button type="submit" className={className} disabled={pending || disabled} {...rest}>
      {pending ? busy : children}
    </button>
  );
}

type FieldProps = {
  name: string;
  label: string;
  hint?: React.ReactNode;
  unit?: string;
  inputClassName?: string;
} & Omit<React.ComponentProps<"input">, "name" | "id">;

function Shell({ id, label, hint, error, children }: { id: string; label: string; hint?: React.ReactNode; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      {hint ? (
        <p id={`${id}-hint`} className="text-[0.9375rem] text-soft">
          {hint}
        </p>
      ) : null}
      <div className="mt-1.5">{children}</div>
      {error ? (
        <p id={`${id}-error`} className="mt-1.5 font-semibold">
          {error}
        </p>
      ) : null}
    </div>
  );
}

const describedBy = (id: string, hint: unknown, error: unknown) =>
  [hint ? `${id}-hint` : "", error ? `${id}-error` : ""].filter(Boolean).join(" ") || undefined;

export function Field({ name, label, hint, unit, inputClassName = "", ...rest }: FieldProps) {
  const id = useId();
  const error = useContext(Context).state.fields?.[name];
  return (
    <Shell id={id} label={label} hint={hint} error={error}>
      <span className="flex items-center gap-2">
        <input
          id={id}
          name={name}
          className={`input ${inputClassName}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, hint, error)}
          {...rest}
        />
        {unit ? <span className="text-soft">{unit}</span> : null}
      </span>
    </Shell>
  );
}

export function TextArea({
  name,
  label,
  hint,
  className = "input",
  ...rest
}: { name: string; label: string; hint?: React.ReactNode } & Omit<React.ComponentProps<"textarea">, "name" | "id">) {
  const id = useId();
  const { state } = useContext(Context);
  // A message about the text goes away as soon as the text is different.
  const [checked, setChecked] = useState({ state, value: rest.value });
  if (checked.state !== state) setChecked({ state, value: rest.value });
  const error = checked.value === rest.value ? state.fields?.[name] : undefined;
  return (
    <Shell id={id} label={label} hint={hint} error={error}>
      <textarea
        id={id}
        name={name}
        className={className}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        {...rest}
      />
    </Shell>
  );
}

export function Tick({
  name,
  children,
  hint,
  type = "checkbox",
  ...rest
}: { name: string; children: React.ReactNode; hint?: React.ReactNode } & Omit<React.ComponentProps<"input">, "name" | "id">) {
  const id = useId();
  const error = useContext(Context).state.fields?.[name];
  return (
    <div>
      <label htmlFor={id} className="flex min-h-11 items-start gap-3 py-1.5">
        <input
          id={id}
          name={name}
          type={type}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, hint, type === "radio" ? null : error)}
          {...rest}
        />
        <span>
          {children}
          {hint ? (
            <span id={`${id}-hint`} className="block text-[0.9375rem] text-soft">
              {hint}
            </span>
          ) : null}
        </span>
      </label>
      {error && type !== "radio" ? (
        <p id={`${id}-error`} className="mb-2 font-semibold">
          {error}
        </p>
      ) : null}
    </div>
  );
}
