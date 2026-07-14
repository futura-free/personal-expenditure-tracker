import { readFile, rm } from "node:fs/promises";

import { test as cleanup } from "@playwright/test";

import {
  authStatePaths,
  authUserMetadataPath,
  createAdminSupabaseClient,
  type TestUserMetadata,
} from "./auth-test-helpers";

cleanup("清理桌面和手机支出测试账号", async () => {
  const metadata = JSON.parse(
    await readFile(authUserMetadataPath, "utf8"),
  ) as TestUserMetadata;
  const admin = createAdminSupabaseClient();

  for (const { userId } of Object.values(metadata)) {
    const { error } = await admin.auth.admin.deleteUser(userId);
    if (error) {
      throw new Error(`无法清理端到端测试账号：${error.message}`);
    }
  }

  await Promise.all([
    ...Object.values(authStatePaths).map((path) => rm(path, { force: true })),
    rm(authUserMetadataPath, { force: true }),
  ]);
});
