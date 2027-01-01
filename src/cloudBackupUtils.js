export const cloudBackupRetryDelay = attempt => [5000, 15000, 60000][Math.max(0, Math.min(2, Number(attempt) - 1))] || 60000;

// Fetch every row after the newest retention window before deleting anything.
// Collecting first avoids offset-pagination skips as old rows are removed.
export const pruneCloudBackups = async (client, userId, keep = 10, pageSize = 500) => {
  if (!client || !userId) throw new Error("A signed-in user is required to prune backups");
  const ids = [];
  let offset = keep;
  while (true) {
    const { data, error } = await client.from("ledger_backups")
      .select("id")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + pageSize - 1);
    if (error) throw error;
    const rows = data || [];
    ids.push(...rows.map(row => row.id).filter(Boolean));
    if (rows.length < pageSize) break;
    offset += rows.length;
  }
  for (let index = 0; index < ids.length; index += pageSize) {
    const batch = ids.slice(index, index + pageSize);
    if (!batch.length) continue;
    const { error } = await client.from("ledger_backups").delete().eq("user_id", userId).in("id", batch);
    if (error) throw error;
  }
  return ids.length;
};
