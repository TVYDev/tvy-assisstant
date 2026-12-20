import { MiniAppProvider } from "@/components/mini/provider";
import { MiniAppShell } from "@/components/mini/shell";
import { ToastProvider } from "@/components/mini/toast";

export default function MiniLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <MiniAppProvider>
      <ToastProvider>
        <MiniAppShell>{children}</MiniAppShell>
      </ToastProvider>
    </MiniAppProvider>
  );
}
