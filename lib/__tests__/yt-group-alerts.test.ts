import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockGetConfigOptional, mockSetConfig } = vi.hoisted(() => ({
  mockGetConfigOptional: vi.fn(),
  mockSetConfig: vi.fn(),
}));

vi.mock("../youtube-subscription", () => ({
  getConfigOptional: mockGetConfigOptional,
  setConfig: mockSetConfig,
}));

import {
  YT_GROUP_ALERTS_CONFIG_KEY,
  formatYtGroupAlertsStatus,
  isYtGroupAlertsEnabled,
  parseYtGroupAlertsEnabled,
  setYtGroupAlertsEnabled,
} from "../yt-group-alerts";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("parseYtGroupAlertsEnabled", () => {
  it("defaults to on when the setting was never saved", () => {
    expect(parseYtGroupAlertsEnabled(null)).toBe(true);
  });

  it("is off only for false", () => {
    expect(parseYtGroupAlertsEnabled("false")).toBe(false);
    expect(parseYtGroupAlertsEnabled(" FALSE ")).toBe(false);
    expect(parseYtGroupAlertsEnabled("true")).toBe(true);
  });
});

describe("isYtGroupAlertsEnabled / setYtGroupAlertsEnabled", () => {
  it("reads the stored value", async () => {
    mockGetConfigOptional.mockResolvedValue("false");
    await expect(isYtGroupAlertsEnabled()).resolves.toBe(false);
    expect(mockGetConfigOptional).toHaveBeenCalledWith(YT_GROUP_ALERTS_CONFIG_KEY);
  });

  it("stores true or false", async () => {
    await setYtGroupAlertsEnabled(false);
    await setYtGroupAlertsEnabled(true);
    expect(mockSetConfig.mock.calls).toEqual([
      [YT_GROUP_ALERTS_CONFIG_KEY, "false"],
      [YT_GROUP_ALERTS_CONFIG_KEY, "true"],
    ]);
  });
});

describe("formatYtGroupAlertsStatus", () => {
  it("says whether the group is notified", () => {
    expect(formatYtGroupAlertsStatus(true)).toContain("ON");
    expect(formatYtGroupAlertsStatus(false)).toContain("OFF");
    expect(formatYtGroupAlertsStatus(false)).toContain("monthly reminder still posts");
  });
});
