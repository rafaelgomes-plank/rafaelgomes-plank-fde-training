"use client";

import { ArrowRightIcon } from "lucide-react";
import { useActionState } from "react";

import type {
  NewRequestField,
  NewRequestFormState,
} from "@/app/requests/new/form-state";
import { Notice } from "@/components/notice";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { customer } from "@/lib/customer";

type NewRequestFormProps = {
  action: (
    state: NewRequestFormState,
    formData: FormData,
  ) => Promise<NewRequestFormState>;
  initialState: NewRequestFormState;
  teams: readonly string[];
  priorities: readonly string[];
};

const controlClass = "h-12 rounded-md bg-card px-3.5";

const selectClass =
  "w-full [&>select]:h-12 [&>select]:rounded-md [&>select]:bg-card [&>select]:pr-10 [&>select]:pl-3.5 [&>svg]:right-3.5";
const labelClass = "font-semibold";

function toLabel(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function RequiredMark() {
  return <span aria-hidden="true">*</span>;
}

export function NewRequestForm({
  action,
  initialState,
  teams,
  priorities,
}: NewRequestFormProps) {
  const [state, formAction, pending] = useActionState(action, initialState);
  const { values, errors } = state;

  function describedBy(field: NewRequestField, hintId?: string) {
    const ids = [errors[field]?.length && `${field}-error`, hintId];
    return ids.filter(Boolean).join(" ") || undefined;
  }

  function invalid(field: NewRequestField) {
    return errors[field]?.length ? true : undefined;
  }

  function renderError(field: NewRequestField) {
    const messages = errors[field];
    if (!messages?.length) return null;
    return (
      <FieldError
        id={`${field}-error`}
        errors={messages.map((message) => ({ message }))}
      />
    );
  }

  return (
    // The key remounts the fields after a rejected submit, so they show
    // what the user typed even though React resets the form.
    <form key={state.attempt} action={formAction} className="w-full">
      <FieldGroup className="gap-6 pb-7">
        {errors.form?.length ? (
          <Notice variant="destructive" title="The request wasn't created">
            {errors.form.join(" ")}
          </Notice>
        ) : null}

        <Field data-invalid={invalid("title")}>
          <FieldLabel htmlFor="title" className={labelClass}>
            Request title <RequiredMark />
          </FieldLabel>
          <Input
            id="title"
            name="title"
            defaultValue={values.title}
            placeholder="e.g., Access to the reporting dashboard"
            required
            minLength={3}
            maxLength={120}
            className={controlClass}
            aria-invalid={invalid("title")}
            aria-describedby={describedBy("title")}
          />
          {renderError("title")}
        </Field>

        <div className="grid gap-6 sm:grid-cols-2 sm:gap-5">
          <Field data-invalid={invalid("team")}>
            <FieldLabel htmlFor="team" className={labelClass}>
              Team
            </FieldLabel>
            <NativeSelect
              id="team"
              name="team"
              defaultValue={values.team}
              className={selectClass}
              aria-invalid={invalid("team")}
              aria-describedby={describedBy("team", "team-hint")}
            >
              <NativeSelectOption value="">Select a team</NativeSelectOption>
              {teams.map((team) => (
                <NativeSelectOption key={team} value={team}>
                  {toLabel(team)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <FieldDescription id="team-hint" className="text-[0.8125rem]">
              If no team is selected, the request goes to{" "}
              {toLabel(customer.defaultTeam)}.
            </FieldDescription>
            {renderError("team")}
          </Field>

          <Field data-invalid={invalid("priority")}>
            <FieldLabel htmlFor="priority" className={labelClass}>
              Priority
            </FieldLabel>
            <NativeSelect
              id="priority"
              name="priority"
              defaultValue={values.priority}
              className={selectClass}
              aria-invalid={invalid("priority")}
              aria-describedby={describedBy("priority")}
            >
              {priorities.map((priority) => (
                <NativeSelectOption key={priority} value={priority}>
                  {toLabel(priority)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            {renderError("priority")}
          </Field>
        </div>

        <Field data-invalid={invalid("details")}>
          <FieldLabel htmlFor="details" className={labelClass}>
            Details <RequiredMark />
          </FieldLabel>
          <Textarea
            id="details"
            name="details"
            defaultValue={values.details}
            placeholder="Include the outcome you need and any useful context."
            required
            maxLength={10_000}
            className="min-h-36 rounded-md bg-card px-3.5 py-3.5"
            aria-invalid={invalid("details")}
            aria-describedby={describedBy("details")}
          />
          {renderError("details")}
        </Field>
      </FieldGroup>

      <Separator />

      <div className="flex flex-wrap items-center justify-between gap-4 pt-5">
        <p className="text-[0.8125rem] text-muted-foreground">
          Fields marked with an asterisk (*) are required.
        </p>
        <Button
          type="submit"
          disabled={pending}
          className="h-11 gap-2 rounded-md px-4 font-semibold"
        >
          {pending ? "Submitting…" : "Submit request"}
          <ArrowRightIcon aria-hidden="true" data-icon="inline-end" />
        </Button>
      </div>
    </form>
  );
}
