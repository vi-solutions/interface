"use client";

import { EmployeeDashboard } from "@/components/employee-dashboard";

export default function MobileDashboard() {
  return (
    <div className="md:px-4 md:py-6">
      <EmployeeDashboard tasksHref="/mobile/todos" timeHref="/mobile/time" />
    </div>
  );
}
