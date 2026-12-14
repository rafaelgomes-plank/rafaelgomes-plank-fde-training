"use client";

import {
  createStateStore,
  defineRegistry,
  JSONUIProvider,
  Renderer,
  type Spec,
  useBoundProp,
} from "@json-render/react";
import Link from "next/link";
import { useContext, useLayoutEffect, useMemo, useRef, useState } from "react";

import { BarChart, LineChart, PieChart } from "@/components/generated-charts";
import {
  type FileForm,
  GeneratedButton,
  GeneratedCheckbox,
  GeneratedForm,
  GeneratedInput,
  GeneratedSelect,
  GeneratedTextarea,
  InCardContext,
  type Render,
  SubmissionContext,
} from "@/components/generated-form";
import { Notice } from "@/components/notice";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import {
  Progress,
  ProgressLabel,
  ProgressValue,
} from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { catalog, checkPage } from "@/lib/catalog";
import { formatRequestDate } from "@/lib/format-date";
import { resetPaths, restoreState, stateChanges } from "@/lib/generated-page";
import { cn } from "@/lib/utils";

const GAPS = { sm: "gap-2", md: "gap-4", lg: "gap-6" } as const;

const COLUMNS = {
  2: "sm:grid-cols-2",
  3: "sm:grid-cols-3",
  4: "grid-cols-2 lg:grid-cols-4",
} as const;

const BADGE_TONES = {
  neutral: { variant: "secondary" },
  info: { className: "bg-info/10 text-info dark:bg-info/20" },
  success: { className: "bg-success/10 text-success dark:bg-success/20" },
  warning: { className: "bg-warning/10 text-warning dark:bg-warning/20" },
  danger: { variant: "destructive" },
} as const;

const ALERT_TONES = {
  neutral: "",
  info: "border-info/30 text-info",
  success: "border-success/30 text-success",
  warning: "border-warning/30 text-warning",
  danger: "border-destructive/30 text-destructive",
} as const;

const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

// Lists can arrive after the element that shows them.
function toList<T>(value: T[]): T[] {
  return Array.isArray(value) ? value : [];
}

function toText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "string" && ISO_DATE_TIME.test(value)) {
    return formatRequestDate(value);
  }
  return String(value);
}

const PageView: Render<"Page"> = ({ props, children }) => (
  <div className="flex flex-col gap-5">
    <div className="flex flex-col gap-1">
      <h2 className="text-2xl font-semibold tracking-tight">{props.title}</h2>
      {props.description && (
        <p className="text-sm text-muted-foreground">{props.description}</p>
      )}
    </div>
    {children}
  </div>
);

// The page's title is an h2, so each level sits one below its number.
const HeadingView: Render<"Heading"> = ({ props }) => {
  if (props.level === 3) {
    return <h4 className="font-semibold">{props.text}</h4>;
  }
  return <h3 className="text-lg font-semibold tracking-tight">{props.text}</h3>;
};

const CardView: Render<"Card"> = ({ props, children }) => (
  <InCardContext.Provider value>
    <div className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-5">
      {(props.title || props.description) && (
        <div className="flex flex-col gap-1">
          {props.title && <h3 className="font-semibold">{props.title}</h3>}
          {props.description && (
            <p className="text-sm text-muted-foreground">{props.description}</p>
          )}
        </div>
      )}
      {children}
    </div>
  </InCardContext.Provider>
);

// A box of its own, unless a Card already draws one around it.
function Box({ className, ...props }: React.ComponentProps<"div">) {
  const inCard = useContext(InCardContext);
  return (
    <div
      className={cn(!inCard && "rounded-xl border bg-card p-4", className)}
      {...props}
    />
  );
}

const MetricView: Render<"Metric"> = ({ props }) => (
  <Box className="flex min-w-0 flex-col gap-1">
    <p className="text-[0.8125rem] text-muted-foreground">{props.label}</p>
    <p className="text-2xl font-semibold tracking-tight break-words">
      {toText(props.value)}
    </p>
    {props.description && (
      <p className="text-xs text-muted-foreground">{props.description}</p>
    )}
  </Box>
);

const ProgressView: Render<"Progress"> = ({ props }) => {
  const max = props.max > 0 ? props.max : 1;
  const value = Math.min(Math.max(props.value || 0, 0), max);
  return (
    <Progress value={value} max={max}>
      <ProgressLabel>{props.label}</ProgressLabel>
      <ProgressValue>{() => `${value} of ${max}`}</ProgressValue>
    </Progress>
  );
};

const AlertView: Render<"Alert"> = ({ props }) => (
  // Part of the page, so it isn't announced like an error would be.
  <Alert role="note" className={ALERT_TONES[props.tone]}>
    <AlertTitle>{props.title}</AlertTitle>
    {props.description && (
      <AlertDescription>{props.description}</AlertDescription>
    )}
  </Alert>
);

