import { CircleAlertIcon, InfoIcon } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

type NoticeProps = {
  title?: string;
  variant?: "default" | "destructive";
  children: React.ReactNode;
};

export function Notice({ title, variant = "default", children }: NoticeProps) {
  const Icon = variant === "destructive" ? CircleAlertIcon : InfoIcon;

  return (
    <Alert variant={variant}>
      <Icon aria-hidden="true" />
      {title && <AlertTitle>{title}</AlertTitle>}
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}
