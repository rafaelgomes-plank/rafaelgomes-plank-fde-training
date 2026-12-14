"use client";

import { getByPath } from "@json-render/core";
import {
  type ComponentFn,
  type Components,
  useStateStore,
} from "@json-render/react";
import { ArrowRightIcon } from "lucide-react";
import Link from "next/link";
import {
  createContext,
  type RefObject,
  type SubmitEvent,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

import { Notice } from "@/components/notice";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { catalog } from "@/lib/catalog";
import {
  fileRequest,
  type FiledRequest,
  type FormAnswer,
  type FormErrors,
} from "@/lib/generated-request";
import { REQUEST_TEAM_LABELS, type WorkRequest } from "@/lib/request-model";
import { cn } from "@/lib/utils";

export type Render<K extends keyof Components<typeof catalog>> = ComponentFn<
  typeof catalog,
  K
>;

export type FileForm = () => Promise<void>;

type Submission = {
  // Set only while a form the user submitted runs its actions.
  pendingRef: RefObject<FileForm | null>;
  // One form at a time, so two can't mix up their answers.
  submitting: boolean;
  setSubmitting(submitting: boolean): void;
  reset(paths: string[]): void;
};

export const SubmissionContext = createContext<Submission | null>(null);
export const InCardContext = createContext(false);

type FormState = {
  id: string;
  errors: FormErrors["fields"];
  pending: boolean;
};

const FormContext = createContext<FormState>({
  id: "page",
  errors: {},
  pending: false,
});

const NO_ERRORS: FormErrors = { form: [], fields: {} };

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

function lowerFirst(text: string): string {
  // Keeps acronyms, such as "VAT number".
  if (/^\p{Lu}{2}/u.test(text)) return text;
  return text.charAt(0).toLowerCase() + text.slice(1);
}

function controlError(control: Control, label: string): string | undefined {
  if (control.validity.badInput || control.validity.typeMismatch) {
    return `Enter a valid ${lowerFirst(label)}.`;
  }
  if (!control.required || control.value.trim()) return undefined;
  if (label.endsWith("?")) return "Answer this question.";
  const verb = control instanceof HTMLSelectElement ? "Choose" : "Enter";
  return `${verb} the ${lowerFirst(label)}.`;
}

function readAnswers(controls: Control[]): FormAnswer[] {
  return controls.map((control) => {
    const label = control.dataset.label ?? control.name;
    const checkbox =
      control instanceof HTMLInputElement && control.type === "checkbox";
    return {
      name: control.name,
      label,
      value: checkbox ? control.checked : control.value,
      error: controlError(control, label),
    };
  });
}

function RequestCreated({ request }: { request: WorkRequest | null }) {
  return (
    <div role="status" className="flex flex-col gap-1 rounded-lg border p-4">
      <p className="font-semibold text-success">Request created</p>
      {request && (
        <p className="text-sm break-words text-muted-foreground">
          {request.title} was sent to {REQUEST_TEAM_LABELS[request.team]}.
        </p>
      )}
      <Link
        href={request ? `/requests/${request.id}` : "/requests"}
        className="flex w-fit items-center gap-1.5 text-sm font-medium underline underline-offset-4"
      >
        {request ? "View request" : "View requests"}
        <ArrowRightIcon aria-hidden="true" className="size-4" />
      </Link>
    </div>
  );
}

export const GeneratedForm: Render<"Form"> = function GeneratedForm({
  props,
  children,
  on,
  loading = false,
}) {
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const submission = useContext(SubmissionContext);
  const inCard = useContext(InCardContext);
  const [errors, setErrors] = useState(NO_ERRORS);
  const [created, setCreated] = useState<Extract<
    FiledRequest,
    { ok: true }
  > | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    form.current
      ?.querySelector<HTMLElement>("[data-label][aria-invalid=true]")
      ?.focus();
  }, [errors]);

  async function file(controls: Control[]) {
    const result = await fileRequest(readAnswers(controls));
    if (!result.ok) {
      setCreated(null);
      setErrors(result.errors);
      // Stops the actions the page bound after this one.
      throw new Error("The request wasn't filed.");
    }
    setErrors(NO_ERRORS);
    setCreated(result);
    submission?.reset(controls.flatMap(({ dataset }) => dataset.path ?? []));
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!submission || submission.submitting || loading) return;
    const controls = [
      ...event.currentTarget.querySelectorAll<Control>("[data-label]"),
    ];
    const { pendingRef, setSubmitting } = submission;
    const { bound, emit } = on("submit");
    setPending(true);
    setSubmitting(true);
    pendingRef.current = () => file(controls);
    try {
      // json-render types emit as void, but it resolves when the actions end.
      if (bound) await (emit() as unknown as Promise<void>);
      if (!bound) await file(controls);
    } catch {
      // The form already shows why, or the user cancelled a confirmation.
    } finally {
      pendingRef.current = null;
      setPending(false);
      setSubmitting(false);
    }
  }

  return (
    <FormContext.Provider value={{ id, errors: errors.fields, pending }}>
      <form
        ref={form}
        noValidate
        onSubmit={submit}
        className={cn(!inCard && "rounded-xl border bg-card p-5")}
      >
        <fieldset disabled={loading} className="flex min-w-0 flex-col gap-5">
          {(props.title || props.description) && (
            <div className="flex flex-col gap-1">
              {props.title && <h3 className="font-semibold">{props.title}</h3>}
              {props.description && (
                <p className="text-sm text-muted-foreground">
                  {props.description}
                </p>
              )}
            </div>
          )}
          {created && <RequestCreated request={created.request} />}
          {errors.form.length > 0 && (
            <Notice variant="destructive" title="The request wasn't created">
              {errors.form.join(" ")}
            </Notice>
          )}
          <FieldGroup>{children}</FieldGroup>
          <p className="text-[0.8125rem] text-muted-foreground">
            Fields marked with an asterisk (*) are required.
          </p>
        </fieldset>
      </form>
    </FormContext.Provider>
  );
};

