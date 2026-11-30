import { type RuntimeEvent, term } from "@darthsaul/outerworld-ai-core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { axe } from "vitest-axe";
import { App, SCREENS } from "./App.js";
import { type Connect, DaemonProvider } from "./daemon-context.js";
import type { ConnectOptions } from "./lib/event-stream.js";
import { MissingToken } from "./pages/MissingToken.js";
import { fakeApi, renderApp } from "./test/fake-daemon.js";

/** A connection the test drives by hand. */
const fakeConnection = () => {
  let opts: ConnectOptions | undefined;
  let closed = false;
  const connect: Connect = (o) => {
    opts = o;
    return {
      close: () => {
        closed = true;
      },
    };
  };
  return {
    connect,
    emit: (e: RuntimeEvent) => act(() => opts?.onEvent(e)),
    status: (s: Parameters<NonNullable<ConnectOptions["onStatus"]>>[0]) =>
      act(() => opts?.onStatus?.(s)),
    options: () => opts,
    closed: () => closed,
  };
};

const renderAt = (path: string, conn = fakeConnection()) => {
  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <DaemonProvider token="tok" connect={conn.connect}>
        <MemoryRouter initialEntries={[path]}>
          <App />
        </MemoryRouter>
      </DaemonProvider>
    </QueryClientProvider>,
  );
  return { ...view, conn };
};

