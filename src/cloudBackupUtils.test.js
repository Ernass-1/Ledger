import test from "node:test";
import assert from "node:assert/strict";
import { cloudBackupRetryDelay, pruneCloudBackups } from "./cloudBackupUtils.js";

test("cloud automatic retry delays increase and remain bounded", () => {
  assert.equal(cloudBackupRetryDelay(1), 5000);
  assert.equal(cloudBackupRetryDelay(2), 15000);
  assert.equal(cloudBackupRetryDelay(3), 60000);
  assert.equal(cloudBackupRetryDelay(4), 60000);
});

test("cloud retention deletes every backup after the newest ten, including beyond 100 rows", async () => {
  const rows = Array.from({ length: 1207 }, (_, index) => ({ id: "backup-" + index }));
  const deleted = [];
  const offsets = [];
  const client = {
    from(table) {
      assert.equal(table, "ledger_backups");
      const query = {
        select() { return query; },
        eq() { return query; },
        order() { return query; },
        range(start, end) {
          offsets.push(start);
          return Promise.resolve({ data: rows.slice(start, end + 1), error: null });
        },
        delete() { return query; },
        in(_field, ids) { deleted.push(...ids); return Promise.resolve({ error: null }); }
      };
      return query;
    }
  };
  const count = await pruneCloudBackups(client, "user-1", 10, 500);
  assert.equal(count, 1197);
  assert.deepEqual(offsets, [10, 510, 1010]);
  assert.equal(deleted.length, 1197);
  assert.equal(new Set(deleted).size, 1197);
  assert.equal(deleted.includes("backup-9"), false);
  assert.equal(deleted.includes("backup-10"), true);
});

test("cloud retention stops safely when a paginated query fails", async () => {
  const client = { from: () => ({
    select() { return this; }, eq() { return this; }, order() { return this; },
    range() { return Promise.resolve({ data: null, error: new Error("network down") }); }
  }) };
  await assert.rejects(() => pruneCloudBackups(client, "user-1"), /network down/);
});
