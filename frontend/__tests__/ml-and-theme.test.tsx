import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, render } from "@testing-library/react";
import { ThemeProvider, ThemeToggle, useTheme } from "@/components/theme-provider";
import { ShapExplanationPanel } from "@/components/recovery/shap-explanation-panel";

function ThemeHarness() {
  const { theme, resolvedTheme, setTheme } = useTheme();
  return (
    <div>
      <ThemeToggle />
      <span data-testid="theme-state">{`${theme}:${resolvedTheme}`}</span>
      <button type="button" onClick={() => setTheme("dark")}>
        Switch Dark
      </button>
      <button type="button" onClick={() => setTheme("light")}>
        Switch Light
      </button>
    </div>
  );
}

describe("ThemeProvider & ThemeToggle", () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove("dark");
  });

  it("switches between dark and light themes and persists preference", async () => {
    const view = render(
      <ThemeProvider>
        <ThemeHarness />
      </ThemeProvider>,
    );

    expect(view.getByRole("button", { name: /choose theme/i })).toBeInTheDocument();
    expect(view.getByTestId("theme-state").textContent).toBe("light:light");

    await act(async () => {
      view.getByText("Switch Dark").click();
    });
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(window.localStorage.getItem("recoveriq:theme")).toBe("dark");
    expect(view.getByTestId("theme-state").textContent).toBe("dark:dark");

    await act(async () => {
      view.getByText("Switch Light").click();
    });
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(window.localStorage.getItem("recoveriq:theme")).toBe("light");
  });
});

describe("ShapExplanationPanel", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders causal SHAP drivers and Net Expected EV from backend", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          case_id: "RC-1001",
          transaction_id: "TX-1001",
          amount_paise: 500_000,
          failure_category: "network_error",
          payment_method: "upi",
          model_id: "random_forest",
          model_available: true,
          probability: 74,
          base_probability: 0.42,
          optimal_threshold: 0.25,
          expected_net_recovery_paise: 369_000,
          intervention_cost_paise: 1_000,
          decision: "recover",
          policy_separation_note: "Policy engine independently validates compliance.",
          leakage_checked: true,
          prior_tx_used_count: 14,
          shap_contributions: [
            {
              feature: "has_upi",
              label: "UPI instant payment rail",
              feature_value: 1,
              shap_pct: 12.4,
              direction: "positive",
            },
          ],
          shap_sum_check: 0.74,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const view = render(<ShapExplanationPanel caseId="RC-1001" />);

    expect(await view.findByText(/UPI instant payment rail/i)).toBeInTheDocument();
    expect(view.getByText("+12.4%")).toBeInTheDocument();
    expect(view.getByText(/Causal \(14 prior txns\)/i)).toBeInTheDocument();
  });
});
