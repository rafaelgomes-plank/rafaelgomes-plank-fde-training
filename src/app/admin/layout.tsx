import { AdminNav } from "@/components/admin-nav";

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="mx-auto flex w-full max-w-264 flex-1 flex-col gap-8 px-6 pt-12 pb-14 sm:px-12 md:flex-row md:gap-12">
      <aside className="md:-ml-2.5 md:w-48 md:shrink-0">
        <AdminNav />
      </aside>
      <main className="flex min-w-0 flex-1 flex-col gap-6">{children}</main>
    </div>
  );
}