// Keeps a field's value in the page's state, at a path of its own when the
// page didn't bind one.
function useField(name: string, fallback: unknown, boundPath?: string) {
  const { id, errors } = useContext(FormContext);
  const { state, set } = useStateStore();
  const path = boundPath ?? `/unbound/${id}/${encodeURIComponent(name)}`;
  const messages = errors[name] ?? [];
  const fieldId = `${id}-${name}`;
  const invalid = messages.length > 0 || undefined;

  return {
    value: getByPath(state, path) ?? (boundPath ? undefined : fallback),
    set: (value: unknown) => set(path, value),
    messages,
    control: {
      id: fieldId,
      name,
      "data-path": path,
      "aria-invalid": invalid,
      "aria-describedby": invalid && `${fieldId}-error`,
    },
  };
}

type FieldState = ReturnType<typeof useField>;

function FieldShell({
  field,
  label,
  required,
  children,
}: {
  field: FieldState;
  label: string;
  required: boolean;
  children: React.ReactNode;
}) {
  return (
    <Field data-invalid={field.control["aria-invalid"]}>
      <FieldLabel htmlFor={field.control.id} className="font-semibold">
        {label} {required && <span aria-hidden="true">*</span>}
      </FieldLabel>
      {children}
      <FieldError
        id={`${field.control.id}-error`}
        errors={field.messages.map((message) => ({ message }))}
      />
    </Field>
  );
}

function toText(value: unknown): string {
  return value === undefined || value === null ? "" : String(value);
}

export const GeneratedInput: Render<"Input"> = function GeneratedInput({
  props,
  bindings,
}) {
  const field = useField(props.name, props.value, bindings?.value);
  return (
    <FieldShell field={field} label={props.label} required={props.required}>
      <Input
        {...field.control}
        data-label={props.label}
        type={props.type}
        step={props.type === "number" ? "any" : undefined}
        required={props.required}
        placeholder={props.placeholder ?? undefined}
        value={toText(field.value)}
        onChange={(event) => field.set(event.target.value)}
        className="h-10 bg-card px-3"
      />
    </FieldShell>
  );
};

export const GeneratedTextarea: Render<"Textarea"> =
  function GeneratedTextarea({ props, bindings }) {
    const field = useField(props.name, props.value, bindings?.value);
    return (
      <FieldShell field={field} label={props.label} required={props.required}>
        <Textarea
          {...field.control}
          data-label={props.label}
          required={props.required}
          placeholder={props.placeholder ?? undefined}
          value={toText(field.value)}
          onChange={(event) => field.set(event.target.value)}
          className="min-h-24 bg-card px-3 py-2.5"
        />
      </FieldShell>
    );
  };

export const GeneratedSelect: Render<"Select"> = function GeneratedSelect({
  props,
  bindings,
}) {
  const field = useField(props.name, props.value, bindings?.value);
  const options = Array.isArray(props.options) ? props.options : [];
  return (
    <FieldShell field={field} label={props.label} required={props.required}>
      <NativeSelect
        {...field.control}
        data-label={props.label}
        required={props.required}
        value={toText(field.value)}
        onChange={(event) => field.set(event.target.value)}
        className="w-full [&>select]:h-10 [&>select]:bg-card [&>select]:px-3"
      >
        <NativeSelectOption value="">
          {props.placeholder ?? "Select an option"}
        </NativeSelectOption>
        {options.map(({ value, label }) => (
          <NativeSelectOption key={value} value={value}>
            {label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </FieldShell>
  );
};

export const GeneratedCheckbox: Render<"Checkbox"> =
  function GeneratedCheckbox({ props, bindings }) {
    const field = useField(props.name, props.checked, bindings?.checked);
    return (
      <div className="flex flex-col gap-1">
        <label className="flex w-fit items-center gap-2 text-sm font-medium">
          <input
            {...field.control}
            data-label={props.label}
            type="checkbox"
            checked={field.value === true}
            onChange={(event) => field.set(event.target.checked)}
            className="size-4 accent-primary"
          />
          {props.label}
        </label>
        <FieldError
          id={`${field.control.id}-error`}
          errors={field.messages.map((message) => ({ message }))}
        />
      </div>
    );
  };

const BUTTON_VARIANTS = {
  primary: "default",
  secondary: "outline",
  destructive: "destructive",
} as const;

export const GeneratedButton: Render<"Button"> = function GeneratedButton({
  props,
  emit,
}) {
  const { pending } = useContext(FormContext);
  const submission = useContext(SubmissionContext);
  const submits = props.type === "submit";
  return (
    <Button
      type={submits ? "submit" : "button"}
      variant={BUTTON_VARIANTS[props.variant]}
      size="lg"
      disabled={submits && submission?.submitting}
      onClick={submits ? undefined : () => emit("press")}
      className="w-fit px-3.5"
    >
      {submits && pending ? "Submitting…" : props.label}
    </Button>
  );
};
