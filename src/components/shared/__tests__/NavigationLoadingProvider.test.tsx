// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { NavigationLoadingProvider, useNavigationLoading } from "../NavigationLoadingProvider";

const route = vi.hoisted(() => ({ pathname: "/dashboard/jobs" }));
vi.mock("next/navigation", () => ({ usePathname: () => route.pathname }));

function NavigationActions() {
  const { showNavigationLoading } = useNavigationLoading();
  return (
    <>
      <button onClick={() => showNavigationLoading("matching")}>Match</button>
      <button onClick={() => showNavigationLoading("assessment")}>Assessment</button>
      <button onClick={() => showNavigationLoading("interview")}>Interview</button>
    </>
  );
}

it("distinguishes CV–JD matching, saved results and opening an interview", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const render = () => root.render(
    <NavigationLoadingProvider>
      <NavigationActions />
    </NavigationLoadingProvider>,
  );
  const status = () => document.querySelector('[role="status"]');

  try {
    await act(async () => render());
    const [match, assessment, interview] = container.querySelectorAll("button");
    await act(async () => match.click());
    expect(status()?.textContent).toBe("Đang đối chiếu CV–JD…");

    route.pathname = "/interview/cv-score";
    await act(async () => render());
    expect(status()).toBeNull();

    await act(async () => assessment.click());
    expect(status()?.textContent).toBe("Đang tải kết quả đối chiếu đã lưu…");

    await act(async () => interview.click());
    expect(status()?.textContent).toBe("Đang mở phỏng vấn…");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
