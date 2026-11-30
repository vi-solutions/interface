"use client";

export const PROJECT_TABS = [
  { id: "overview", label: "Overview" },
  { id: "work", label: "Work" },
  { id: "time-expenses", label: "Time & Expenses" },
  { id: "documents", label: "Documents" },
  { id: "invoices", label: "Invoices" },
  { id: "configuration", label: "Configuration" },
] as const;

export type ProjectTab = (typeof PROJECT_TABS)[number]["id"];

export function ProjectTabs({ activeTab, onChange, canConfigure = false, canViewInvoices = false }: { activeTab: ProjectTab; onChange: (tab: ProjectTab) => void; canConfigure?: boolean; canViewInvoices?: boolean }) {
  const tabs = PROJECT_TABS.filter((tab) => (tab.id !== "configuration" || canConfigure) && (tab.id !== "invoices" || canViewInvoices));
  return (
    <div role="tablist" aria-label="Project sections" className="mb-6 flex overflow-x-auto border-b border-gray-200 dark:border-gray-700">
      {tabs.map((tab, index) => (
        <button
          key={tab.id}
          id={`project-tab-${tab.id}`}
          type="button"
          role="tab"
          aria-selected={activeTab === tab.id}
          aria-controls={`project-panel-${tab.id}`}
          tabIndex={activeTab === tab.id ? 0 : -1}
          onClick={() => onChange(tab.id)}
          onKeyDown={(event) => {
            let nextIndex: number;
            if (event.key === "ArrowRight") nextIndex = (index + 1) % tabs.length;
            else if (event.key === "ArrowLeft") nextIndex = (index + tabs.length - 1) % tabs.length;
            else if (event.key === "Home") nextIndex = 0;
            else if (event.key === "End") nextIndex = tabs.length - 1;
            else return;
            event.preventDefault();
            onChange(tabs[nextIndex].id);
            document.getElementById(`project-tab-${tabs[nextIndex].id}`)?.focus();
          }}
          className={`shrink-0 whitespace-nowrap border-b-2 px-4 py-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500 ${activeTab === tab.id ? "border-emerald-600 text-emerald-700 dark:border-emerald-400 dark:text-emerald-400" : "border-transparent text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100"}`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
