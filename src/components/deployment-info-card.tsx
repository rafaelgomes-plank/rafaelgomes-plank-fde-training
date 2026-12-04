import { connection } from "next/server";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getConfig, type AppEnvironment } from "@/lib/config";

const environmentVariant = {
  production: "default",
  preview: "secondary",
  development: "outline",
} as const satisfies Record<AppEnvironment, string>;

function DeploymentInfoShell({
  environment,
  commit,
}: {
  environment: React.ReactNode;
  commit: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Deployment</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-[auto_1fr] items-center gap-x-6 gap-y-3">
          <dt className="text-muted-foreground">Environment</dt>
          <dd>{environment}</dd>
          <dt className="text-muted-foreground">Commit</dt>
          <dd>{commit}</dd>
        </dl>
      </CardContent>
    </Card>
  );
}

export async function DeploymentInfoCard() {
  // Wait for a request so the values come from the running server, not the build.
  await connection();
  const { environment, commit } = getConfig();

  return (
    <DeploymentInfoShell
      environment={
        <Badge variant={environmentVariant[environment]} className="capitalize">
          {environment}
        </Badge>
      }
      commit={<code className="font-mono">{commit}</code>}
    />
  );
}

export function DeploymentInfoCardSkeleton() {
  return (
    <DeploymentInfoShell
      environment={<Skeleton className="h-5 w-20" />}
      commit={<Skeleton className="h-5 w-16" />}
    />
  );
}