describe("App shell", () => {
  it("opens a System menu from the footer, where the vitals title was, and not from the header", async () => {
    const user = userEvent.setup();
    renderApp("/");
    const footer = await screen.findByRole("contentinfo");
    const system = within(footer).getByRole("button", { name: term("nav.system") });
    expect(system).toHaveAttribute("aria-haspopup", "menu");
    expect(system).toHaveAttribute("aria-expanded", "false");
    expect(system.querySelector('[data-icon="gear"]')).not.toBeNull();
    expect(footer).not.toHaveTextContent(/budget · tokens · uptime/i);
    // The vitals keep their name for screen readers only.
    expect(within(footer).getByRole("heading", { name: term("vitals.title") })).toHaveClass(
      "sr-only",
    );
    const nav = screen.getByRole("navigation", { name: "Primary" });
    expect(within(nav).queryByRole("link", { name: /settings/i })).toBeNull();

    await user.click(system);
    const menu = within(footer).getByRole("menu");
    const items = within(menu).getAllByRole("menuitem");
    expect(items.map((i) => i.getAttribute("href"))).toEqual([
      "/system/settings",
      "/system/abilities",
    ]);
    expect(items[0]).toHaveTextContent(term("settings"));
    expect(items[0]).toHaveTextContent(term("nav.settings.hint"));
    // Icons are standard emoji (ADR-0026): Settings is the gear.
    expect(items[0]?.querySelector('[data-icon="gear"]')?.textContent).toBe("⚙️");
    expect(menu.querySelector("svg")).toBeNull();
    expect(items[1]).toHaveTextContent(term("abilities"));
    expect(items[1]).toHaveTextContent(term("abilities.hint"));
    // Focus moves into the menu; choosing an item routes there and closes it.
    expect(items[0]).toHaveFocus();
    await user.click(items[1] as HTMLElement);
    expect(
      await screen.findByRole("heading", { level: 1, name: term("abilities") }),
    ).toBeInTheDocument();
    expect(within(footer).queryByRole("menu")).toBeNull();
    // On a System screen, the button reads as the current tab.
    expect(system.className).toMatch(/bg-cyan/);
  });

  it("moves through the System menu by keyboard and closes it with Escape", async () => {
    const user = userEvent.setup();
    renderApp("/");
    const footer = await screen.findByRole("contentinfo");
    const system = within(footer).getByRole("button", { name: term("nav.system") });
    system.focus();
    await user.keyboard("{ArrowUp}");
    const items = within(within(footer).getByRole("menu")).getAllByRole("menuitem");
    expect(items[1]).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(items[0]).toHaveFocus();
    await user.keyboard("{End}");
    expect(items[1]).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(within(footer).queryByRole("menu")).toBeNull();
    expect(system).toHaveFocus();
    expect(system).toHaveAttribute("aria-expanded", "false");
  });

  it.each([
    ["{Enter}", term("settings"), "settings.nav"],
    [" ", term("abilities"), "abilities.nav"],
  ] as const)("opens the focused System menu item with %j", async (key, title, nav) => {
    const user = userEvent.setup();
    renderApp("/");
    const footer = await screen.findByRole("contentinfo");
    within(footer)
      .getByRole("button", { name: term("nav.system") })
      .focus();
    await user.keyboard("{ArrowDown}");
    if (key === " ") await user.keyboard("{ArrowDown}");
    await user.keyboard(key);
    expect(await screen.findByRole("heading", { level: 1, name: title })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: term(nav) })).toBeInTheDocument();
    expect(within(footer).queryByRole("menu")).toBeNull();
  });

  it.each([
    ["/system", "/system/settings/providers"],
    ["/settings", "/system/settings/providers"],
    ["/settings/budgets", "/system/settings/budgets"],
    ["/system/settings/nowhere", "/system/settings/providers"],
  ])("sends %s to %s", async (from, to) => {
    renderApp(from);
    const nav = await screen.findByRole("navigation", { name: term("settings.nav") });
    await waitFor(() =>
      expect(within(nav).getByRole("link", { current: "page" })).toHaveAttribute("href", to),
    );
  });

  it("fits the viewport on desktop: header and footer stay, screens scroll inside", async () => {
    const { container } = renderApp("/crew/vesper");
    await screen.findByRole("heading", { level: 2, name: "Vesper" });
    const main = container.querySelector("main") as HTMLElement;
    const shell = main.parentElement as HTMLElement;
    expect(shell.className).toMatch(/desktop:h-dvh/);
    expect(shell.className).toMatch(/desktop:overflow-hidden/);
    expect(main.className).toMatch(/desktop:overflow-hidden/);
    // The page itself holds still; its body is an interior window that scrolls. On a crew
    // member's page the tab strip stays put and each tab scrolls.
    const area = main.querySelector('[role="tabpanel"] [data-scroll-area]') as HTMLElement;
    expect(area.className).toMatch(/desktop:overflow-y-auto/);
    expect(within(area).getByRole("region", { name: term("tools.effective") })).toBeTruthy();
    expect(area.contains(screen.getByRole("tablist", { name: term("agentTabs.label") }))).toBe(
      false,
    );
  });

  it("links every v1 screen by its glossary name and marks the current one", () => {
    renderAt("/");
    const nav = screen.getByRole("navigation", { name: "Primary" });
    const links = within(nav).getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual(SCREENS.map((s) => term(s.label)));
    const labels = SCREENS.map((s) => s.label);
    // Appearance moved onto each crew member's page (ADR-0017): no tab of its own.
    expect(labels).not.toContain("tab.crewSelect");
    // The crew roster's tab has its own on-screen name (ADR-0018), right before Memory.
    expect(term("tab.crew")).not.toBe(term("agents"));
    expect(labels.indexOf("memory")).toBe(labels.indexOf("tab.crew") + 1);
    expect(within(nav).getByRole("link", { name: term("tab.station") })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("opens one event stream with the token and closes it on unmount", () => {
    const { conn, unmount } = renderAt("/");
    expect(conn.options()).toMatchObject({ url: "/api/events", token: "tok" });
    unmount();
    expect(conn.closed()).toBe(true);
  });

  it("shows the connection status from the stream", () => {
    const { conn } = renderAt("/");
    conn.status("connected");
    expect(screen.getByRole("status", { name: "Connection" })).toHaveTextContent(
      term("connection.connected"),
    );
    conn.status("reconnecting");
    expect(screen.getByRole("status", { name: "Connection" })).toHaveTextContent(
      term("connection.reconnecting"),
    );
  });

  it("renders every screen's own page, with no placeholders left", () => {
    renderAt("/memory");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(term("memory"));
    expect(screen.getByText(term("memory.pick"))).toBeInTheDocument();
  });
});

describe("Station chrome", () => {
  it("names the station; live tasks, alerts, and the radio wait in the status drawer", async () => {
    const user = userEvent.setup();
    const fake = fakeApi();
    fake.crewActivity.quill = { state: "awaiting_consent", runs: 1, sessionId: "s1" };
    fake.notifications.push({
      seq: 1,
      at: "2026-09-29T12:00:00.000Z",
      kind: "run_failed",
      level: "alert",
      agentId: "quill",
      detail: "HTTP 500",
    });
    renderApp("/", fake);
    const header = screen.getByRole("banner");
    expect(await within(header).findByText("Test Station")).toBeInTheDocument();
    expect(within(header).getByText("Overseer console · 2 rooms · 2 crew")).toBeInTheDocument();
    expect(within(header).queryByText(term("stat.alerts"))).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    const toggle = await within(header).findByRole("button", {
      name: "Station status: 0 tasks live, 1 alerts",
    });
    await user.click(toggle);
    const drawer = screen.getByRole("dialog", { name: term("drawer.title") });
    expect(within(drawer).getByText(term("stat.alerts")).nextSibling).toHaveTextContent("1");
    const radio = within(drawer).getByRole("region", { name: term("radio.title") });
    expect(await within(radio).findByText("A run by Quill failed: HTTP 500")).toBeInTheDocument();
    expect(within(radio).getByText("Quill")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps the kill switch at the footer's right end", async () => {
    const user = userEvent.setup();
    const { calls } = renderApp("/");
    const footer = screen.getByRole("contentinfo");
    expect(within(screen.getByRole("banner")).queryByRole("button", { name: "Stop" })).toBeNull();
    await user.click(await within(footer).findByRole("button", { name: "Stop" }));
    expect(calls).toContainEqual({
      method: "PUT",
      path: "/kill-switch",
      body: { engaged: true },
    });
  });

  it("shows vitals in the footer: today's tokens, fuel against the daily cap, uptime", async () => {
    const fake = fakeApi();
    fake.spend.tokens = 1_284_000;
    fake.spend.stationUsd = 12.5;
    fake.state.station = {
      ...fake.state.station,
      budgets: { stationDailyUsd: 50, perTreeUsd: null },
    };
    renderApp("/", fake);
    const footer = screen.getByRole("contentinfo");
    expect(await within(footer).findByText("1.284M")).toBeInTheDocument();
    expect(
      await within(footer).findByRole("meter", { name: "Fuel · $12.50 / $50.00 day" }),
    ).toBeInTheDocument();
    expect(await within(footer).findByText(/^\d{2}d \d{2}:\d{2}:\d{2}$/)).toBeInTheDocument();
  });

  it("turns the CRT overlay off and remembers it", async () => {
    const user = userEvent.setup();
    const { container, unmount } = renderApp("/");
    expect(container.querySelector(".st-crt")).not.toBeNull();
    await user.click(screen.getByRole("button", { name: term("crt.label") }));
    expect(container.querySelector(".st-crt")).toBeNull();
    unmount();
    const again = renderApp("/");
    expect(again.container.querySelector(".st-crt")).toBeNull();
    await user.click(screen.getByRole("button", { name: term("crt.label") }));
  });

  it("has no axe violations on the Station screen", async () => {
    const { container } = renderApp("/");
    await screen.findByRole("region", { name: term("map.title") });
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("MissingToken", () => {
  it("tells the Commander how to open the page from the daemon, accessibly", async () => {
    const { container } = render(<MissingToken />);
    expect(screen.getByRole("heading")).toHaveTextContent(/daemon/);
    expect(await axe(container)).toHaveNoViolations();
  });
});