const TableView: Render<"Table"> = ({ props }) => {
  const columns = toList(props.columns);
  const rows = toList(props.rows);
  return (
    <Box className="p-0">
      <Table>
        <TableHeader>
          <TableRow>
            {columns.map(({ key, label }) => (
              <TableHead key={key} className="px-4">
                {label}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, i) => (
            <TableRow key={i}>
              {columns.map(({ key }) => (
                <TableCell
                  key={key}
                  className="max-w-96 px-4 py-3 break-words whitespace-normal"
                >
                  {toText(row?.[key])}
                </TableCell>
              ))}
            </TableRow>
          ))}
          {rows.length === 0 && (
            <TableRow>
              <TableCell
                colSpan={columns.length || 1}
                className="px-4 py-6 text-center text-muted-foreground"
              >
                {props.emptyText ?? "Nothing to show."}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </Box>
  );
};

const TimelineView: Render<"Timeline"> = ({ props }) => (
  <ol className="flex flex-col">
    {toList(props.items).map((item, i) => (
      <li key={i} className="group/item flex gap-4">
        <div className="flex flex-col items-center pt-1.5">
          <span className="size-2 rounded-full bg-foreground" />
          <span className="w-px flex-1 bg-border group-last/item:hidden" />
        </div>
        <div className="flex min-w-0 flex-col gap-0.5 pb-5 text-sm">
          <p className="font-medium break-words">{item.title}</p>
          {item.date && (
            <p className="text-xs text-muted-foreground">{toText(item.date)}</p>
          )}
          {item.description && (
            <p className="break-words text-muted-foreground">
              {item.description}
            </p>
          )}
        </div>
      </li>
    ))}
  </ol>
);

const TabsView: Render<"Tabs"> = function TabsView({ props, bindings }) {
  const [value, setValue] = useBoundProp<string | null>(
    props.value,
    bindings?.value,
  );
  return (
    <Tabs
      value={value ?? null}
      onValueChange={(next) => setValue(next as string)}
      className="max-w-full overflow-x-auto"
    >
      <TabsList>
        {toList(props.tabs).map((tab) => (
          <TabsTrigger key={tab.value} value={tab.value} className="px-3">
            {tab.label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
};

const { registry } = defineRegistry(catalog, {
  components: {
    Page: PageView,
    Text: ({ props }) => (
      <p
        className={cn(
          "break-words whitespace-pre-wrap",
          props.muted && "text-sm text-muted-foreground",
        )}
      >
        {toText(props.text)}
      </p>
    ),
    Heading: HeadingView,
    Stack: ({ props, children }) => (
      <div
        className={cn(
          "flex min-w-0",
          GAPS[props.gap],
          props.direction === "horizontal"
            ? "flex-row flex-wrap items-center"
            : "flex-col",
        )}
      >
        {children}
      </div>
    ),
    Grid: ({ props, children }) => (
      <div className={cn("grid gap-4 *:min-w-0", COLUMNS[props.columns])}>
        {children}
      </div>
    ),
    Card: CardView,
    Metric: MetricView,
    Progress: ProgressView,
    Badge: ({ props }) => (
      <Badge {...BADGE_TONES[props.tone]}>{toText(props.label)}</Badge>
    ),
    Alert: AlertView,
    Table: TableView,
    BarChart: ({ props, loading }) => (
      <Box>
        <BarChart {...props} loading={loading} />
      </Box>
    ),
    LineChart: ({ props, loading }) => (
      <Box>
        <LineChart {...props} loading={loading} />
      </Box>
    ),
    PieChart: ({ props, loading }) => (
      <Box>
        <PieChart {...props} loading={loading} />
      </Box>
    ),
    Timeline: TimelineView,
    Tabs: TabsView,
    Form: GeneratedForm,
    Input: GeneratedInput,
    Textarea: GeneratedTextarea,
    Select: GeneratedSelect,
    Checkbox: GeneratedCheckbox,
    Button: GeneratedButton,
  },
  // GeneratedUI handles it instead, because it knows which form was submitted.
  actions: { submit_request: async () => {} },
});

function hasIssues(spec: Spec): boolean {
  try {
    return checkPage(spec).length > 0;
  } catch {
    // A very deep page overflows the check.
    return true;
  }
}

type GeneratedUIProps = {
  spec: Spec;
  // The page is still streaming.
  loading: boolean;
  // The last change failed, so `spec` is the page from before it.
  failed: boolean;
};

export function GeneratedUI({ spec, loading, failed }: GeneratedUIProps) {
  const [store] = useState(() => createStateStore());
  // The spec's state as last copied to the store.
  const copied = useRef<Record<string, unknown>>({});
  const beforeChange = useRef<Record<string, unknown> | null>(null);
  const pendingRef = useRef<FileForm | null>(null);

  useLayoutEffect(() => {
    if (loading) beforeChange.current = store.getSnapshot();
  }, [loading, store]);

  // The store lives outside React, so typed text survives a new spec.
  useLayoutEffect(() => {
    const state = spec.state ?? {};
    const changes = stateChanges(copied.current, state);
    copied.current = structuredClone(state);
    if (failed && beforeChange.current) {
      restoreState(store, beforeChange.current);
      beforeChange.current = null;
      return;
    }
    store.update(changes);
  }, [spec, failed, store]);

  const [submitting, setSubmitting] = useState(false);
  const submission = useMemo(
    () => ({
      pendingRef,
      submitting,
      setSubmitting,
      reset: (paths: string[]) => resetPaths(store, copied.current, paths),
    }),
    [store, submitting],
  );
  const flawed = useMemo(() => !loading && hasIssues(spec), [loading, spec]);

  // Runs only while a submitted form waits for it, so a page can't file a
  // request from a button or a change in its state.
  const [handlers] = useState(() => ({
    submit_request: async () => {
      const file = pendingRef.current;
      pendingRef.current = null;
      await file?.();
    },
  }));

  return (
    <section aria-label="Generated page" className="flex flex-col gap-4">
      {flawed && (
        <Notice title="Parts of this page may not work">
          WorkBot made a mistake while building it. Some parts may be missing,
          and changes to it may fail. If they do, start a new page.
        </Notice>
      )}
      <SubmissionContext.Provider value={submission}>
        <JSONUIProvider registry={registry} store={store} handlers={handlers}>
          <Renderer spec={spec} registry={registry} loading={loading} />
        </JSONUIProvider>
      </SubmissionContext.Provider>
      <Link
        href="/requests"
        className="w-fit text-xs text-muted-foreground underline-offset-4 hover:underline focus-visible:underline"
      >
        Source: WorkBot requests
      </Link>
    </section>
  );
}
