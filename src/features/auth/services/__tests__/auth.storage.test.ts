/**
 * S7/S10: the JWT lives in exactly one place (localStorage.accessToken), the
 * cookies carry only routing hints, and logout clears every per-user key.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/apiClient", () => ({ default: {}, authApi: {} }));

import {
  ACCESS_TOKEN_KEY,
  LOGOUT_STORAGE_KEYS,
  SESSION_HINT_COOKIE,
  completeAuthSession,
  performClientLogout,
} from "../auth.service";
import { persistedUserState, useUserStore } from "@/store/user.store";

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(key: string) {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string) {
    this.map.set(key, String(value));
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
  clear() {
    this.map.clear();
  }
  keys() {
    return [...this.map.keys()];
  }
}

const session = {
  access_token: "jwt-abc",
  user: { id: "u1", email: "u@x.io", name: "U", roles: ["CANDIDATE"], provider: "local", picture: null, avatar: null },
};

describe("auth storage", () => {
  let localStorage: MemoryStorage;
  let cookies: string[];

  beforeEach(() => {
    localStorage = new MemoryStorage();
    cookies = [];
    const documentStub = {
      get cookie() {
        return cookies.join("; ");
      },
      set cookie(value: string) {
        cookies.push(value);
      },
    };
    vi.stubGlobal("localStorage", localStorage);
    vi.stubGlobal("sessionStorage", new MemoryStorage());
    vi.stubGlobal("document", documentStub);
    vi.stubGlobal("window", {
      dispatchEvent: () => true,
      location: { replace: vi.fn() },
      localStorage,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("stores the token once and never in a cookie", () => {
    completeAuthSession(session);

    expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBe("jwt-abc");
    expect(localStorage.getItem("access_token")).toBeNull();
    expect(cookies.some((c) => c.includes("jwt-abc"))).toBe(false);
    expect(cookies.some((c) => c.startsWith(`${SESSION_HINT_COOKIE}=1`))).toBe(true);
    expect(cookies.some((c) => c.startsWith("role=user"))).toBe(true);
  });

  it("does not persist the token through the zustand store", () => {
    completeAuthSession(session);
    expect(useUserStore.getState().token).toBe("jwt-abc"); // in memory for this tab
    const persisted = persistedUserState(useUserStore.getState());
    expect("token" in persisted).toBe(false);
    expect(persisted.currentUser?.email).toBe("u@x.io");
  });

  it("clears every per-user key on logout", () => {
    completeAuthSession(session);
    localStorage.setItem("demo.cvFiles", "[]");
    localStorage.setItem("curator.chatInterview.sessionsMeta.v1", "{}");
    localStorage.setItem("interview.cvScoreContext", "{}");
    localStorage.setItem("admin.sidebarCollapsed", "1"); // a preference, not user data

    performClientLogout("/login");

    for (const key of LOGOUT_STORAGE_KEYS) expect(localStorage.getItem(key)).toBeNull();
    expect(localStorage.getItem("admin.sidebarCollapsed")).toBe("1");
    expect(window.location.replace).toHaveBeenCalledWith("/login");
  });
});
