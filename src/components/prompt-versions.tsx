"use client";

import { useActionState } from "react";

import type { PromptFormState } from "@/app/admin/prompts/actions";
import { Notice } from "@/components/notice";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";

export type VersionRow = {
  version: number;
  note: string;
  date: string;
  share: number;
  text: string;
};

type PromptAction = (
  state: PromptFormState,
  formData: FormData,
) => Promise<PromptFormState>;

type PromptVersionsProps = {
  name: string;
  versions: VersionRow[];
  saveShares: PromptAction;
  saveVersion: PromptAction;
  // Must match MAX_TEXT and MAX_NOTE in lib/prompts.
  maxText: number;
  maxNote: number;
};

const initialState: PromptFormState = { attempt: 0 };

function Problem({ title, problem }: { title: string; problem?: string }) {
  if (!problem) return null;
  return (
    <Notice variant="destructive" title={title}>
      {problem}
    </Notice>
  );
}

function SplitForm({
  name,
  versions,
  action,
}: {
  name: string;
  versions: VersionRow[];
  action: PromptAction;
}) {
  const [state, formAction, pending] = useActionState(action, initialState);
  return (
    <form
      key={state.attempt}
      action={formAction}
      className="flex flex-col gap-4"
    >
      <input type="hidden" name="name" value={name} />
      <Problem title="The split wasn't saved" problem={state.problem} />
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Version</TableHead>
            <TableHead>Note</TableHead>
            <TableHead>Added</TableHead>
            <TableHead className="w-28">Share (%)</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {versions.map((row) => (
            <TableRow key={row.version} className="align-top">
              <TableCell className="font-mono">{row.version}</TableCell>
              <TableCell className="whitespace-normal">
                <Collapsible>
                  <p>{row.note}</p>
                  <CollapsibleTrigger className="text-sm text-muted-foreground underline underline-offset-4">
                    Show text
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <pre className="mt-2 max-h-96 overflow-auto rounded-md bg-muted p-3 text-xs whitespace-pre-wrap">
                      {row.text}
                    </pre>
                  </CollapsibleContent>
                </Collapsible>
              </TableCell>
              <TableCell>{row.date}</TableCell>
              <TableCell>
                <Input
                  type="number"
                  name={`share-${row.version}`}
                  aria-label={`Share of version ${row.version}`}
                  defaultValue={state.shares?.[row.version] ?? row.share}
                  min={0}
                  max={100}
                  step={1}
                  required
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Button type="submit" disabled={pending} className="self-end">
        {pending ? "Saving…" : "Save split"}
      </Button>
    </form>
  );
}

function VersionForm({
  name,
  action,
  maxText,
  maxNote,
}: {
  name: string;
  action: PromptAction;
  maxText: number;
  maxNote: number;
}) {
  const [state, formAction, pending] = useActionState(action, initialState);
  const id = (field: string) => `${name}-${field}`;
  return (
    // The key remounts the fields after a rejected submit, so they show
    // what the admin typed even though React resets the form.
    <form key={state.attempt} action={formAction}>
      <input type="hidden" name="name" value={name} />
      <FieldGroup className="gap-4">
        <Problem title="The version wasn't added" problem={state.problem} />
        <Field>
          <FieldLabel htmlFor={id("text")}>Text</FieldLabel>
          <Textarea
            id={id("text")}
            name="text"
            defaultValue={state.text}
            required
            maxLength={maxText}
            className="min-h-48 font-mono text-xs"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={id("note")}>Note</FieldLabel>
          <Input
            id={id("note")}
            name="note"
            defaultValue={state.note}
            placeholder="e.g., Shorter answers"
            required
            maxLength={maxNote}
          />
        </Field>
        <p className="text-sm text-muted-foreground">
          A new version gets no traffic until a split gives it a share.
        </p>
        <Button type="submit" disabled={pending} className="self-end">
          {pending ? "Adding…" : "Add version"}
        </Button>
      </FieldGroup>
    </form>
  );
}

export function PromptVersions({
  name,
  versions,
  saveShares,
  saveVersion,
  maxText,
  maxNote,
}: PromptVersionsProps) {
  const heading = `prompt-${name.replace(/\W/g, "-")}`;
  return (
    <section aria-labelledby={heading} className="flex flex-col gap-6">
      <h2 id={heading} className="font-mono text-xl font-semibold">
        {name}
      </h2>
      <SplitForm name={name} versions={versions} action={saveShares} />
      <h3 className="text-lg font-semibold">Add a version</h3>
      <VersionForm
        name={name}
        action={saveVersion}
        maxText={maxText}
        maxNote={maxNote}
      />
    </section>
  );
}
