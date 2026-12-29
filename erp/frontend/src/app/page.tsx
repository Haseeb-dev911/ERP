import { ModuleChooser } from "@/components/module-chooser";
import { AuthGuard } from "@/features/auth/components/auth-guard";

export default function Home() {
  return (
    <AuthGuard>
      <ModuleChooser />
    </AuthGuard>
  );
}
