import { Suspense } from "react";
import { SetPasswordForm } from "@/components/auth/credential-flow";

export default function ResetPasswordPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center p-4 sm:p-6">
      <Suspense>
        <SetPasswordForm />
      </Suspense>
    </main>
  );
}
