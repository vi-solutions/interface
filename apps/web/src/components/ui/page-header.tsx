import { type ReactNode } from "react";

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  children?: ReactNode;
}

export function PageHeader({ title, subtitle, children }: PageHeaderProps) {
  return (
    <div className={`${!subtitle && !children ? "hidden md:flex" : "flex"} flex-wrap items-center justify-between gap-3 mb-5 sm:mb-8`}>
      <div className={!subtitle ? "hidden md:block" : undefined}>
        <h1 className="hidden text-2xl font-bold md:block">{title}</h1>
        {subtitle && (
          <p className="text-gray-500 dark:text-gray-400 text-sm mt-1">
            {subtitle}
          </p>
        )}
      </div>
      {children && <div className="flex flex-wrap items-center gap-3">{children}</div>}
    </div>
  );
}
