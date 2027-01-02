import { useEffect, useRef, useState } from "react";
import { loadLedgerStorage, persistLedgerStorage, subscribeLedgerStorage, getLedgerStorageEstimate } from "../ledgerStorage.js";

export default function useLedgerStorage(read, setSaveState) {
  const [data, setData] = useState(read);
  const committedDataRef = useRef(data);
  const [storageMode, setStorageMode] = useState("checking");
  const storageWriteVersion = useRef(0);
  const storageRevision = useRef(0);
  const storageNextRevision = useRef(0);
  const pendingSaveRef = useRef(0);
  const lastSavePromise = useRef(Promise.resolve(true));
  const [autoBackups, setAutoBackups] = useState([]);
  const [backupPreview, setBackupPreview] = useState(null);
  const [storageEstimate, setStorageEstimate] = useState(null);
  const [storageNotice, setStorageNotice] = useState("");

  useEffect(() => {
    let active = true;
    const startingVersion = storageWriteVersion.current;
    loadLedgerStorage(read()).then(result => {
      if (!active || storageWriteVersion.current !== startingVersion) return;
      setData(result.data);
      committedDataRef.current = result.data;
      storageRevision.current = Number(result.revision || 0);
      storageNextRevision.current = storageRevision.current;
      setStorageMode(result.backend);
      setAutoBackups(result.backups || []);
      if (result.needsWrite) {
        const updatedAt = Date.now() + storageWriteVersion.current;
        persistLedgerStorage(result.data, updatedAt, storageRevision.current).then(written => {
          if (written) {
            storageRevision.current = updatedAt;
            storageNextRevision.current = updatedAt;
          } else {
            setStorageMode("unavailable");
            setSaveState("error");
            setStorageNotice("Ledger could not migrate saved data into IndexedDB. Editing is disabled to protect your data.");
          }
        }).catch(() => {
          setStorageMode("unavailable");
          setSaveState("error");
          setStorageNotice("Ledger could not migrate saved data into IndexedDB. Editing is disabled to protect your data.");
        });
      }
    }).catch(() => {
      if (active) {
        setStorageMode("unavailable");
        setSaveState("error");
        setStorageNotice("Ledger could not open IndexedDB. Changes are disabled to protect your data.");
      }
    });
    return () => { active = false; };
  }, []);

  useEffect(() => subscribeLedgerStorage(message => {
    if (message?.type !== "ledger-updated" || Number(message.updatedAt) <= storageRevision.current) return;
    const localVersion = storageWriteVersion.current;
    loadLedgerStorage(read()).then(result => {
      if (storageWriteVersion.current !== localVersion || Number(result.revision || 0) < Number(message.updatedAt)) return;
      storageRevision.current = Number(result.revision || 0);
      storageNextRevision.current = storageRevision.current;
      setData(result.data);
      committedDataRef.current = result.data;
      setAutoBackups(result.backups || []);
      setSaveState("saved");
    }).catch(() => setStorageNotice("Another Ledger tab saved changes, but this tab could not refresh. Reload to avoid editing stale data."));
  }), []);

  useEffect(() => {
    let active = true;
    const refresh = () => getLedgerStorageEstimate().then(value => { if (active) setStorageEstimate(value); });
    refresh();
    const interval = setInterval(refresh, 60000);
    return () => { active = false; clearInterval(interval); };
  }, [autoBackups.length]);

  return {
    data, setData, committedDataRef, storageMode, setStorageMode, storageWriteVersion,
    storageRevision, storageNextRevision, pendingSaveRef, lastSavePromise,
    autoBackups, setAutoBackups, backupPreview, setBackupPreview,
    storageEstimate, storageNotice
  };
}
