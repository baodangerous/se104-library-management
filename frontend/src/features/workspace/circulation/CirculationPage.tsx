import * as React from "react";
import { BookDown, BookUp } from "lucide-react";
import { usePermissions } from "../permissions";
import { LoansPage } from "../loans/LoansPage";
import { ReturnsPage } from "../returns/ReturnsPage";

export type CirculationMode = "borrow" | "return";

export function CirculationPage({
  initialMode = "borrow",
}: {
  initialMode?: CirculationMode;
}) {
  const grants = usePermissions();
  const canBorrow = grants.includes("LOAN_CREATE");
  const canReturn = grants.includes("RETURN_PROCESS");
  const [mode, setMode] = React.useState<CirculationMode>(
    canBorrow ? initialMode : "return",
  );

  React.useEffect(() => {
    if (mode === "borrow" && !canBorrow) setMode("return");
    else if (mode === "return" && !canReturn) setMode("borrow");
  }, [canBorrow, canReturn, mode]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">
            Mượn / Trả sách
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Chọn nghiệp vụ cần thực hiện.
          </p>
        </div>
        <div
          role="tablist"
          aria-label="Nghiệp vụ mượn trả sách"
          className="inline-flex w-fit rounded-xl border border-slate-200 bg-white p-1 shadow-sm"
        >
          {canBorrow && (
            <button
              type="button"
              role="tab"
              id="circulation-borrow-tab"
              aria-selected={mode === "borrow"}
              aria-controls="circulation-panel"
              onClick={() => setMode("borrow")}
              className={`inline-flex min-h-10 items-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors ${mode === "borrow" ? "bg-[#0054A6] text-white shadow-sm" : "text-slate-600 hover:bg-slate-50"}`}
            >
              <BookUp className="h-4 w-4" /> Cho mượn sách
            </button>
          )}
          {canReturn && (
            <button
              type="button"
              role="tab"
              id="circulation-return-tab"
              aria-selected={mode === "return"}
              aria-controls="circulation-panel"
              onClick={() => setMode("return")}
              className={`inline-flex min-h-10 items-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors ${mode === "return" ? "bg-[#0054A6] text-white shadow-sm" : "text-slate-600 hover:bg-slate-50"}`}
            >
              <BookDown className="h-4 w-4" /> Nhận trả sách
            </button>
          )}
        </div>
      </div>

      <section
        role="tabpanel"
        id="circulation-panel"
        aria-labelledby={
          mode === "borrow"
            ? "circulation-borrow-tab"
            : "circulation-return-tab"
        }
      >
        {mode === "borrow" ? <LoansPage /> : <ReturnsPage />}
      </section>
    </div>
  );
}
