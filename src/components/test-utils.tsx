import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { vi } from "vitest";
import { LocaleProvider } from "@/components/providers/LocaleProvider";
import { __resetStoresForTests } from "@/components/providers/stores";
import type { Locale } from "@/modules/i18n";

// next/link needs the App Router at runtime; a plain anchor is enough for component tests.
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

export function resetBrowserState() {
  window.localStorage.clear();
  __resetStoresForTests();
}

export function renderWithLocale(ui: ReactElement, locale: Locale = "en") {
  return render(<LocaleProvider locale={locale}>{ui}</LocaleProvider>);
}
