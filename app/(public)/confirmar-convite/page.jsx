import { Suspense } from "react";
import { SetPasswordForm } from "@/components/auth/credential-flow";

export default function ConfirmInvitePage() {
  return (
    <main className="flex min-h-dvh items-center justify-center p-4 sm:p-6">
      <Suspense>
        <SetPasswordForm invitation />
      </Suspense>
    </main>
  );
}
