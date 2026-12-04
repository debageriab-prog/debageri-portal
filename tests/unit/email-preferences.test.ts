import { describe, expect, it } from "vitest";
import {
  emailPreferencesFrom,
  receivesAutoReminders,
  relevantEmailTopics,
} from "@/domain/notifications";
import {
  adminEmailPreferencesSchema,
  emailPreferencesSchema,
} from "@/server/validators/user-access";
import { rolePermissions } from "./role-permissions";

describe("email preferences", () => {
  it("sends every email type until the person turns it off", () => {
    expect(emailPreferencesFrom(undefined)).toEqual({
      receipts: true,
      payslips: true,
      timesheets: true,
      requests: true,
      assets: true,
      autoReminders: true,
    });
    expect(emailPreferencesFrom({ receipts: false }).receipts).toBe(false);
  });

  it("sends automatic reminders unless an admin turned them off", () => {
    expect(receivesAutoReminders({})).toBe(true);
    expect(
      receivesAutoReminders({ emailPreferences: { receipts: false } }),
    ).toBe(true);
    expect(
      receivesAutoReminders({ emailPreferences: { autoReminders: false } }),
    ).toBe(false);
  });

  it("lets only an admin set the automatic reminder switch", () => {
    const choices = { receipts: true, payslips: true, timesheets: true };
    expect(
      emailPreferencesSchema.parse({ ...choices, autoReminders: false }),
    ).not.toHaveProperty("autoReminders");
    expect(
      adminEmailPreferencesSchema.parse({ ...choices, autoReminders: false })
        .autoReminders,
    ).toBe(false);
    expect(adminEmailPreferencesSchema.parse(choices).autoReminders).toBe(true);
  });

  it("only offers the email types that can reach the person", () => {
    expect(
      relevantEmailTopics({
        reportsTime: false,
        permissions: rolePermissions("accountant"),
      }),
    ).toEqual(["receipts", "requests", "assets"]);
    expect(
      relevantEmailTopics({
        reportsTime: true,
        permissions: rolePermissions("consultant"),
      }),
    ).toEqual(["receipts", "payslips", "timesheets", "requests", "assets"]);
    expect(
      relevantEmailTopics({
        reportsTime: false,
        permissions: rolePermissions("manager"),
      }),
    ).toEqual(["requests", "assets"]);
  });

  it("requires a choice for every type and nothing for reminders", () => {
    expect(
      emailPreferencesSchema.safeParse({
        receipts: false,
        payslips: true,
        timesheets: true,
      }).success,
    ).toBe(true);
    expect(emailPreferencesSchema.safeParse({ receipts: false }).success).toBe(
      false,
    );
    const parsed = emailPreferencesSchema.parse({
      receipts: true,
      payslips: true,
      timesheets: true,
      reminders: false,
    });
    expect(parsed).not.toHaveProperty("reminders");
  });
});
