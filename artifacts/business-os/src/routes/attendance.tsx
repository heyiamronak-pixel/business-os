import { createFileRoute } from "@tanstack/react-router";
import { cloudPilotConfigured } from "@/lib/cloud-pilot";
import AttendancePage from "@/pages/attendance";

export const Route = createFileRoute("/attendance")({
  component: () => cloudPilotConfigured ? <main className="mx-auto max-w-xl p-8"><h1 className="text-xl font-semibold">Attendance is disabled in the cloud pilot</h1><p className="mt-3 text-sm">Employee identity, location verification and private selfie storage must be completed before attendance can be enabled. <a className="underline" href="/">Return to dashboard</a>.</p></main> : <AttendancePage />,
});
